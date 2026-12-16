import {createHash} from 'node:crypto';
import {listZipDrawings} from './apsZip.js';

const endpoint = 'https://developer.api.autodesk.com';
const derivative = '/modelderivative/v2/designdata';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const hash = value => createHash('sha256').update(value).digest('hex');
const inFlight = new Map();
const mb = 1024 * 1024;

export class ApsError extends Error {
  constructor(code,message) { super(message); this.code=code; }
}
function requireThat(condition,code,message) {
  if (!condition) throw new ApsError(code,message);
}

async function read(response, limit = 4 * mb) {
  requireThat(response.ok,502,'O serviço externo não concluiu a consulta.');
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.byteLength;
    requireThat(length <= limit,413,'O conteúdo excede o limite de leitura do Manny.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
const json = async (response, limit) => JSON.parse(await read(response, limit));

// No service-role key. Both the document and its file are queried with the user's own RLS session.
async function sourceFor(request,env,authorization,body) {
  const {projectId,fileId} = body;
  const host = new URL(env.VITE_SUPABASE_URL);
  requireThat(host.protocol === 'https:' && env.VITE_SUPABASE_PUBLISHABLE_KEY,503,'Configuração do projeto indisponível.');
  const get = path => request(host.origin + path, {headers:{authorization,apikey:env.VITE_SUPABASE_PUBLISHABLE_KEY}});
  const auth = await get('/auth/v1/user');
  requireThat(auth.ok,401,'Sessão expirada. Entre novamente.');
  const {id} = await json(auth);
  requireThat(uuid.test(id) && env.APS_ALLOWED_USER_IDS.split(',').map(s=>s.trim()).includes(id),
    403,'Esta conta não está habilitada para processar projetos na Autodesk.');
  const query = new URLSearchParams({select:'id,owner_id,files:data->files',id:'eq.'+projectId,owner_id:'eq.'+id});
  const result = await json(await get('/rest/v1/manny_projects?'+query));
  const project = result[0];
  const missing = 'Arquivo indisponível neste projeto.';
  requireThat(project?.id === projectId && project.owner_id === id && Array.isArray(project.files),404,missing);
  const files = project.files.filter(f=>f?.id === fileId);
  requireThat(files.length === 1,404,missing);
  const file = files[0], type = file.type;
  const [owner,folder,name,...rest] = String(file.path).split('/');
  requireThat(['dwg','zip'].includes(type) && owner === id && folder === projectId &&
    !rest.length && name?.endsWith('.'+type) && uuid.test(name.slice(0,-4)),404,missing);
  const sha = file.nativeSource?.sha256 ?? file.cadImport?.sha256;
  requireThat(/^[a-f0-9]{64}$/.test(sha) && Number.isInteger(file.size) && file.size >= 8 && file.size <= 10*mb,
    422,'Reenvie o original com assinatura SHA-256 e até 10 MB.');
  const root = type === 'zip' ? body.rootFilename ?? file.nativeSource?.rootFilename : '';
  requireThat(type === 'dwg' || (typeof root === 'string' && root.length <= 1024 && /\.dwg$/i.test(root)),
    400,'Selecione o DWG principal dentro do ZIP.');
  const key = hash(JSON.stringify([host.origin,id,projectId,sha,root])) + '.' + type;
  async function download() {
    const response = await get('/storage/v1/object/authenticated/manny-files/'+file.path);
    requireThat(response.ok,404,missing);
    const bytes = await read(response,10*mb);
    requireThat(bytes.length === file.size && hash(bytes) === sha,409,'O original diverge do arquivo registrado. Confira a revisão.');
    if (type === 'dwg') {
      requireThat(/^AC10\d{2}$/.test(bytes.toString('latin1',0,6)),422,'Cabeçalho DWG inválido.');
    } else {
      let drawings;
      try { drawings = listZipDrawings(bytes); }
      catch (error) { throw new ApsError(422,error.message); }
      requireThat(drawings.includes(root),422,'O DWG principal não está no ZIP.');
    }
    return bytes;
  }
  return {key,root,download};
}

async function connect(request,env,write) {
  const credentials = Buffer.from(env.APS_CLIENT_ID+':'+env.APS_CLIENT_SECRET).toString('base64');
  const scope = 'data:read viewables:read bucket:read' + (write?' bucket:create data:create data:write':'');
  const oauth = await request(endpoint+'/authentication/v2/token',{
    method:'POST',headers:{Authorization:'Basic '+credentials,'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'client_credentials',scope})
  });
  requireThat(oauth.ok,502,'Confira a conexão e as credenciais da Autodesk no servidor.');
  const {access_token} = await json(oauth);
  requireThat(!!access_token,502,'Autenticação Autodesk indisponível.');
  return async (path,body,headers={}) => {
    const options = {headers:{Authorization:'Bearer '+access_token,...headers}};
    if (body) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    const response = await request(endpoint+path,options);
    requireThat(response.status!==429,429,'Limite de consultas da Autodesk atingido. Aguarde antes de consultar novamente.');
    return response;
  };
}

async function hasBucket(aps,bucket,clientId) {
  const response = await aps('/oss/v2/buckets/'+bucket+'/details');
  if (response.status === 404) return false;
  const details = await json(response);
  requireThat(details.bucketOwner === clientId && details.policyKey === 'transient',502,'Verifique o armazenamento temporário na Autodesk.');
  return true;
}

async function upload(request,aps,bucket,source,bytes,objectId) {
  const path = '/oss/v2/buckets/'+bucket+'/objects/'+source.key+'/signeds3upload';
  const {urls,uploadKey} = await json(await aps(path));
  requireThat(urls?.length === 1 && !!uploadKey,502,'Envio para a Autodesk indisponível.');
  const url = new URL(urls[0]);
  requireThat(url.protocol === 'https:' && !url.port && !url.username && !url.password &&
    /(^|\.)s3(?:[.-][a-z0-9-]+)*\.amazonaws\.com$/.test(url.hostname),502,'Destino de envio inválido.');
  const uploaded = await request(url.href,{method:'PUT',body:bytes});
  requireThat(uploaded.ok,502,'Não foi possível enviar o original à Autodesk.');
  const result = await json(await aps(path,{uploadKey}));
  requireThat(result.objectId === objectId && result.size === bytes.length,502,'O envio do original não foi confirmado pela Autodesk.');
}

async function manifest(aps,path) {
  const response = await aps(path+'/manifest');
  if (response.status === 404) return {status:'not-started'};
  const result = await json(response);
  if (['timeout','failed'].includes(result.status))
    return {status:'failed',message:'Falha na tradução. Confira a revisão do desenho e as referências externas.'};
  if (['success','complete'].includes(result.status)) {
    // A successful translation may still report absent references on its children.
    // Retain the warning, without returning the original diagnostics or file paths.
    const stack=[result];
    while (stack.length) {
      const node=stack.pop();
      if (['failed','timeout'].includes(node.status) ||
          node.messages?.some(m=>['error','warning'].includes(m.type)))
        return {status:'success',message:'A Autodesk informou ressalvas. Confira as referências externas e compare a vista com o desenho original.'};
      for (const child of node.derivatives || node.children || []) stack.push(child);
    }
    return {status:'success'};
  }
  requireThat(['pending','inprogress'].includes(result.status),502,'Resposta de processamento desconhecida.');
  return {status:'pending',progress:String(result.progress||'').slice(0,64)};
}

function describe(item) {
  const fields = [];
  for (const [category,group] of Object.entries(item.properties || {})) {
    for (const [key,value] of Object.entries(group && typeof group==='object'?group:{'':group})) {
      if (!['number','string','boolean'].includes(typeof value)) continue;
      fields.push({label:[category,key].filter(Boolean).join(' · ').slice(0,100),value:String(value).slice(0,160)});
    }
    if (fields.length >= 50) break;
  }
  const priority = f => /layer|camada|comprimento|length|diam|area|área|type|tipo|material|handle/i.test(f.label)?0:1;
  fields.sort((a,b)=>priority(a)-priority(b));
  return {id:item.objectid,name:String(item.name||'').slice(0,120),properties:fields.slice(0,8)};
}

async function properties(aps,path) {
  const pending = {status:'pending',message:'A Autodesk ainda está indexando as propriedades.'};
  const metadata = await aps(path+'/metadata');
  if (metadata.status===202) return pending;
  const views = (await json(metadata)).data?.metadata;
  const view = views?.find(v=>/^(model|modelo)( space)?$/i.test(v.name)) ??
    views?.find(v=>v.role==='3d') ?? views?.[0];
  requireThat(view && /^[a-zA-Z0-9_-]+$/.test(view.guid),422,'A tradução não disponibilizou uma vista consultável.');
  const response = await aps(path+'/metadata/'+view.guid+'/properties');
  if (response.status===202) return pending;
  requireThat(response.status!==413,413,'Propriedades acima do limite de 20 MB por vista da Autodesk.');
  const items = (await json(response,20*mb)).data?.collection;
  requireThat(Array.isArray(items),502,'Propriedades indisponíveis para esta vista.');
  const sample = [];
  for (const item of items) {
    if (item?.properties && Object.keys(item.properties).length) sample.push(describe(item));
    if (sample.length === 20) break;
  }
  if (!sample.length) sample.push(...items.slice(0,20).map(describe));
  return {status:'success',view:String(view.name||view.role).slice(0,120),total:items.length,sample,truncated:items.length>sample.length};
}

export async function handleAps(body, authorization, {env=process.env,fetcher=fetch}={}) {
  requireThat(/^Bearer [a-zA-Z0-9._-]+$/i.test(authorization),401,'Entre para consultar a Autodesk.');
  requireThat(['status','start','properties'].includes(body?.action) && uuid.test(body.projectId) &&
    uuid.test(body.fileId) && Object.keys(body).every(k=>['action','projectId','fileId','confirmed','rootFilename'].includes(k)),
    400,'Solicitação de processamento inválida.');
  const start = body.action === 'start';
  requireThat(!start || body.confirmed === true,400,'Confirme o envio e o possível consumo de créditos Autodesk.');
  if (!env.APS_CLIENT_ID || !env.APS_CLIENT_SECRET || !env.APS_ALLOWED_USER_IDS?.trim())
    return {status:'disabled',message:'Processamento em nuvem desativado. Configure as credenciais e as contas autorizadas no servidor.'};
  const signal = AbortSignal.timeout(55000);
  const request = (url,options) => fetcher(url,{...options,signal,redirect:'error'});
  const source = await sourceFor(request,env,authorization,body);
  const bucket = 'manny_'+hash(env.APS_CLIENT_ID).slice(0,32);
  const objectId = 'urn:adsk.objects:os.object:'+bucket+'/'+source.key;
  const urn = Buffer.from(objectId).toString('base64url');
  const path = derivative+'/'+urn;
  async function run() {
    const aps = await connect(request,env,start);
    const exists = await hasBucket(aps,bucket,env.APS_CLIENT_ID);
    const state = exists ? await manifest(aps,path) : {status:'not-started'};
    if (state.status==='success' && body.action==='properties') return {...state,...await properties(aps,path)};
    if (state.status!=='not-started' || !start) return state;
    const bytes = await source.download();
    if (!exists) {
      const created = await aps('/oss/v2/buckets',{bucketKey:bucket,policyKey:'transient'},{'x-ads-region':'US'});
      requireThat(created.ok || created.status===409,502,'Não foi possível criar o armazenamento temporário.');
      requireThat(await hasBucket(aps,bucket,env.APS_CLIENT_ID),502,'Armazenamento temporário indisponível.');
    }
    await upload(request,aps,bucket,source,bytes,objectId);
    const input = source.root ? {urn,compressedUrn:true,rootFilename:source.root} : {urn};
    const output = {formats:[{type:'svf2',views:['2d','3d']}]};
    const job = await aps(derivative+'/job',{input,output},{'x-ads-force':'false'});
    requireThat(job.ok,502,'A Autodesk não confirmou o processamento. Consulte a situação antes de reenviar.');
    return {status:'pending',message:'Solicitação recebida pela Autodesk. Consulte o andamento.'};
  }
  // Merge simultaneous clicks in this process. Across instances, same URN + no force.
  if (inFlight.has(urn)) return {status:'pending'};
  if (!start) return run();
  inFlight.set(urn,true);
  try { return await run(); }
  finally { inFlight.delete(urn); }
}
