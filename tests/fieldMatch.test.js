import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {addAreaService,createWorkArea} from '../src/workAreas.js';
import {createTakeoffSection} from '../src/takeoffSection.js';
import {createFieldIndex,matchField,MAX_ACCURACY_M} from '../src/fieldMatch.js';

const feature=(id,points,sourceType='drawing')=>({
  id,points,name:id,closed:sourceType==='drawing',semantic:'pavimentacao',layer:'POLIGONO-RUAS',
  source:{fileId:'base',objectId:id,revision:1,name:'obra.dwg',sha256:'abc',sourceType}
});
const square=(id,x,width=20)=>feature(id,[[x,0],[x+width,0],[x+width,width],[x,width],[x,0]]);
const project=(...cadDetails)=>({...emptyProject('Jardins'),cadDetails,
  mapReference:{coordinateMode:'meters',scale:2,ratio:1,minX:0,minY:0,metersPerUnit:0.5}});
const select=(data,name,...ids)=>createWorkArea(data,{name},{ids,reviewed:true});
const line=(id,points)=>({id,name:id,points,unit:'m',target:10});
const locate=(data,p,radius)=>matchField(createFieldIndex(data),p,radius);

test('trecho sem serviço, com duas áreas, não cria eixo nem altera a obra',()=>{
  const data=select(project(square('A',0),square('B',100)),'Rua Sul','A','B');
  const original=JSON.stringify(data);
  const index=createFieldIndex(data);
  const point=matchField(index,[116,10],1.8);
  assert.equal(point.suggested.name,'Rua Sul');
  assert.equal(point.suggested.services.length,0);
  assert.equal(point.nearest.inside,true);
  assert.equal(point.nearest.distance,0);
  assert.equal(point.nearest.boundaryDistance,2);
  assert.deepEqual(point.nearest.nearestPoint,[120,10]);
  const gap=matchField(index,[52,10],10);
  assert.equal(gap.reason,'none');
  assert.equal(gap.nearest.distance,16);
  assert.deepEqual(gap.nearest.nearestPoint,[20,10]);
  assert.equal(JSON.stringify(data),original);
});

test('serviços distintos no mesmo local contam uma única vez e revisão CAD obsoleta não sugere',()=>{
  let data=select(project(square('A',0)),'Rua B','A');
  for(const service of ['Base','Imprimação'])
    data=addAreaService(data,data.workAreas[0].id,{service,discipline:'Pavimentação',useBase:true,confirmed:true});
  const match=locate(data,[10,10]);
  assert.equal(match.matches.length,1);
  assert.equal(match.suggested.services.length,2);
  data.cadDetails[0].source.revision++;
  assert.equal(createFieldIndex(data).unavailable,1);
  assert.equal(locate(data,[10,10]).suggested,null);
});

test('quantitativo legado mantém polígono côncavo e fecha a última aresta',()=>{
  const shape=feature('L',[[0,0],[30,0],[30,10],[10,10],[10,30],[0,30],[0,0]]);
  const data=createTakeoffSection({...project(shape),demo:true},{name:'Acesso',discipline:'Pavimentação'},{ids:['L'],reviewed:true});
  const hit=locate(data,[2,14]);
  assert.equal(hit.suggested.legacy,true);
  assert.deepEqual(hit.nearest.nearestPoint,[0,14]);
  assert.equal(hit.nearest.boundaryDistance,1);
  const recess=locate(data,[20,18],4);
  assert.equal(recess.nearest.inside,false);
  assert.equal(recess.nearest.distance,4);
  assert.equal(recess.reason,'boundary');
  assert.equal(recess.suggested,null);
});

test('linha inclinada usa projeção perpendicular em metros e limita ao segmento',()=>{
  const data={...project(square('base',0,80)),sections:[line('Eixo',[[0,0],[0,0],[20,20]])]};
  const near=locate(data,[12,8],1.5);
  assert.equal(near.suggested.name,'Eixo');
  assert.deepEqual(near.nearest.nearestPoint,[10,10]);
  assert.equal(near.nearest.boundaryDistance,null);
  assert.equal(near.nearest.distance,Math.SQRT2);
  assert.equal(locate(data,[12,8]).suggested,null);
  const end=locate(data,[26,28],5);
  assert.equal(end.nearest.distance,5);
  assert.deepEqual(end.nearest.nearestPoint,[20,20]);
});

test('dispositivo pontual dos quantitativos usa distância real',()=>{
  const data=select(project(feature('PV',[[25,30]],'structure')),'Poço de visita','PV');
  const at=locate(data,[31,38],5);
  assert.equal(at.suggested.name,'Poço de visita');
  assert.equal(at.nearest.kind,'point');
  assert.equal(at.nearest.distance,5);
  assert.equal(locate(data,[31,38],4.99).suggested,null);
});

test('fronteira, sobreposição e encontro de linhas nunca escolhem um trecho arbitrário',()=>{
  const adjacent=select(select(project(square('A',0),square('B',20)),'Rua A','A'),'Rua B','B');
  assert.equal(locate(adjacent,[20,10]).reason,'ambiguous');
  assert.equal(locate(adjacent,[19,10],0.5).suggested,null);
  assert.equal(locate(adjacent,[19,10],0.49).suggested.name,'Rua A');
  // Two independent legacy records can overlap even though new takeoffs reject this.
  const overlap={...project(square('A',0),square('B',15)),demo:true};
  const legacy=id=>createTakeoffSection(overlap,{name:id,discipline:'Pavimentação'},{ids:[id],reviewed:true}).sections[0];
  overlap.sections=['A','B'].map(legacy);
  const shared=locate(overlap,[17,9]);
  assert.equal(shared.matches.length,2);
  assert.equal(shared.suggested,null);
  const axes={...project(),sections:[line('N',[[10,0],[10,20]]),line('L',[[0,10],[20,10]])]};
  assert.equal(locate(axes,[10,10]).reason,'ambiguous');
  assert.deepEqual(locate(axes,[12,9],1).matches.map(m=>m.area.id),['L','N']);
});

test('precisão excedida, círculo tocando a borda e posição externa não autorizam sugestão',()=>{
  const index=createFieldIndex(select(project(square('A',0,100)),'Quadra','A'));
  for(const [point,radius,reason] of [
    [[50,50],MAX_ACCURACY_M+0.1,'accuracy'],[[0,0],0,'boundary'],[[10,10],5,'boundary'],
    [[-2,50],3,'outside'],[[250,50],3,'outside'],[[NaN,0],0,'invalid'],[[1,1],-1,'invalid'],
    [[1,1],Infinity,'invalid']
  ]){
    const hit=matchField(index,point,radius);
    assert.equal(hit.reason,reason);
    assert.equal(hit.suggested,null);
  }
});

test('sem escala ou sem definições não converte sugestões automáticas em trechos',()=>{
  const section={...line('Antiga',[[1,1],[8,8]]),origin:'automatic',needsQuantityReview:true,target:1,unit:'un'};
  const data={...project(square('A',0)),sections:[section]};
  assert.equal(createFieldIndex(data).areas.length,0);
  assert.equal(locate(data,[4,4]).nearest,null);
  const manual={...data,sections:[{...section,customName:true}]};
  assert.equal(locate(manual,[4,4]).suggested.id,'Antiga');
  assert.equal(locate({...manual,mapReference:null},[4,4]).reason,'unavailable');
});
