import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateAreas,previewEstimate,setAreaEstimate,validateAreaEstimates} from '../src/areaBudget.js';
import {emptyProject,validateData} from '../src/model.js';
import {addAreaService,createWorkArea,renameWorkArea} from '../src/workAreas.js';
import {moveArea,setAreaDate} from '../src/areaPlan.js';

const reopen=data=>validateData(JSON.parse(JSON.stringify(data)));
function drawing(){
  const contour=(id,x,width)=>({
    id,name:id,layer:'POLIGONO-RUAS',semantic:'pavimentacao',closed:true,
    points:[[x,0],[x+width,0],[x+width,10],[x,10],[x,0]],
    source:{name:'Ruas.dwg',fileId:'file',objectId:id,revision:1,sha256:'hash',sourceType:'drawing'}
  });
  return {...emptyProject('Jardins'),cadDetails:[contour('A',0,10),contour('B',12,5.12346)],
    mapReference:{coordinateMode:'meters',minX:0,minY:0,scale:1,ratio:1,metersPerUnit:1}};
}
function project(){
  const data=createWorkArea(drawing(),{name:'Norte',discipline:'Pavimentação',service:'Base',withService:true},
    {ids:['A'],reviewed:true,thickness:.2});
  return addAreaService(data,data.workAreas[0].id,{discipline:'Drenagem',quantity:'12,5',unit:'m',confirmed:true});
}
const resource=(id,service,quantity,price)=>({id,sectionId:service.id,quantity,price,used:0});

test('Trecho sem serviço aceita preço por quantitativo físico e preserva data, posição e centavos',()=>{
  const first=project();
  const data=createWorkArea(first,{name:'Sul'},{ids:['B'],reviewed:true});
  const id=data.workAreas[1].id;
  const planned=setAreaDate(moveArea(data,id,1),id,'2026-12-18');
  const initial=estimateAreas(planned);
  assert.equal(initial.pending,2);
  assert.equal(initial.complete,false);
  assert.deepEqual(initial.rows.map(r=>[r.area.name,r.mode,r.quantity,r.unit,r.rate,r.amount]),[
    ['Sul','area',51.235,'m²',null,null],['Norte','area',100,'m²',null,null]
  ]);
  assert.equal(previewEstimate(initial.rows[0],{mode:'services'}).complete,false);
  const priced=setAreaEstimate(planned,id,{mode:'area',rate:'1.200,50',source:'  Cotação local  '});
  const saved=reopen(renameWorkArea(priced,id,{name:'Acesso sul'}));
  const result=estimateAreas(saved),[south]=result.rows;
  assert.equal(south.area.position,1);
  assert.equal(south.area.date,'2026-12-18');
  assert.equal(south.area.name,'Acesso sul');
  assert.equal(south.source,'Cotação local');
  assert.equal(south.rate,1200.5);
  assert.equal(south.amount,61507.62);
  assert.equal(result.total,south.amount);
  assert.equal(result.pending,1);
  assert.equal(planned.areaPlan[id].estimate,undefined);
  assert.deepEqual(saved.sections,planned.sections);
});

test('Preço do serviço substitui o recurso e mudar de método nunca soma área e serviços',()=>{
  const data=project(),[base,pipe]=data.sections,id=data.workAreas[0].id;
  data.resources=[resource('r1',base,2,30),resource('r2',pipe,4,10)];
  data.expenses=[{id:'paid',sectionId:base.id,amount:500,paid:true}];
  const [row]=estimateAreas(data).rows;
  assert.equal(row.mode,'services');
  assert.equal(row.amount,100);
  assert.equal(row.complete,true);
  const input={mode:'services',rate:'7,5',source:'Área',services:[{sectionId:base.id,rate:4.25,source:'Base'}]};
  const draft=previewEstimate(row,input);
  assert.equal(draft.amount,125);
  assert.equal(row.amount,100);
  assert.deepEqual(draft.services.map(s=>[s.quantity,s.unit,s.rate,s.resources,s.usingResources,s.amount]),[
    [20,'m³',4.25,60,false,85],[12.5,'m',null,40,true,40]
  ]);
  const priced=reopen(setAreaEstimate(data,id,input));
  assert.deepEqual(estimateAreas(priced).rows[0],draft);
  const changed=setAreaEstimate(priced,id,{mode:'area'});
  assert.equal(estimateAreas(changed).total,750);
  assert.equal(estimateAreas(setAreaEstimate(changed,id,{mode:'services'})).total,125);
  const cleared=setAreaEstimate(changed,id,{mode:'services',rate:'',services:[{sectionId:base.id,rate:''}]});
  assert.equal(estimateAreas(cleared).total,100);
  assert.equal(estimateAreas(cleared).rows[0].rate,null);
  assert.deepEqual(cleared.resources,data.resources);
  assert.deepEqual(cleared.expenses,data.expenses);
});

test('Subtotal inclui apenas preços conhecidos e conta cada trecho incompleto uma vez',()=>{
  const data=project(),[base,pipe]=data.sections;
  data.resources=[resource('a',base,2,3.125),resource('b',base,5,0),resource('c',pipe,0,10)];
  const result=estimateAreas(data),[row]=result.rows;
  assert.equal(result.complete,false);
  assert.equal(result.pending,1);
  assert.equal(row.pending,2);
  assert.equal(result.total,6.25);
  assert.deepEqual(row.services.map(s=>[s.amount,s.complete]),[[6.25,false],[null,false]]);
  const prices={mode:'services',services:[{sectionId:base.id,rate:'0,10'},{sectionId:pipe.id,rate:'0.30'}]};
  const estimated=estimateAreas(setAreaEstimate(data,row.area.id,prices));
  assert.equal(estimated.total,5.75);
  assert.equal(estimated.complete,true);
  assert.equal(estimated.pending,0);
});

test('Metas atualizadas recalculam preços na mesma unidade e inativam os incompatíveis',()=>{
  const data=project(),id=data.workAreas[0].id,service=data.sections[1];
  const priced=setAreaEstimate(data,id,{mode:'services',services:[{sectionId:service.id,rate:'4,50',source:'Rede'}]});
  priced.sections[1]={...service,target:30};
  assert.equal(estimateAreas(reopen(priced)).total,135);
  priced.sections[1]={...service,unit:'un'};
  const changed=estimateAreas(reopen(priced)).rows[0].services[1];
  assert.deepEqual([changed.rate,changed.source,changed.amount,changed.complete],[null,'',null,false]);
  assert.equal(priced.areaPlan[id].estimate.services[0].unit,'m');
  priced.sections[1]={...service,needsQuantityReview:true};
  assert.equal(estimateAreas(priced).rows[0].services[1].amount,null);
});

test('Preço do serviço legado acompanha a promoção para trecho com duas etapas',()=>{
  const data={...emptyProject('Obra'),sections:[{id:'old',name:'Sul',discipline:'Drenagem',target:20,unit:'m',points:[]}]};
  assert.equal(estimateAreas(data).rows[0].mode,'services');
  assert.throws(()=>setAreaEstimate(data,'old',{mode:'area',rate:10}),/quantitativo/);
  const priced=setAreaEstimate(data,'old',{mode:'services',services:[{sectionId:'old',rate:15}]});
  const saved=reopen(addAreaService(priced,'old',{discipline:'Energia',unit:'un',quantity:'4',confirmed:true}));
  assert.equal(saved.areaPlan.old,undefined);
  const [row]=estimateAreas(saved).rows;
  assert.equal(row.area.id,saved.workAreas[0].id);
  assert.equal(row.amount,300);
  assert.equal(row.pending,1);
  assert.equal(row.services[0].rate,15);
});

test('Recusa preços inválidos, referências cruzadas e registros malformados',()=>{
  const data=project(),areaId=data.workAreas[0].id,sectionId=data.sections[0].id;
  const save=input=>setAreaEstimate(data,areaId,input);
  for(const rate of [0,-1,'-1','1,2,3','10abc',true,Infinity,NaN,1e13]){
    assert.throws(()=>save({mode:'area',rate}),/preço/);
    assert.throws(()=>save({mode:'services',services:[{sectionId,rate}]}),/preço/);
  }
  assert.throws(()=>save({mode:'area',rate:1,source:'x'.repeat(201)}),/fonte/);
  assert.throws(()=>setAreaEstimate(data,'inexistente',{mode:'area'}),/Trecho/);
  assert.throws(()=>save({mode:'services',services:[{sectionId:'outro',rate:1}]}),/outro trecho/);
  assert.throws(()=>save({mode:'services',services:[{sectionId},{sectionId}]}),/repetido/);
  const valid=save({mode:'area',rate:1,services:[{sectionId,rate:2}]}).areaPlan[areaId].estimate;
  const price=valid.services[0];
  for(const estimate of [null,{}, {...valid,mode:'ambos'}, {...valid,rate:'1'}, {...valid,services:[price,price]},
      {...valid,services:[{...price,sectionId:'desconhecido'}]}, {...valid,services:[{...price,rate:-1}]}]){
    const invalid={...data,areaPlan:{[areaId]:{estimate}}};
    assert.throws(()=>validateAreaEstimates(invalid));
    assert.throws(()=>validateData(invalid));
  }
  assert.equal(data.areaPlan,undefined);
});
