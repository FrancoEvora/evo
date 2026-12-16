import test from 'node:test';
import assert from 'node:assert/strict';
import {stageDrawing} from '../src/cadStage.js';
import {fileRemovalInfo,trashFile} from '../src/fileLifecycle.js';
import {emptyProject,validateData} from '../src/model.js';
import {adoptTakeoff,reservations,reviewSelection,takeoffChanged,takeoffInventory} from '../src/takeoff.js';

function stage(data=emptyProject('Bairro'),{hash='v1',name='Base.dwg',replaceId,width=10,road=false}={}){
  const lot=(id,x,y,w,h)=>({id,name:id,layer:'LOTES',kind:'drawing',closed:true,length:2*(w+h),
    points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]]});
  const features=[lot('A',0,1,width,10),lot('B',10,1,10,10),lot('C',1,2,4,4),
    {id:'R',layer:'EIXOS',kind:'drawing',name:'Rua A',points:[[0,0],[30,0]],length:30,distances:[0,30]}];
  return stageDrawing(data,{format:'dwg',discipline:'urbanismo',sourceUnit:'meters',features,warnings:[]},{
    file:new File([hash],name),owner:'owner',project:'project',sha256:hash,replaceId,confirmedReference:true,
    roles:{A:'lots',B:'lots',C:'lots',R:road?'roads':'ignore'}
  }).next;
}
const project=()=>{
  const data=stage();
  const workAreas=data.lots.slice(0,2).map((lot,i)=>({
    id:'area'+i,number:i+1,name:'Setor '+(i+1),street:'Rua A',
    selection:reviewSelection(data,{ids:[lot.id],reviewed:true})
  }));
  return validateData(JSON.parse(JSON.stringify({...data,workAreas})));
};
const service=({id,name,street},service)=>({id:service,areaId:id,name,street,service,
  discipline:'Pavimentação',target:1,unit:'un',points:[]});

test('A definição física exige conferência e reserva os polígonos sem criar serviços',()=>{
  const data=project(),[a,b,nested]=data.lots;
  const copy={...a,id:'other',points:[...a.points].reverse(),source:{...a.source,layer:'CÓPIA',objectId:'D'}};
  data.lots.push(copy);
  const held=reservations(data,undefined,takeoffInventory(data).rows);
  assert.equal(data.sections.length,0);
  assert.equal(held.get(a.id),data.workAreas[0]);
  assert.equal(held.get('other'),data.workAreas[0]);
  assert.equal(held.get(b.id),data.workAreas[1]);
  assert.throws(()=>reviewSelection(data,{ids:[nested.id]}),/Confira/);
  assert.throws(()=>reviewSelection(data,{ids:[nested.id,nested.id],reviewed:true}),/duplicada/);
  assert.throws(()=>reviewSelection(data,{ids:[nested.id],reviewed:true}),/sobrepostas/);
  assert.throws(()=>reviewSelection(data,{ids:['other'],reviewed:true}),/Setor 1/);
  assert.throws(()=>reviewSelection(data,{ids:[b.id],reviewed:true}),/Setor 2/);
});

test('Serviços do mesmo trecho compartilham a seleção com metas e travas independentes',()=>{
  const data=project(),[first,second]=data.workAreas;
  data.sections=[service(first,'Base'),service(first,'Pintura'),service(second,'Capa')];
  const selection=structuredClone(first.selection);
  const adopt=(d,sectionId,opts={})=>adoptTakeoff(d,{ids:[d.lots[0].id],reviewed:true,sectionId,...opts});
  const base=adopt(data,'Base',{thickness:'0,20'});
  const next=adopt(base,'Pintura');
  assert.deepEqual(next.sections.map(s=>[s.target,s.unit]),[[20,'m³'],[100,'m²'],[1,'un']]);
  assert.deepEqual(next.workAreas[0].selection,selection);
  assert.equal(takeoffChanged(next.sections[0],takeoffInventory(next).rows),false);
  assert.throws(()=>adopt(next,'Capa'),/Setor 1/);
  assert.throws(()=>adopt(next,'Base',{ids:[data.lots[1].id]}),/Setor 2/);
  const schedule=[{id:'sc',sectionId:'Base',quantity:18,unit:'m³',responsible:'Equipe A',start:'2026-12-14',end:'2026-12-16'}];
  assert.throws(()=>adopt({...next,schedule},'Base',{thickness:.1}),/compromissos/);
  const entries=[{id:'m',sectionId:'Base',state:'approved',quantity:1,date:'2026-12-14'}];
  assert.throws(()=>adopt({...next,entries},'Base',{thickness:.25}),/protegida/);
  assert.equal(adopt({...next,entries},'Pintura',{factor:2}).sections[1].target,200);
});

test('A lixeira e a troca de revisão protegem a seleção física sem serviços, mesmo com contorno idêntico',()=>{
  const data=project(),id=data.files[0].id;
  assert.match(fileRemovalInfo(data,id).reason,/Setor 1/);
  assert.throws(()=>trashFile(data,id,{detachSections:true}),/Setor 1/);
  for(const width of [9,10])
    assert.throws(()=>stage(data,{hash:'v2',replaceId:id,width}),/Revisão bloqueada.*Setor 1/);
  const next=stage(data,{road:true});
  assert.equal(next.roads.length,1);
  assert.deepEqual(next.workAreas,data.workAreas);
  const t=next.workAreas[0].selection;
  assert.equal(takeoffChanged({...t,takeoff:t},takeoffInventory(next).rows),false);
  const extra=stage(data,{hash:'outro',name:'Complemento.dwg',road:true});
  const otherId=extra.roads[0].source.fileId;
  assert.equal(fileRemovalInfo(extra,otherId).reason,'');
  assert.deepEqual(trashFile(extra,otherId).workAreas,data.workAreas);
});

test('Uma nova classificação no mesmo arquivo não pode ocultar o contorno já selecionado',()=>{
  const feature={id:'P',name:'Praça',layer:'POLIGONO-RUAS',kind:'drawing',closed:true,semantic:'pavimentacao',
    points:[[0,0],[10,0],[10,10],[0,10],[0,0]],length:40};
  const read=(data,role)=>stageDrawing(data,{format:'dwg',sourceUnit:'meters',features:[feature],warnings:[]},{
    file:new File(['mesmo arquivo'],'Ruas.dwg'),owner:'owner',project:'project',sha256:'ruas',
    confirmedReference:true,roles:{P:role}
  }).next;
  const data=read(emptyProject('Bairro'),'reference');
  const selection=reviewSelection(data,{ids:[data.cadDetails[0].id],reviewed:true});
  data.workAreas=[{id:'area',number:1,name:'Praça',street:'Rua A',selection}];
  assert.throws(()=>read(data,'lots'),/altera a seleção.*Praça/);
  assert.equal(takeoffInventory(data).rows[0].kind,'Contorno');
});
