import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {emptyProject} from '../src/model.js';
import {
  createProject, lastProject, listProjects, mergeProject, moveProject, normalizedName,
  ProjectConflict, projectIdentity, readProject, remember, summary, uploadPreview, writeProject
} from '../src/projectStore.js';

const user={id:'account-a',email:'field@example.invalid'};
const data={...emptyProject('Bairro do Lago'),files:[{id:'dwg1',path:'account-a/alpha/dwg1.dwg'}]};
const alpha={id:'alpha',owner_id:user.id,revision:1,name:data.name,updated_at:'2026-01-03T12:21:00Z',data};
const beta={...alpha,id:'beta',updated_at:'2026-01-03T13:21:00Z'};
function api(respond){
  // Exercise the real query builder, replacing only network I/O.
  return createClient('https://test.invalid','test',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async (url,init)=>{
      const {searchParams:query,pathname}=new URL(url);
      assert.equal(pathname,'/rest/v1/manny_projects');
      const {status=200,result}=respond(query,init.method,init.body?JSON.parse(init.body):null);
      return Response.json(result,{status});
    }}
  });
}

test('alerta de homônimo ignora acentos, caixa e espaços sem modificar a grafia salva',()=>{
  assert.equal(normalizedName('  ARAÇÁS   do Lago '),normalizedName('aracas do lago'));
  assert.deepEqual(projectIdentity('  Araçás    do Lago ',' Cidade / MG '),{name:'Araçás do Lago',location:'Cidade / MG'});
  for(const name of [' ','a'.repeat(161)])assert.throws(()=>projectIdentity(name),/nome/);
});

test('reabre por conta e código, ignorando excluídos, homônimos e armazenamento local indisponível',()=>{
  const map=new Map();
  const prefs={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};
  const rows=[{...beta,owner_id:'account-b',id:'other'},summary(beta),summary(alpha)];
  remember(user.id,alpha.id,prefs);
  remember('account-b','other',prefs);
  assert.equal(lastProject(rows,user.id,prefs).id,alpha.id);
  assert.equal(lastProject(rows,'account-b',prefs).id,'other');
  rows[2].deleted_at='2026-02-01';
  assert.equal(lastProject(rows,user.id,prefs).id,beta.id);
  assert.equal(lastProject(rows,'new',prefs),null);
  remember(user.id,null,prefs);
  assert.equal(map.size,1);
  const fail=()=>{throw Error('Storage blocked');};
  remember(user.id,alpha.id,{setItem:fail});
  assert.equal(lastProject(rows,user.id,{getItem:fail}).id,beta.id);
  assert.equal(lastProject(rows.slice(2),user.id,prefs),null);
});

test('lista paginada por proprietário sem baixar os desenhos de cada obra',async()=>{
  let n=0;
  const client=api((q,method)=>{
    assert.equal(method,'GET');
    assert.equal(q.get('owner_id'),'eq.'+user.id);
    assert.match(q.get('select'),/deleted_at:data->>deletedAt/);
    assert.ok(!q.get('select').split(',').includes('data'));
    assert.equal(q.get('offset'),String(n*200));
    assert.equal(q.get('limit'),'200');
    assert.equal(q.get('order'),'updated_at.desc,id.asc');
    n++;
    return {result:n===1?Array.from({length:200},(_,i)=>({...summary(alpha),id:String(i)})):[summary(beta),{...summary(alpha),owner_id:'account-b'}]};
  });
  const rows=await listProjects(client,user);
  assert.equal(rows.length,201);
  assert.equal(rows.at(-1).id,beta.id);
  assert.equal(n,2);
});

test('criação e gravação exigem confirmação de registro e de revisão pelo servidor',async()=>{
  let count=0;
  const client=api((q,method,body)=>{
    assert.ok(!q.get('select').split(',').includes('data'));
    assert.equal(body.data.demo,false);
    assert.deepEqual(body.data.summary,{files:1,sections:0});
    assert.equal(body.data.audit[0].actor,user.email);
    const {data:ignored,...meta}=alpha;
    count++;
    if(method==='POST'){
      assert.equal(body.owner_id,user.id);
      assert.equal(body.id,alpha.id);
      assert.equal(body.data.deletedAt,undefined);
      return {status:201,result:meta};
    }
    assert.equal(method,'PATCH');
    assert.equal(q.get('id'),'eq.'+alpha.id);
    assert.equal(q.get('owner_id'),'eq.'+user.id);
    assert.equal(q.get('revision'),'eq.1');
    assert.equal(body.revision,2);
    return {result:{...meta,revision:2,name:body.name}};
  });
  const saved=await createProject(client,user,alpha.id,{...data,deletedAt:'old'});
  const edited=await writeProject(client,user,saved,{...saved.data,name:'Novo nome'},'Renomeado');
  assert.equal(edited.revision,2);
  assert.equal(edited.name,edited.data.name);
  assert.equal(edited.data.audit[0].action,'Renomeado');
  const rows=mergeProject([summary(beta),summary(alpha)],edited);
  assert.equal(rows.length,2);
  assert.ok(rows.every(row=>!row.data));
  assert.equal(rows.find(r=>r.id===alpha.id).name,'Novo nome');
  assert.equal(count,2);
});

test('lixeira e restauração mantêm originais e histórico na mesma obra',async()=>{
  let row=structuredClone(alpha);
  const client=api((q,method,body)=>{
    assert.equal(q.get('owner_id'),'eq.'+user.id);
    assert.equal(q.get('id'),'eq.'+row.id);
    if(method==='GET')return {result:row};
    assert.equal(method,'PATCH');
    assert.equal(q.get('revision'),'eq.'+row.revision);
    row={...row,...body};
    return {result:summary(row)};
  });
  const trashed=await moveProject(client,user,summary(row));
  assert.ok(trashed.data.deletedAt);
  await assert.rejects(readProject(client,user,alpha.id),ProjectConflict);
  await assert.rejects(writeProject(client,user,trashed,data,'Editar'),ProjectConflict);
  const restored=await moveProject(client,user,summary(trashed),true);
  assert.equal(restored.revision,3);
  assert.equal(restored.data.deletedAt,undefined);
  assert.deepEqual((await readProject(client,user,alpha.id)).data.files,data.files);
  assert.equal(restored.data.audit.length,2);
  assert.equal(data.deletedAt,undefined);
});

test('recusa revisão desatualizada, conta divergente e gravação sem confirmação',async()=>{
  const client=api(()=>({result:{...alpha,revision:2}}));
  await assert.rejects(moveProject(client,user,summary(alpha)),ProjectConflict);
  await assert.rejects(writeProject(null,{id:'other'},alpha,data,'Salvar'),/proprietária/);
  await assert.rejects(readProject(client,{id:'other'},alpha.id),/proprietária/);
  await assert.rejects(writeProject(api(()=>({result:null})),user,alpha,data,'Salvar'),ProjectConflict);
  await assert.rejects(createProject(api(()=>({result:null})),user,alpha.id,data),/sem confirmação/);
  await assert.rejects(createProject(api(()=>({status:403,result:{code:'42501'}})),user,alpha.id,data),/conta/);
});

test('prévia salva só após confirmar o destino, com caminhos da conta e nova tentativa sem reenviar originais',async()=>{
  const paths=[];
  let fail=true;
  const client={storage:{from:bucket=>{
    assert.equal(bucket,'manny-files');
    return {upload:async(path,part,options)=>{
      assert.equal(options.upsert,false);
      paths.push(path);
      if(fail&&paths.length===2){fail=false;return {error:Error('Falha de rede')};}
      return {error:null};
    }};
  }}};
  const files=['a','b'].map(id=>({id,path:'temp/'+id,name:id+'.dwg',type:'dwg',size:3}));
  const steps=files.map(record=>({record,upload:{file:new Blob(['123'])}}));
  const batch={steps,next:{...emptyProject('Prévia'),files}};
  await assert.rejects(uploadPreview(client,user,alpha.id,{...batch,next:{...batch.next,demo:true}}),/prévia/);
  await assert.rejects(uploadPreview(client,user,alpha.id,batch),/Falha de rede/);
  const next=await uploadPreview(client,user,alpha.id,batch);
  assert.deepEqual(paths,['account-a/alpha/a.dwg','account-a/alpha/b.dwg','account-a/alpha/b.dwg']);
  assert.deepEqual(next.files.map(f=>f.path),paths.slice(0,2));
  assert.equal(batch.next.files[0].path,'temp/a');
});

test('tablet envia uma única revisão com a avulsa e a web a recupera apenas se mudou',async()=>{
  const {addEntry,today}=await import('../src/model.js');
  const {readNewerProject}=await import('../src/projectStore.js');
  let stored=structuredClone(alpha);
  const client=api((query,method,body)=>{
    assert.equal(query.get('owner_id'),'eq.'+user.id);
    assert.equal(query.get('id'),'eq.'+alpha.id);
    if(method==='PATCH'){
      assert.equal(query.get('revision'),'eq.1');
      assert.equal(body.data.entries.length,0);
      assert.equal(body.data.standaloneEntries.length,1);
      stored={...stored,...body};
    }
    return {result:method==='PATCH'?summary(stored):[query.get('select')==='revision'?{revision:stored.revision}:stored]};
  });
  assert.equal(await readNewerProject(client,user,alpha),null);
  const next=addEntry(alpha.data,{kind:'standalone',date:today(),activity:'Limpeza'});
  const tablet=await writeProject(client,user,alpha,next,'Execução salva');
  const web=await readNewerProject(client,user,alpha);
  assert.equal(web.revision,2);
  assert.deepEqual(web.data.entries,tablet.data.entries);
  assert.equal(await readNewerProject(client,user,web),null);
});
