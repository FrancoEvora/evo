import test from 'node:test';
import assert from 'node:assert/strict';
import {areaRows,activeSections,areaCount} from '../src/areaSchema.js';
import {mapView,sectionShapes,mapLabels} from '../src/sectionMap.js';
import {adoptTakeoff,reviewSelection} from '../src/takeoff.js';
import {estimateAreas,setAreaEstimate,setAreaEstimates} from '../src/areaBudget.js';
import {renameWorkArea,createWorkArea,addAreaService} from '../src/workAreas.js';
import {setAreaDate,setAreaDates,moveArea} from '../src/areaPlan.js';
import {emptyProject,validateData} from '../src/model.js';

const old={id:'old',origin:'automatic',name:'Eixo',discipline:'Drenagem',needsQuantityReview:true,
  target:1,unit:'un',points:[[0,50],[100,50]],responsible:'A definir'};
const shape=(id,x)=>({id,layer:'RUAS',semantic:'pavimentacao',closed:true,
  points:[[x,0],[x+8,0],[x+8,5],[x,5],[x,0]],
  source:{name:'base.dwg',fileId:'origem',revision:1,sha256:'hash',objectId:id}});
const project=()=>({...emptyProject('Teste'),mapReference:{coordinateMode:'meters',scale:1,metersPerUnit:1,minX:0,minY:0,ratio:1},
  cadDetails:[shape('a',0),shape('b',20),shape('c',40)],sections:[structuredClone(old)]});
const add=(d,id)=>createWorkArea(d,{name:'Rua '+id},{ids:[id],reviewed:true});
const read=d=>validateData(JSON.parse(JSON.stringify(d)));

test('Eixos automáticos sem uso permanecem no arquivo sem aparecer na operação',()=>{
  const d=project();
  assert.deepEqual(activeSections(d),[]);
  assert.deepEqual(areaRows(d),[]);
  assert.equal(mapView(d).sections.length,0);
  assert.equal(sectionShapes(d).size,0);
  assert.equal(estimateAreas(d).pending,0);
  assert.deepEqual(d.sections,[old]);
  for(const key of ['resources','expenses','entries','schedule']){
    assert.equal(areaCount({...d,[key]:[{sectionId:'old'}]}),1);
  }
  assert.equal(areaCount({...d,schedule:[{predecessorId:old.id}]}),1);
  for(const change of [{customName:true},{geometryEdited:true},{responsible:'Equipe'},{needsQuantityReview:false}]){
    assert.equal(areaCount({...d,sections:[{...old,...change}]}),1);
  }
});

test('Sequência, identificação, contorno, preço e data persistem sem serviço ou compromisso',()=>{
  let d=add(add(project(),'a'),'b');
  const [a,b]=areaRows(d);
  d=moveArea(d,b.id,1);
  d=setAreaDates(d,[{area:a,date:'2027-03-15'},{area:b,date:'2027-03-11'}]);
  d=setAreaEstimates(d,new Map([[a.id,{mode:'area',rate:'2,50'}],[b.id,{mode:'area',rate:3}]]));
  d=read(add(renameWorkArea(d,a.id,{name:'Sul'}),'c'));
  assert.deepEqual(areaRows(d).map(a=>[a.code,a.position,a.name,a.date]),[
    ['T02',1,'Rua b','2027-03-11'],['T01',2,'Sul','2027-03-15'],['T03',3,'Rua c','']]);
  const view=mapView(d);
  assert.deepEqual([...mapLabels(view).values()].map(x=>x.code),['T02','T01','T03']);
  assert.deepEqual(sectionShapes(view).get(b.id)[0].points,d.cadDetails[1].points);
  assert.deepEqual(estimateAreas(d).rows.map(r=>r.amount),[120,100,null]);
  assert.equal(estimateAreas(d).total,220);
  assert.equal(estimateAreas(d).pending,1);
  d=read(setAreaDate(moveArea(d,a.id,1),a.id,''));
  assert.equal(areaRows(d)[0].date,'');
  assert.equal(estimateAreas(d).rows[0].amount,100);
  assert.deepEqual(d.sections,[old]);
  assert.equal(d.schedule,undefined);
});

test('Datas inválidas, posições inexistentes e preços inválidos não deixam lotes pela metade',()=>{
  const d=add(add(project(),'a'),'b'),[a,b]=areaRows(d);
  for(const date of ['2027-02-29','2026-06-31','12/09/2027','2026-05-09T00:00',null])
    assert.throws(()=>setAreaDates(d,[{area:a,date:'2028-02-29'},{area:b,date}]),/data/i);
  assert.throws(()=>setAreaDate(d,'ausente','2027-05-21'));
  for(const n of [0,1.2,3])assert.throws(()=>moveArea(d,a.id,n));
  assert.throws(()=>read({...d,areaOrder:[a.id,a.id]}));
  assert.throws(()=>read({...d,areaPlan:{ausente:{date:'2027-03-15'}}}));
  assert.throws(()=>setAreaEstimates(d,[[a.id,{mode:'area',rate:'1,2'}],[b.id,{mode:'area',rate:'-2'}]]));
  assert.equal(d.areaPlan,undefined);
  assert.equal(d.areaOrder,undefined);
});

test('A seleção salva substitui o eixo visual sem apagar o traçado, inclusive após nova medição',()=>{
  let d=project();
  d.sections[0].customName=true;
  d=add(d,'c');
  d=moveArea(d,'old',2);
  d=setAreaDate(d,'old','2026-12-18');
  d=setAreaEstimate(d,'old',{mode:'services'});
  d=read(adoptTakeoff(d,{sectionId:'old',ids:['a'],reviewed:true}));
  const physical=areaRows(d)[1];
  assert.equal(physical.date,'2026-12-18');
  assert.equal(d.areaPlan.old,undefined);
  assert.equal(d.areaPlan[physical.id].estimate.mode,'services');
  assert.equal(physical.services[0].id,'old');
  assert.equal(physical.code,'T01');
  d=addAreaService(d,physical.id,{discipline:'Pavimentação',confirmed:true,useBase:true});
  d=read(adoptTakeoff(d,{sectionId:'old',ids:['b'],reviewed:true}));
  assert.deepEqual(d.sections[0].points,old.points);
  assert.equal(d.sections[0].takeoff.items[0].id,'b');
  for(const s of d.sections){
    const view=mapView(d,'Todas',s.id);
    assert.deepEqual(sectionShapes(view).get(s.id),[{area:true,points:d.cadDetails[0].points}]);
  }
  const legacy=project();
  legacy.sections[0].takeoff=reviewSelection(legacy,{ids:['a'],reviewed:true});
  Object.assign(legacy.sections[0],{target:40,unit:'m²',needsQuantityReview:false});
  assert.deepEqual(sectionShapes(mapView(legacy)).get('old')[0].points,legacy.cadDetails[0].points);
});
