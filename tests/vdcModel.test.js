import test from 'node:test';
import assert from 'node:assert/strict';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {demoModel,modelGeometry,dimensionDraft,validateModel,assignPlan,stage} from '../src/vdcModel.js';
import {readSurfaces,terrainSampler,triangulateControls} from '../src/vdcModelTerrain.js';

function example(){
  const d=enhanceDemo(demoProject());
  d.vdc={model:demoModel(d)};
  return d;
}
const ref={coordinateMode:'meters',minX:0,minY:0,scale:1};
const xml='<LandXML><Units><Metric linearUnit="meter"/></Units><Surfaces><Surface name="Solo"><Definition surfType="TIN"><Pnts><P id="1">0 0 5</P><P id="2">10 0 15</P><P id="3">0 10 25</P></Pnts><Faces><F>1 2 3</F></Faces></Definition></Surface></Surfaces></LandXML>';

test('TIN mantém a ordem norte/leste do LandXML, restringe a área e não extrapola',()=>{
  const {surfaces:[surface]}=readSurfaces(xml,ref,[1,1,8,8]);
  validateModel({surface});
  assert.deepEqual(surface.points[1],[0,10,15]);
  const sample=terrainSampler(surface);
  assert.ok(Math.abs(sample([2,3])-12)<1e-6);
  assert.equal(sample([8,8]),null);
  assert.throws(()=>readSurfaces(xml,ref,[100,200,300,400]),/fora/);
  assert.throws(()=>readSurfaces('<!DOCTYPE x>'+xml,ref),/DTD/);
  assert.throws(()=>readSurfaces(xml.replace('<F>','<F i="1">'),ref));
  assert.throws(()=>readSurfaces(xml.replace('1 2 3','1 1 2'),ref),/degenerado/);
  assert.throws(()=>validateModel({surface,useControls:true}));
});
test('interpolação dos marcos usa origem local e requer três pontos não alinhados',()=>{
  const controls=[[0,0,0],[10,0,10],[0,10,10],[10,10,20]].map(([x,y,z])=>({easting:x+300000,northing:y+7800000,elevation:z}));
  const s=triangulateControls(controls);
  assert.equal(s.faces.length,2);
  assert.equal(terrainSampler(s)([300005,7800005]),10);
  assert.equal(triangulateControls(controls.slice(0,2)),null);
  assert.equal(triangulateControls(controls.map(p=>({...p,easting:1}))),null);
});
test('eixo e parede da rede, ajustes independentes do original e reversão',()=>{
  const d=example(),get=()=>modelGeometry(d).items.find(i=>i.name==='Coletor D01');
  const item=get();
  assert.deepEqual([item.shape,item.start,item.end,item.width],['pipe',100.8,100.5,.72]);
  d.vdc.model=dimensionDraft(d.vdc.model,item.key,{shape:'pipe',width:'1,20',start:'100',end:'99.2'});
  const edited=get();
  assert.deepEqual([edited.start,edited.end,edited.width],[100,99.2,1.2]);
  d.vdc.model=dimensionDraft(d.vdc.model,item.key,null);
  assert.deepEqual(get(),item);
  validateModel(undefined);
  for(const bad of [{width:'0'},{end:123},{start:Infinity},{height:-1},{height:1001}]){
    assert.throws(()=>dimensionDraft(d.vdc.model,item.key,{shape:'pipe',...bad}));
  }
});
test('simulação 4D acompanha o serviço vinculado, preserva contexto e reconhece fases',()=>{
  const d=example(),items=modelGeometry(d).items;
  const item=items.find(i=>i.name==='Coletor D01');
  const row={sectionId:'D01',start:'2026-12-01',end:'2026-12-10'};
  const assigned=assignPlan(items,[row]).get(item.key);
  assert.deepEqual(assigned,[row]);
  assert.equal(stage(assigned,'2026-11-30'),'future');
  assert.equal(stage(assigned,'2026-12-03'),'active');
  assert.equal(stage(assigned,'2026-12-10'),'done');
  assert.equal(stage([],'2026-12-12'),'context');
});
test('levantamentos rejeitados são omitidos e o desenho sem escala não gera geometria',()=>{
  const d=example();
  const record={id:'x',title:'PV',measured:{easting:45,northing:54,elevation:97.5}};
  const surveys=modelGeometry(d,[{...record,status:'approved'},{...record,id:'y',status:'rejected'}]).items.filter(i=>i.shape==='survey');
  assert.equal(surveys.length,1);
  assert.equal(surveys[0].start,97.5);
  assert.equal(modelGeometry({...d,mapReference:null}).items.length,0);
  assert.deepEqual(demoModel({...d,demo:false}),{});
});
