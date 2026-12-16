import test from 'node:test';
import assert from 'node:assert/strict';
import {areaCount} from '../src/areaSchema.js';
import {emptyProject,sectionMetrics,totals,validateData} from '../src/model.js';
import {reviewSelection} from '../src/takeoff.js';
import {addAreaService,areaRows,createWorkArea,renameWorkArea} from '../src/workAreas.js';

const reopen=data=>validateData(JSON.parse(JSON.stringify(data)));
const details={name:'Acesso principal',street:'Av. Central'};
const drawing=()=>{
  const polygon=(id,x,w)=>({
    id,name:id,layer:'POLIGONO-RUAS',semantic:'pavimentacao',closed:true,
    points:[[x,0],[x+w,0],[x+w,10],[x,10],[x,0]],
    source:{fileId:'base',name:'Urbanístico.dwg',objectId:id,revision:1,sha256:'hash',sourceType:'drawing'}
  });
  return {...emptyProject('Jardins'),cadDetails:[polygon('A',0,5),polygon('B',5,10),polygon('C',15,3)],
    mapReference:{coordinateMode:'meters',scale:1,ratio:1,minX:0,minY:0,metersPerUnit:1}};
};
const selected={ids:['A','B'],reviewed:true};
const base={discipline:'Pavimentação',service:'Base granular'};
const coating={discipline:'Pavimentação',service:'Pintura de ligação',confirmed:true,useBase:true};
function twoServices(){
  const data=createWorkArea(drawing(),{...details,...base,withService:true},{...selected,thickness:'0,20'});
  return addAreaService(data,data.workAreas[0].id,coating);
}

test('O desenho começa sem trechos e a seleção conferida persiste mesmo sem serviço',()=>{
  const data=drawing();
  assert.deepEqual(areaRows(data),[]);
  assert.throws(()=>createWorkArea(data,details,{ids:['A']}),/confira/);
  assert.throws(()=>createWorkArea(data,details,{ids:[],reviewed:true}),/Marque/);
  assert.throws(()=>createWorkArea(data,{name:'   '},selected),/nome/);
  const saved=reopen(createWorkArea(data,details,selected));
  assert.equal(areaCount(data),0);
  assert.equal(areaCount(saved),1);
  assert.deepEqual(saved.sections,[]);
  const [row]=areaRows(saved);
  assert.equal(row.code,'T01');
  assert.equal(row.name,details.name);
  assert.deepEqual(row.services,[]);
  assert.deepEqual(row.selection.items.map(i=>i.objectId),['A','B']);
  assert.equal(row.selection.target,150);
  assert.equal(row.selection.unit,'m²');
  assert.throws(()=>createWorkArea(saved,{name:'Outro trecho'},{ids:['A','C'],reviewed:true}),/Acesso principal/);
  const next=createWorkArea(saved,{name:'Rua C'},{ids:['C'],reviewed:true});
  assert.deepEqual(areaRows(next).map(a=>[a.code,a.selection.base]),[['T01',150],['T02',30]]);
});

test('Etapas da mesma disciplina usam a área original e conversões independentes',()=>{
  const data=reopen(twoServices());
  const [row]=areaRows(data);
  assert.equal(areaCount(data),1);
  assert.equal(row.services.length,2);
  assert.notEqual(row.services[0].id,row.services[1].id);
  assert.deepEqual(row.services.map(s=>[s.areaId,s.service,s.target,s.unit]),[
    [row.id,base.service,30,'m³'],[row.id,coating.service,150,'m²']
  ]);
  assert.equal(row.selection.thickness,null);
  assert.equal(row.services[0].takeoff.thickness,.2);
  assert.equal(row.selection.target,150);
  assert.throws(()=>addAreaService(data,row.id,{...coating,service:' BASE    GRANULAR '}),/já existe/);
  assert.throws(()=>addAreaService(data,row.id,{...coating,confirmed:false}),/Confira/);
  const manual={discipline:'Drenagem',confirmed:true,quantity:'1.230,75',unit:'m'};
  const extra=addAreaService(data,row.id,manual);
  assert.equal(extra.sections.at(-1).target,1230.75);
  assert.equal(extra.sections.at(-1).takeoff,undefined);
  assert.throws(()=>addAreaService(extra,row.id,{...manual,service:'Drenagem'}),/já existe/);
  assert.throws(()=>addAreaService(data,row.id,{...manual,quantity:'-1'}),/positiva/);
  const changed={...data,cadDetails:data.cadDetails.slice(1)};
  assert.throws(()=>addAreaService(changed,row.id,{...coating,service:'Imprimação'}),/revisão/);
});

test('Renomear propaga o cadastro aos serviços e mantém vínculos e totais por trecho',()=>{
  const data=createWorkArea(twoServices(),{name:'Sul',...base,withService:true},{ids:['C'],reviewed:true});
  const [first,second,other]=data.sections;
  const [area]=data.workAreas;
  data.resources=data.sections.map((s,i)=>({id:'r'+i,sectionId:s.id,quantity:s.target,used:0,price:[10,3,2][i]}));
  data.expenses=data.sections.map((s,i)=>({id:'d'+i,sectionId:s.id,amount:[80,60,25][i],paid:i===0}));
  data.entries=[
    {id:'a',sectionId:first.id,quantity:15,state:'approved'},
    {id:'b',sectionId:second.id,quantity:30,state:'pending'}
  ];
  const saved=reopen(renameWorkArea(data,area.id,{name:'  Acesso   norte  ',street:' Rua A '}));
  const [north,south]=areaRows(saved);
  assert.equal(north.id,area.id);
  assert.equal(north.code,'T01');
  assert.equal(north.name,'Acesso norte');
  assert.equal(north.street,'Rua A');
  assert.deepEqual(north.services.map(s=>[s.id,s.name,s.street]),[
    [first.id,north.name,north.street],[second.id,north.name,north.street]
  ]);
  assert.equal(south.services[0].id,other.id);
  assert.equal(south.name,'Sul');
  assert.equal(data.workAreas[0].name,details.name);
  assert.equal(sectionMetrics(saved,north.services[0]).pct,50);
  assert.equal(sectionMetrics(saved,north.services[1]).pending,30);
  const byArea=[north,south].map(a=>totals(saved,a.services));
  assert.deepEqual(byArea.map(t=>[t.budget,t.actual,t.paid,t.payable,t.earned,t.pending]),[
    [750,140,80,60,150,1],[60,25,0,25,0,0]
  ]);
  assert.equal(totals(saved).budget,810);
  assert.equal(totals(saved).actual,165);
  assert.deepEqual(totals(saved),totals(data));
});

test('Adicionar serviço ao legado mantém a meta convertida, o histórico e o traçado original',()=>{
  const data=drawing();
  const takeoff=reviewSelection(data,{...selected,thickness:.2});
  const original={id:'old',...details,...base,points:[[0,0],[15,0]],target:30,unit:'m³',takeoff};
  data.sections=[original];
  data.entries=[{id:'m',sectionId:'old',state:'approved',quantity:6}];
  data.schedule=[{id:'p',sectionId:'old',quantity:8,unit:'m³',start:'2026-12-14',end:'2026-12-16',responsible:'Equipe'}];
  const [old]=areaRows(data);
  assert.equal(old.legacy,true);
  assert.equal(data.workAreas,undefined);
  const saved=reopen(addAreaService(data,old.id,coating));
  const [row]=areaRows(saved);
  assert.equal(row.legacy,false);
  assert.equal(row.code,old.code);
  assert.equal(row.anchorSectionId,original.id);
  assert.equal(areaCount(saved),1);
  assert.deepEqual(row.services.map(s=>[s.target,s.unit]),[[30,'m³'],[150,'m²']]);
  assert.deepEqual(row.services[0].points,original.points);
  assert.deepEqual(row.services[0].takeoff,takeoff);
  assert.deepEqual(saved.schedule,data.schedule);
  assert.equal(sectionMetrics(saved,row.services[0]).approved,6);
  assert.equal(sectionMetrics(saved,row.services[1]).approved,0);
  assert.equal(original.areaId,undefined);
  assert.throws(()=>reopen({...saved,sections:saved.sections.slice(1),entries:[],schedule:[]}),/traçado original/);
});

test('Trecho antigo sem seleção CAD aceita nova meta manual e conserva seu código em uma obra mista',()=>{
  const data=drawing();
  data.sections=[{id:'old',name:'Antigo',discipline:'Drenagem',target:12,unit:'m',points:[[1,1],[13,1]]}];
  const mixed=createWorkArea(data,details,selected);
  const renamed=renameWorkArea(mixed,'old',{name:'Galeria oeste'});
  assert.equal(areaCount(renamed),2);
  assert.throws(()=>addAreaService(renamed,'old',coating),/revisão/);
  const saved=reopen(addAreaService(renamed,'old',{...coating,useBase:false,quantity:'40,5',unit:'m²'}));
  const [old,current]=areaRows(saved);
  assert.deepEqual([old.code,old.name,old.selection],['T01','Galeria oeste',null]);
  assert.deepEqual(old.services.map(s=>[s.target,s.unit]),[[12,'m'],[40.5,'m²']]);
  assert.equal(current.code,'T02');
  assert.equal(current.services.length,0);
  assert.equal(areaCount(saved),2);
});

test('A restauração rejeita códigos repetidos, objetos compartilhados entre trechos e serviços órfãos',()=>{
  const data=twoServices(),[area]=data.workAreas;
  const duplicate={...area,id:'outro'};
  assert.throws(()=>reopen({...data,workAreas:[area,duplicate]}),/Código/);
  assert.throws(()=>reopen({...data,workAreas:[area,{...duplicate,number:2}]}),/mais de um trecho/);
  assert.throws(()=>reopen({...data,workAreas:[{...area,selection:null}]}),/seleção/);
  for(const mismatch of [{areaId:'inexistente'},{name:'Outra via'},{street:'Rua B'}]){
    const sections=data.sections.map((s,i)=>i?s:{...s,...mismatch});
    assert.throws(()=>reopen({...data,sections}),/diverge/);
  }
  const next=createWorkArea(data,{name:'Rua C',...base,withService:true},{ids:['C'],reviewed:true});
  next.sections.at(-1).takeoff=area.selection;
  assert.throws(()=>reopen(next),/pertence a outro trecho/);
});
