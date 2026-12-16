import {createHash} from 'node:crypto';
import {listZipDrawings} from './apsZip.js';
import {MAX_DWG_BYTES, MAX_NATIVE_BYTES} from '../src/autodesk.js';
import {apsPageSize, dwgHandle} from '../src/apsMatch.js';

const endpoint = 'https://developer.api.autodesk.com';
const derivative = '/modelderivative/v2/designdata';
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const hash = value => createHash('sha256').update(value).digest('hex');
const inFlight = new Map();
const mb = 1024 * 1024;
const apsKeys = ['APS_CLIENT_ID','APS_CLIENT_SECRET','APS_ALLOWED_USER_IDS'];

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

// Reconstruct only the layout created by cadFiles.originalParts. Never accept
// storage locations, byte ranges or a caller-supplied URN from the browser.
function originalParts(file, owner, projectId) {
  const {size, type, path, parts, id} = file;
  const prefix = owner + '/' + projectId + '/';
  const missing = 'Arquivo indisponível neste projeto.';
  requireThat(['dwg','zip'].includes(type),404,missing);
  requireThat(Number.isSafeInteger(size) && size >= 8 && size <= (type==='dwg'?MAX_DWG_BYTES:MAX_NATIVE_BYTES),
    422,'Confira o tamanho do original. O limite é de 50 MB para DWG e 10 MB para ZIP.');
  if (size <= MAX_NATIVE_BYTES) {
    // Older single-object uploads may have a storage UUID distinct from the file id.
    requireThat(!parts && typeof path==='string' && path.startsWith(prefix) &&
      path.endsWith('.'+type) && uuid.test(path.slice(prefix.length,-4)),404,missing);
    return [{path,start:0,end:size}];
  }
  const chunk = 6*mb;
  requireThat(!path && Array.isArray(parts) && parts.length===Math.ceil(size/chunk),404,missing);
  for (const [i,part] of parts.entries()) {
    requireThat(part?.path===prefix+id+'-'+i+'.part' && part.start===i*chunk &&
      part.end===Math.min((i+1)*chunk,size),404,missing);
  }
  return parts;
}

// No service-role key. Both the document and its file are queried with the user's own RLS session.
async function sessionFor(request,env,authorization) {
  let host;
  try { host = new URL(env.VITE_SUPABASE_URL); } catch {}
  requireThat(host?.protocol === 'https:' && env.VITE_SUPABASE_PUBLISHABLE_KEY,503,'Configuração do projeto indisponível.');
  const get = path => request(host.origin + path, {headers:{authorization,apikey:env.VITE_SUPABASE_PUBLISHABLE_KEY}});
  const auth = await get('/auth/v1/user');
  requireThat(auth.ok,401,'Sessão expirada. Entre novamente.');
  const {id} = await json(auth);
  requireThat(typeof id==='string' && uuid.test(id),401,'Sessão expirada. Entre novamente.');
  return {id,get,host};
}

function authorize(id,env) {
  requireThat(env.APS_ALLOWED_USER_IDS.split(',').map(s=>s.trim()).includes(id),
    403,'Esta conta não está habilitada para processar projetos na Autodesk.');
}

async function sourceFor({id,get,host},body) {
  const {projectId,fileId} = body;
  const query = new URLSearchParams({select:'id,owner_id,files:data->files',id:'eq.'+projectId,owner_id:'eq.'+id});
  const result = await json(await get('/rest/v1/manny_projects?'+query));
  const project = result[0];
  const missing = 'Arquivo indisponível neste projeto.';
  requireThat(project?.id === projectId && project.owner_id === id && Array.isArray(project.files),404,missing);
  const files = project.files.filter(f=>f?.id === fileId);
  requireThat(files.length === 1,404,missing);
  const file = files[0], type = file.type;
  const parts = originalParts(file,id,projectId);
  const sha = file.cadImport?.sha256 ?? file.nativeSource?.sha256;
  requireThat(typeof sha==='string' && /^[a-f0-9]{64}$/.test(sha),422,'Reenvie o original com assinatura SHA-256.');
  requireThat((file.nativeSource?.sha256??sha)===sha && (body.sourceHash??sha)===sha,
    409,'A revisão mudou. Atualize o projeto antes de continuar.');
  const root = type === 'zip' ? body.rootFilename ?? file.nativeSource?.rootFilename : '';
  requireThat(type === 'dwg' || (typeof root === 'string' && root.length <= 1024 && /\.dwg$/i.test(root)),
    400,'Selecione o DWG principal dentro do ZIP.');
  const key = hash(JSON.stringify([host.origin,id,projectId,sha,root])) + '.' + type;
  async function download() {
    const bytes = Buffer.alloc(file.size);
    for (const {path,start,end} of parts) {
      const response = await get('/storage/v1/object/authenticated/manny-files/'+path);
      requireThat(response.ok,404,missing);
      const part = await read(response,end-start);
      requireThat(part.length===end-start,409,'Parte do original incompleta. Confira a revisão.');
      part.copy(bytes,start);
    }
    requireThat(hash(bytes) === sha,409,'O original diverge do arquivo registrado. Confira a revisão.');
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
  return {key,root,download,sha};
}

async function connect(request,env,write) {
  const credentials = Buffer.from(env.APS_CLIENT_ID+':'+env.APS_CLIENT_SECRET).toString('base64');
  const scope = 'data:read bucket:read' + (write?' bucket:create data:create data:write':'');
  const oauth = await request(endpoint+'/authentication/v2/token',{
    method:'POST',headers:{Authorization:'Basic '+credentials,'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'client_credentials',scope})
  });
  requireThat(oauth.ok,502,'Confira a conexão e as credenciais da Autodesk no servidor.');
  const {access_token} = await json(oauth);
  requireThat(typeof access_token==='string' && access_token.trim(),502,'Autenticação Autodesk indisponível.');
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

const pending = {status:'pending',message:'A Autodesk está indexando as propriedades. Tente a consulta novamente.'};
const validView = value => typeof value==='string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
const normalize = text => String(text).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

function describe(item,query='') {
  const fields = [], hits = [], handles = new Set(), layers = new Set();
  let partial = false, external = false;
  function short(text,n) {
    if (text.length<=n) return text;
    partial = true;
    return text.slice(0,n-1)+'…';
  }
  for (const [category,group] of Object.entries(item.properties || {})) {
    for (const [key,value] of Object.entries(group && typeof group==='object'?group:{'':group})) {
      const label = key || category;
      if (/^(?:AcDb|Entity |DWG )?Handle$/i.test(label)) handles.add(dwgHandle(value));
      if (/^(?:layer|camada)$/i.test(label)) layers.add(typeof value==='string'?value:'');
      if (/xref|external reference|referência externa/i.test(category+' '+key)) external = true;
      if (!['number','string','boolean'].includes(typeof value)) {partial=true; continue;}
      const title = [category,key].filter(Boolean).join(' · ');
      const list = query && normalize(title+' '+value).includes(query) ? hits : fields;
      list.push({label:short(title,100),value:short(String(value),200)});
    }
  }
  const priority = f => /layer|camada|comprimento|length|diam|area|área|type|tipo|material|handle/i.test(f.label)?0:1;
  fields.sort((a,b)=>priority(a)-priority(b));
  const handle = handles.size===1 && !external && layers.size<=1 && !layers.has('') ? [...handles][0] : '';
  const layer = layers.size===1 ? [...layers][0] : '';
  const name = String(item.name||'');
  const matches = !!hits.length || !query || normalize(name).includes(query);
  return {matches,row:{id:item.objectid,name:short(name,160),handle,layer:short(layer,160),
    properties:hits.concat(fields).slice(0,48),partial:partial || fields.length+hits.length>48}};
}

function fullPage(items,search,offset) {
  requireThat(Array.isArray(items),502,'Propriedades indisponíveis para esta vista.');
  const query = normalize(search), exactId = /^#\d+$/.test(search);
  const objects = [], seen = new Set(), ambiguous = new Set();
  let total = 0;
  for (const item of items) {
    if (!Number.isSafeInteger(item?.objectid)) continue;
    const {matches,row} = describe(item,exactId?'':query);
    if (seen.has(row.handle)) ambiguous.add(row.handle);
    if (row.handle) seen.add(row.handle);
    if (exactId ? row.id!==Number(search.slice(1)) : !matches) continue;
    if (total>=offset && objects.length<apsPageSize) objects.push(row);
    total++;
  }
  for (const row of objects) if (ambiguous.has(row.handle)) row.handle='';
  return {objects,total};
}

// For a view too large for GET /properties, ask APS for just this page.
// Without a filter the object tree supplies the IDs for the required $in clause.
async function targetedPage(aps,path,search,offset) {
  let ids, query;
  if (search) {
    query = /^#\d+$/.test(search) ? {$in:['objectid',Number(search.slice(1))]} : {$prefix:['name',search]};
  } else {
    const tree = await aps(path);
    if (tree.status===202) return pending;
    const nodes = (await limitedView(tree))?.data?.objects;
    if (nodes===undefined) return {needsSearch:true,objects:[],total:0};
    requireThat(Array.isArray(nodes),502,'A árvore de objetos não está disponível.');
    const seen = new Set(), stack = nodes.reverse();
    while (stack.length) {
      const node = stack.pop();
      if (Number.isSafeInteger(node?.objectid)) seen.add(node.objectid);
      if (Array.isArray(node?.objects)) for (let i=node.objects.length-1;i>=0;i--) stack.push(node.objects[i]);
    }
    ids = [...seen];
    if (offset>=ids.length) return {objects:[],total:ids.length};
    query = {$in:['objectid',...ids.slice(offset,offset+apsPageSize)]};
  }
  const response = await aps(path+'/properties:query',{
    query,pagination:{offset:ids?0:offset,limit:apsPageSize},payload:'text'
  });
  if (response.status===202) return pending;
  requireThat(response.status!==413,413,'A página excede o limite de leitura. Pesquise pelo ID do objeto.');
  const result = await json(response,20*mb);
  const collection = result.data?.collection, total = ids?.length ?? result.pagination?.totalResults;
  requireThat(Array.isArray(collection) && collection.length<=apsPageSize && Number.isSafeInteger(total) && total>=0,
    502,'A Autodesk não retornou uma página de objetos válida.');
  return {objects:collection.map(item=>describe(item).row),total};
}

// The response may exceed our limit even with a 200, e.g. after decompression.
async function limitedView(response) {
  if (response.status===413) return null;
  try { return await json(response,20*mb); }
  catch (error) {
    if (error.code===413) return null;
    throw error;
  }
}

async function properties(aps,path,{viewId,search='',page=1,targeted=false}) {
  const metadata = await aps(path+'/metadata');
  if (metadata.status===202) return pending;
  const raw = (await json(metadata)).data?.metadata;
  requireThat(Array.isArray(raw) && raw.length<=2000,422,'A lista de vistas está indisponível ou excede 2.000 vistas.');
  const views = raw.filter(v=>validView(v?.guid)).map(v=>({
    id:v.guid,name:String(v.name||v.role||v.guid).slice(0,160),role:['2d','3d'].includes(v.role)?v.role:''
  }));
  const view = viewId ? views.find(v=>v.id===viewId) : views.find(v=>/^(model|modelo)( space)?$/i.test(v.name)) ??
    views.find(v=>v.role==='3d') ?? views[0];
  requireThat(view,422,'A vista solicitada não está disponível nesta tradução.');
  const base = path+'/metadata/'+view.id;
  search = search.trim();
  const offset = (page-1)*apsPageSize;
  const common = {view:view.name,viewId:view.id,views,page,search};
  if (!targeted) {
    const response = await aps(base+'/properties');
    if (response.status===202) return pending;
    if (response.status===404) return {...common,objects:[],total:0,unavailable:true};
    const result = await limitedView(response);
    if (result) return {...common,...fullPage(result.data?.collection,search,offset)};
  }
  return {...common,targeted:true,...await targetedPage(aps,base,search,offset)};
}

function validateRequest(body) {
  const props = body?.action==='properties';
  const keys = ['action','projectId','fileId','confirmed','rootFilename','sourceHash'];
  if (props) keys.push('viewId','page','search','targeted');
  requireThat(['status','start','properties'].includes(body?.action) && typeof body.projectId==='string' &&
    typeof body.fileId==='string' && uuid.test(body.projectId) && uuid.test(body.fileId) &&
    Object.keys(body).every(k=>keys.includes(k)),400,'Solicitação de processamento inválida.');
  if (props) {
    const {viewId,page=1,search='',targeted=false} = body;
    requireThat((viewId===undefined || validView(viewId)) &&
      Number.isSafeInteger(page) && page>0 && page<=1000000 && typeof targeted==='boolean' &&
      typeof search==='string' && search.length<=100 && !/[\x00-\x1f]/.test(search) &&
      (!/^#\d+$/.test(search.trim()) || Number.isSafeInteger(Number(search.trim().slice(1)))),
      400,'Confira a vista, a página e o termo de busca.');
  }
  requireThat(body.action!=='start' || body.confirmed===true,400,'Confirme o envio e o possível consumo de créditos Autodesk.');
}

export async function handleAps(body, authorization, {env=process.env,fetcher=fetch}={}) {
  requireThat(/^Bearer [a-zA-Z0-9._-]+$/i.test(authorization),401,'Entre para consultar a Autodesk.');
  const setup = ['status','test'].includes(body?.action) && Object.keys(body).length===1;
  if (!setup) validateRequest(body);
  const start = body.action==='start';
  const signal = AbortSignal.timeout(55000);
  const request = (url,options) => fetcher(url,{...options,signal,redirect:'error'});
  const missing = apsKeys.filter(key=>!env[key]?.trim());
  const disabled = {status:'disabled',message:'Integração desativada. Configure as credenciais e as contas autorizadas no servidor.'};
  if (!setup && missing.length) return disabled;
  const session = await sessionFor(request,env,authorization);
  if (missing.length) return {...disabled,configured:false,missing};
  authorize(session.id,env);
  if (setup) {
    if (body.action==='status')
      return {status:'ready',configured:true,message:'Servidor configurado e conta autorizada. Teste a autenticação na Autodesk.'};
    await connect(request,env,false);
    return {status:'connected',configured:true,message:'Autenticação confirmada pela Autodesk. Nenhum desenho foi enviado.'};
  }
  const source = await sourceFor(session,body);
  const bucket = 'manny_'+hash(env.APS_CLIENT_ID).slice(0,32);
  const objectId = 'urn:adsk.objects:os.object:'+bucket+'/'+source.key;
  const urn = Buffer.from(objectId).toString('base64url');
  const path = derivative+'/'+urn;
  async function run() {
    const aps = await connect(request,env,start);
    const exists = await hasBucket(aps,bucket,env.APS_CLIENT_ID);
    const state = exists ? await manifest(aps,path) : {status:'not-started'};
    if (state.status==='success' && body.action==='properties') return {...state,sourceHash:source.sha,...await properties(aps,path,body)};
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
