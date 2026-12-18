import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,validateData} from '../src/model.js';
import {prepareCadImport,applyCadImport} from '../src/cadImport.js';
import {drawingSources,drawingGeometry} from '../src/drawingSources.js';
import {createWorkArea} from '../src/workAreas.js';
import {mapView,sectionShapes} from '../src/sectionMap.js';
import {createFieldIndex} from '../src/fieldMatch.js';
import {visionLayers} from '../src/visionLayers.js';
import {reviewSelection} from '../src/takeoff.js';
const origin=(discipline,id)=>({discipline,name:id+'.dwg',fileId:id,revision:1,sha256:id});
function prepare(d,s,y=0){
 const parsed={format:'dwg',features:[{id:'01',kind:'drawing',semantic:'rede',layer:'REDE',name:s.name,points:[[0,y],[60,y+15]]}]};
 return prepareCadImport(d,parsed,{source:s,confirmedReference:true,classification:{'01':{role:'reference'}}});
}
function setup(){
 let data=emptyProject('Duas redes');
 for(const s of [origin('drenagem','D'),origin('agua','A')]){
  const prepared=prepare(data,s);
  assert.equal(prepared.details.length,1);
  data=applyCadImport(data,prepared,s);
 }
 return data;
}
test('A importação preserva desenhos sobrepostos de disciplinas distintas e bloqueia cópias da mesma disciplina',()=>{
 const data=setup();
 assert.equal(prepare(data,origin('agua','A2')).skipped,1);
 assert.equal(prepare(data,origin('outros','B')).skipped,1);
 assert.deepEqual(drawingSources(data).map(s=>s.fileId),['D','A']);
 assert.equal(data.sections.length,0);
 assert.equal(drawingGeometry(data,'D').cadDetails.length,1);
});
test('O filtro por desenho mantém código e medidas do trecho na planta, no GPS e no Vision',()=>{
 let data=setup();
 for(const row of data.cadDetails){
  data=createWorkArea(data,{name:row.name,withService:true,discipline:row.source.fileId==='A'?'Água':'Drenagem'},{ids:[row.id],reviewed:true});
 }
 data=validateData(JSON.parse(JSON.stringify(data)));
 const plan=mapView(data,'Todas',null,'A');
 assert.deepEqual(plan.sections.map(s=>s.displayCode),['T02']);
 assert.equal(sectionShapes(plan).size,1);
 assert.deepEqual(createFieldIndex(data,'A').areas.map(a=>a.area.name),['A.dwg']);
 for(const mode of ['project','planning','inspection','underground']){
  const layers=visionLayers(data,mode,{fileId:'A'});
  assert.equal(layers.length,1);
  assert.equal(layers[0].fileId,'A');
 }
 assert.equal(data.sections.length,2);
});
test('A meta medida em desenho complementar aparece sobre a linha do serviço ao focar aquele arquivo',()=>{
 let data=setup();
 const first=data.cadDetails[0];
 data=createWorkArea(data,{name:'Setor',withService:true,discipline:'Água'},{ids:[first.id],reviewed:true});
 const second=data.cadDetails[1];
 second.points=second.points.map(([x,y])=>[x,y-3]);
 const t=reviewSelection(data,{ids:[second.id],reviewed:true,sectionId:data.sections[0].id});
 data.sections[0]={...data.sections[0],takeoff:t,unit:t.unit,target:t.target};
 const view=mapView(data,'Todas',null,'A');
 assert.deepEqual(sectionShapes(view).get(data.sections[0].id)[0].points,second.points);
 const expected=visionLayers(data,'project',{fileId:'A'})[0].points;
 assert.deepEqual(visionLayers(data,'planning',{fileId:'A'})[0].points,expected);
 assert.notDeepEqual(visionLayers(data,'planning')[0].points,expected);
});
