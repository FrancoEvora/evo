import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,validateData} from '../src/model.js';
import {stageDrawing} from '../src/cadStage.js';
import {applyGenerated,generateSections,updateSectionGeometry} from '../src/roads.js';
import {assertNotTrashed,fileRemovalInfo,trashFile,restoreFile} from '../src/fileLifecycle.js';

const persist=data=>validateData(JSON.parse(JSON.stringify(data)));
const blank=()=>emptyProject('Bairro');
function stage(data=blank(),{hash='base',name='Base.dwg',replaceId,offset=0,mode='all'}={}){
  const sourceUnit='meters';
  const roles=mode==='details'?{D:'reference'}:{R:'roads',L:'lots',D:'reference'};
  const features=[
    {id:'R',layer:'EIXOS',kind:'drawing',name:'Rua A',points:[[0,0],[100,0]],length:100,distances:[0,100]},
    {id:'L',layer:'LOTES',kind:'drawing',name:'Lote 1',points:[[0,1],[10,1],[10,10],[0,10],[0,1]],closed:true,length:38},
    {id:'D',layer:'REDE',kind:'drawing',name:'Galeria',points:[[4,3],[5,6]],length:Math.sqrt(10)}
  ];
  for(const feature of features)for(const p of feature.points)p[0]+=offset;
  return stageDrawing(data,{format:'dwg',crs:'EPSG:31983',sourceUnit,features,warnings:[]},{
    file:new File(['source'],name),owner:'owner',project:'project',sha256:hash,roles,confirmedReference:true,replaceId
  });
}
function linked(){
  const base=stage().next;
  const data=applyGenerated(base,generateSections(base).candidates);
  const s=data.sections[0];
  Object.assign(s,{target:100,unit:'m',needsQuantityReview:false,responsible:'Equipe 1'});
  data.entries=[{id:'med',sectionId:s.id,state:'approved',quantity:8,date:'2026-12-14'}];
  data.expenses=[{id:'d',sectionId:s.id,amount:30,paid:false}];
  data.resources=[{id:'t',sectionId:s.id,quantity:100,used:8,price:3}];
  data.schedule=[{id:'sc',sectionId:s.id,quantity:50,unit:'m',responsible:s.responsible,start:'2026-12-14',end:'2026-12-16'}];
  return persist(data);
}

test('remove original em partes e restaura caminhos privados, IDs e projeção sem alterar a entrada',()=>{
  const data=persist(stage().next);
  const file=data.files[0];
  file.parts=[{path:'owner/project/f-0.part',start:0,end:6}];
  delete file.path;
  const before=structuredClone(data);
  assert.deepEqual(fileRemovalInfo(data,file.id),{roads:1,lots:1,details:1,linkedSections:0,reason:''});
  const removed=persist(trashFile(data,file.id,{deletedAt:'2026-12-16T14:00:00Z'}));
  assert.deepEqual(data,before);
  for(const key of ['files','roads','lots','cadDetails','cadSources'])assert.deepEqual(removed[key],[]);
  assert.equal(removed.mapReference,undefined);
  assert.equal(removed.sourceExtent,undefined);
  assert.equal(removed.fileTrash[0].deletedAt,'2026-12-16T14:00:00Z');
  assert.throws(()=>assertNotTrashed(removed,'base'),/lixeira/);
  assertNotTrashed(removed,'segundo');
  const restored=persist(restoreFile(removed,file.id));
  assert.deepEqual(restored,{...before,fileTrash:[]});
  assert.equal(removed.fileTrash.length,1);
  assert.throws(()=>restoreFile(restored,file.id),/não encontrado/);
  assert.throws(()=>trashFile(removed,file.id),/não encontrado/);
});

test('retirar uma base de várias mantém o referencial e recompõe a extensão das camadas visíveis',()=>{
  const first=stage();
  const second=stage(first.next,{name:'Drenagem.dwg',hash:'network',offset:2,mode:'details'});
  const data=persist(second.next);
  const removed=trashFile(data,first.record.id);
  assert.deepEqual(removed.files.map(x=>x.id),[second.record.id]);
  assert.deepEqual(removed.cadSources.map(x=>x.fileId),[second.record.id]);
  assert.deepEqual(removed.mapReference,data.mapReference);
  assert.deepEqual(removed.cadDetails,[data.cadDetails[1]]);
  assert.ok(removed.sourceExtent.every((v,i)=>Math.abs(v-[6,3,7,6][i])<1e-9));
  const restored=restoreFile(removed,first.record.id);
  assert.deepEqual(restored.mapReference,data.mapReference);
  assert.deepEqual(restored.sourceExtent,data.sourceExtent);
  assert.deepEqual(new Set(restored.cadDetails.map(x=>x.id)),new Set(data.cadDetails.map(x=>x.id)));
});

test('revisões são movidas juntas e o histórico não admite exclusão isolada nem vínculos quebrados',()=>{
  const first=stage();
  const second=stage(first.next,{hash:'new',replaceId:first.record.id});
  const old=first.record.id,id=second.record.id;
  const data=persist(second.next);
  assert.match(fileRemovalInfo(data,old).reason,/revisão/);
  assert.throws(()=>trashFile(data,old),/histórico/);
  const removed=persist(trashFile(data,id));
  assert.deepEqual(removed.files,[]);
  assert.deepEqual(removed.cadSources,[]);
  assert.equal(removed.fileTrash.length,1);
  assert.throws(()=>assertNotTrashed(removed,'base'),/lixeira/);
  const restored=restoreFile(removed,id);
  assert.deepEqual(restored.files,data.files);
  assert.deepEqual(restored.cadSources,data.cadSources);
  data.files.pop();
  assert.throws(()=>trashFile(data,id),/incompleto/);
});

test('desvincula só após confirmação, preserva medições e religa o eixo sem sobrescrever edições posteriores',()=>{
  const data=linked(),id=data.files[0].id;
  const before=structuredClone(data);
  assert.equal(fileRemovalInfo(data,id).linkedSections,1);
  assert.throws(()=>trashFile(data,id),/desvinculação/);
  const removed=persist(trashFile(data,id,{detachSections:true}));
  assert.equal(removed.sections[0].origin,'manual');
  assert.equal(removed.sections[0].roadId,undefined);
  assert.equal(removed.sections[0].source,undefined);
  assert.deepEqual(removed.sections[0].points,data.sections[0].points);
  for(const key of ['mapReference','entries','resources','expenses','schedule'])assert.deepEqual(removed[key],data[key]);
  removed.sections[0].name='Renomeado';
  removed.entries[0].quantity=9;
  const restored=restoreFile(removed,id);
  assert.deepEqual(restored.sections[0],{...data.sections[0],name:'Renomeado'});
  assert.equal(restored.entries[0].quantity,9);
  assert.deepEqual(data,before);
  const edited=updateSectionGeometry(removed,removed.sections[0].id,[[1,1],[4,1]]);
  assert.deepEqual(restoreFile(edited,id).sections,edited.sections);
});

test('protege vínculos de quantitativo por desenho, hash e objeto, mesmo ao desvincular eixos',()=>{
  const data=linked(),id=data.files[0].id;
  for(const takeoff of [{fileId:id},{sha256:'base'},{items:[{id:data.cadDetails[0].id}]}]){
    data.sections[0].takeoff=takeoff;
    assert.match(fileRemovalInfo(data,id).reason,/quantitativos/);
    assert.throws(()=>trashFile(data,id,{detachSections:true}),/quantitativos/);
    assert.equal(data.files.length,1);
  }
});

test('recusa restaurar sobre revisão ativa homônima, original repetido, outra projeção ou geometria duplicada',()=>{
  const data=stage().next,id=data.files[0].id;
  const removed=trashFile(data,id);
  const other=(options)=>stage(removed,{name:'Outro.dwg',hash:'other',...options}).next;
  assert.throws(()=>restoreFile(other({offset:1}),id),/origem/);
  assert.throws(()=>restoreFile(other({name:'base.DWG'}),id),/mesmo nome/);
  assert.throws(()=>restoreFile(other({}),id),/duplicaria elementos/);
  assert.throws(()=>restoreFile({...removed,files:[{id:'new',name:'novo.dwg',nativeSource:{sha256:'base'}}]},id),/já faz parte/);
  assert.throws(()=>restoreFile({...removed,mapReference:{...data.mapReference,crs:'EPSG:31982'}},id),/projeção/);
  assert.throws(()=>restoreFile({...removed,sections:[{id:'test',points:[[2,2],[5,2]]}]},id),/referência/);
  assert.equal(removed.fileTrash.length,1);
});

test('guarda anexos sem geometria e protege a imagem de fundo referenciada',()=>{
  const data=blank();
  const file={id:'doc',type:'rvt',path:'owner/a/doc.rvt',name:'Base.rvt',nativeSource:{sha256:'rvt',revision:1,role:'complementary'}};
  data.files.push(file);
  assert.throws(()=>trashFile({...data,background:{path:file.path}},file.id),/fundo/);
  const removed=trashFile(data,file.id);
  assert.equal(removed.fileTrash[0].file.id,file.id);
  assert.deepEqual(restoreFile(removed,file.id),{...data,fileTrash:[]});
});
