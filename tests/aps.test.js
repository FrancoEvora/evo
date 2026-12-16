import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {crc32} from 'node:zlib';
import handler from '../api/aps.js';
import {ApsError,handleAps} from '../server/aps.js';
import {listZipDrawings} from '../server/apsZip.js';

const owner = '11111111-1111-4111-a111-111111111111';
const projectId = '22222222-2222-4222-a222-222222222222';
const fileId = '33333333-3333-4333-a333-333333333333';
const storedAs = '44444444-4444-4444-a444-444444444444';
const session = 'Bearer token.de.teste';
const dwg = Buffer.from('AC1032dados-sinteticos');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const err = code => e => e instanceof ApsError && e.code === code;

function zip(names) {
  const local = [], index = [];
  let offset = 0;
  for (const path of names) {
    const name = Buffer.from(path), head = Buffer.alloc(30), entry = Buffer.alloc(46);
    head.writeUInt32LE(0x04034b50); head.writeUInt16LE(20,4); head.writeUInt16LE(2048,6);
    head.writeUInt32LE(crc32(dwg),14); head.writeUInt32LE(dwg.length,18);
    head.writeUInt32LE(dwg.length,22); head.writeUInt16LE(name.length,26);
    entry.writeUInt32LE(0x02014b50); entry.writeUInt16LE(20,4); head.copy(entry,6,4);
    entry.writeUInt32LE(offset,42);
    local.push(head,name,dwg); index.push(entry,name); offset += head.length + name.length + dwg.length;
  }
  const directory = Buffer.concat(index), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(names.length,8); end.writeUInt16LE(names.length,10);
  end.writeUInt32LE(directory.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}

function mock(bytes=dwg,type='dwg') {
  const env = {VITE_SUPABASE_URL:'https://manny.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'public',
    APS_ALLOWED_USER_IDS:owner,APS_CLIENT_ID:'client',APS_CLIENT_SECRET:'private'};
  const file = {id:fileId,type,path:owner+'/'+projectId+'/'+storedAs+'.'+type,size:bytes.length,nativeSource:{sha256:digest(bytes)}};
  const project = {id:projectId,owner_id:owner,files:[file]};
  const calls = [],jobs = [];
  const config = {bucket:true,session:true,manifest:null,signed:'https://bucket.s3-accelerate.amazonaws.com/test',
    collection:[{objectid:1,name:'Tubo',properties:{Dados:{Material:'PVC',Diâmetro:'200 mm'}}}]};
  const fetcher = async (url,options) => {
    const {hostname,pathname:p,searchParams} = new URL(url), method=options.method||'GET';
    calls.push(method+' '+p);
    assert.equal(options.redirect,'error');
    if (hostname==='manny.invalid') {
      assert.equal(options.headers.authorization,session);
      assert.equal(options.headers.apikey,'public');
      if (p==='/auth/v1/user') return Response.json({id:owner},{status:config.session?200:401});
      if (p==='/rest/v1/manny_projects') {
        assert.equal(searchParams.get('owner_id'),'eq.'+owner);
        assert.equal(searchParams.get('id'),'eq.'+projectId);
        return Response.json([project]);
      }
      if (p==='/storage/v1/object/authenticated/manny-files/'+file.path) return new Response(bytes,{status:config.storageCode||200});
    }
    if (hostname==='bucket.s3-accelerate.amazonaws.com') {
      assert.equal(method,'PUT');
      assert.ok(!options.headers);
      assert.deepEqual(options.body,bytes);
      return new Response();
    }
    assert.equal(hostname,'developer.api.autodesk.com');
    if (p==='/authentication/v2/token') {
      assert.equal(options.headers.Authorization,'Basic '+Buffer.from('client:private').toString('base64'));
      assert.equal(options.body.get('grant_type'),'client_credentials');
      return Response.json({access_token:'server-only'});
    }
    assert.equal(options.headers.Authorization,'Bearer server-only');
    if (p.endsWith('/details')) return Response.json({bucketOwner:'client',policyKey:'transient'},{status:config.bucket?200:404});
    if (p==='/oss/v2/buckets') {
      assert.equal(JSON.parse(options.body).policyKey,'transient');
      config.bucket=true;
      return Response.json({});
    }
    if (p.endsWith('/manifest')) return Response.json(config.manifest,{status:config.manifest?200:404});
    if (p.endsWith('/signeds3upload')) {
      if (method==='GET') return Response.json({uploadKey:'key',urls:[config.signed]});
      const parts = p.split('/');
      assert.equal(JSON.parse(options.body).uploadKey,'key');
      config.objectId = 'urn:adsk.objects:os.object:'+parts[4]+'/'+parts[6];
      return Response.json({objectId:config.objectId,size:bytes.length});
    }
    if (p.endsWith('/job')) {
      assert.equal(options.headers['x-ads-force'],'false');
      jobs.push(JSON.parse(options.body)); config.manifest={status:'inprogress',progress:'37%'};
      return Response.json({result:'success'});
    }
    if (p.endsWith('/metadata')) return Response.json({data:{metadata:[{role:'2d',name:'Folha',guid:'1'},{role:'2d',name:'Model',guid:'2'}]}});
    if (p.endsWith('/metadata/2/properties')) return Response.json({data:{collection:config.collection}},{status:config.propertiesCode||200});
    assert.fail('Chamada imprevista: '+url);
  };
  const run = (action,other={}) => handleAps({projectId,fileId,action,...other},session,{env,fetcher});
  return {env,file,project,calls,jobs,config,run};
}

test('Endpoint exige POST, JSON e sessão, além de não armazenar respostas em cache',async()=>{
  const response = {setHeader(k,v){this[k]=v;},status(code){this.code=code;return this;},json(payload){this.payload=payload;}};
  await handler({method:'GET'},response); assert.equal(response.code,405); assert.match(response['Cache-Control'],/no-store/);
  await handler({method:'POST',headers:{}},response); assert.equal(response.code,415);
  await handler({method:'POST',headers:{'content-type':'application/json'}},response);
  assert.equal(response.code,401);
});

test('Sem configuração, confirmação ou identificadores válidos não há chamadas externas',async()=>{
  const {env,calls,run}=mock();
  await assert.rejects(run('start'),err(400));
  await assert.rejects(run('status',{fileId:'inválido'}),err(400));
  await assert.rejects(run('start',{confirmed:true,url:'https://invalid.invalid'}),err(400));
  env.APS_ALLOWED_USER_IDS='';
  assert.equal((await run('status')).status,'disabled');
  assert.equal((await run('start',{confirmed:true})).status,'disabled');
  assert.equal(calls.length,0);
});

test('Autenticação real, lista de operadores, proprietário e caminho são exigidos para acessar a APS',async()=>{
  const {env,file,config,project,calls,run}=mock();
  config.session=false; await assert.rejects(run('status'),err(401));
  config.session=true; env.APS_ALLOWED_USER_IDS=fileId; await assert.rejects(run('status'),err(403));
  env.APS_ALLOWED_USER_IDS=owner; project.owner_id=fileId; await assert.rejects(run('status'),err(404));
  project.owner_id=owner; await assert.rejects(run('status',{fileId:storedAs}),err(404));
  file.path=file.path.replace(projectId,owner); await assert.rejects(run('start',{confirmed:true}),err(404));
  file.path=owner+'/'+projectId+'/../'+storedAs+'.dwg'; await assert.rejects(run('status'),err(404));
  assert.ok(calls.every(c=>c.startsWith('GET /auth/')||c.startsWith('GET /rest/')));
});

test('Consultar sem tradução não cria bucket nem transfere o desenho',async()=>{
  const {calls,config,run}=mock();
  config.bucket=false;
  assert.deepEqual(await run('status'),{status:'not-started'});
  config.bucket=true;
  assert.deepEqual(await run('properties'),{status:'not-started'});
  assert.ok(!calls.some(c=>c.includes('/storage/')||c.startsWith('POST /oss/')||c.endsWith('/job')));
});

test('Somente o original com hash válido pode ser enviado à URL S3 assinada',async()=>{
  const {config,file,run,calls}=mock();
  config.storageCode=403; await assert.rejects(run('start',{confirmed:true}),err(404));
  config.storageCode=200; file.nativeSource.sha256=digest('outro');
  await assert.rejects(run('start',{confirmed:true}),err(409));
  file.nativeSource.sha256=digest(dwg); config.signed='https://bucket.s3.amazonaws.com.invalid/test';
  await assert.rejects(run('start',{confirmed:true}),err(502));
  assert.ok(!calls.some(c=>c.startsWith('PUT ')));
});

test('DWG por cadImport, envio simultâneo e manifesto existente não repetem a tradução',async()=>{
  const {config,file,run,jobs}=mock();
  file.cadImport=file.nativeSource; delete file.nativeSource;
  config.bucket=false;
  const start=()=>run('start',{confirmed:true});
  const first=await Promise.all([start(),start()]);
  assert.ok(first.every(r=>r.status==='pending'));
  assert.equal(Buffer.from(jobs[0].input.urn,'base64url').toString(),config.objectId);
  assert.deepEqual(jobs[0].output.formats,[{type:'svf2',views:['2d','3d']}]);
  assert.equal((await start()).progress,'37%');
  config.manifest={status:'success'}; assert.equal((await start()).status,'success');
  config.manifest={status:'timeout'}; assert.equal((await start()).status,'failed');
  assert.equal(jobs.length,1);
});

test('Metadados da vista Model são limitados, sem tokens ou referências de envio',async()=>{
  const {config,run}=mock();
  config.manifest={status:'success',derivatives:[{children:[{messages:[{type:'warning',message:'confidencial.dwg'}]}]}]};
  config.propertiesCode=202;
  assert.equal((await run('properties')).status,'pending');
  config.propertiesCode=200;
  config.collection=Array.from({length:30},(_,id)=>({...config.collection[0],objectid:id+1}));
  const result=await run('properties');
  assert.equal(result.view,'Model');
  assert.match(result.message,/ressalvas/);
  assert.equal(result.total,30);
  assert.equal(result.sample.length,20);
  assert.equal(result.sample[0].properties[1].value,'200 mm');
  assert.equal(result.truncated,true);
  assert.doesNotMatch(JSON.stringify(result),/server-only|private|amazonaws|confidencial/);
});

test('ZIP aceita caminhos relativos, verifica a escolha da raiz e envia parâmetros APS',async()=>{
  const root='Rede/Drenagem Área.DWG', names=[root,'apoio/base.dwg'];
  const bytes=zip(names); assert.deepEqual(listZipDrawings(bytes),names);
  for (const paths of [['../base.dwg'],['x.dwg','X.dwg'],['sub//a.dwg'],['/raiz.dwg'],['apenas.txt']])
    assert.throws(()=>listZipDrawings(zip(paths)));
  assert.throws(()=>listZipDrawings(bytes.subarray(0,bytes.length-1)));
  const {run,jobs,file}=mock(bytes,'zip');
  await assert.rejects(run('start',{confirmed:true}),err(400));
  await assert.rejects(run('start',{confirmed:true,rootFilename:'outra.dwg'}),err(422));
  file.nativeSource.rootFilename=root;
  await run('start',{confirmed:true});
  assert.equal(jobs[0].input.rootFilename,root);
  assert.equal(jobs[0].input.compressedUrn,true);
});
