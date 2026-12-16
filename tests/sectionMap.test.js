import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {createTakeoffSection} from '../src/takeoffSection.js';
import {renameSection} from '../src/sectionAction.js';
import {createWorkArea,addAreaService} from '../src/workAreas.js';
import {mapView,frameShapes,zoomAt,anchorOf,placeCodes,nearestSections,sectionShapes,mapLabels,formatTarget} from '../src/sectionMap.js';

const shape=(id,x)=>({
  id,name:'Rua '+id,layer:'POLIGONO-RUAS',closed:true,semantic:'pavimentacao',
  source:{name:'projeto.dwg',fileId:'base',objectId:id,revision:1,sha256:'hash',sourceType:'drawing'},
  points:[[x,0],[x+10,0],[x+10,3],[x,3],[x,0]]
});
const project=()=>({...emptyProject('Acesso'),cadDetails:[shape('A',0),shape('B',100)],
 mapReference:{coordinateMode:'meters',scale:1,ratio:1,minX:0,minY:0,metersPerUnit:1}});
const line=(id,points)=>({id,shapes:[{points}]});

test('dois polígonos para uma meta continuam separados e sem eixo fictício após renomear',()=>{
  const created=createTakeoffSection(project(),{name:'Acesso',discipline:'Pavimentação'},{ids:['A','B'],reviewed:true});
  const id=created.sections[0].id;
  const d=JSON.parse(JSON.stringify(renameSection(created,{sectionId:id,name:'Sub-base 02'})));
  const shapes=sectionShapes(d).get(id);
  assert.deepEqual(shapes,d.cadDetails.map(({points})=>({points,area:true})));
  assert.deepEqual(nearestSections([{id,shapes}],[50,0],1,6),[]);
  assert.equal(formatTarget(d.sections[0]),'60 m²');
  assert.equal(mapLabels(d).get(id).name,'Sub-base 02');
  assert.deepEqual(d.sections[0].points,[]);
  d.cadDetails[0].source.revision=2;
  assert.equal(sectionShapes(d).has(id),false);
});

test('uma via sugerida nunca substitui o nome digitado, mesmo com código numérico',()=>{
 const data=project();
 data.sections=[{id:'a',street:'F1-HZ-EIXO · 13EF',name:'004',customName:true,points:[[1,1],[9,1]],lengthMeters:8}];
 const label=mapLabels(data).get('a');
 assert.equal(label.name,'004');
 assert.equal(label.suggestion.name,'Rua A');
 assert.equal(data.sections[0].street,'F1-HZ-EIXO · 13EF');
});

test('rótulo no meio do comprimento da linha e no maior contorno do conjunto',()=>{
 const a=anchorOf([{points:[[15,0],[19,0]]},{points:[[0,0],[4,0],[20,0],[20,6]]}]);
 assert.equal(a.x,13);assert.equal(a.y,0);
 assert.equal(a.length,26);
 assert.equal(anchorOf([]),undefined);
});
test('o zoom preserva a posição tocada e o enquadramento considera a tela útil',()=>{
 for(const box of [{width:320,height:480},{width:1400,height:480},{width:800,height:900}]){
  const points=[[-100,20],[800,260]];
  const {zoom,pan}=frameShapes([{points}],box,true);
  const scale=Math.min(box.width/1200,box.height/800);
  for(const [x,y] of points){
   assert.ok(Math.abs((x*zoom+pan.x-600)*scale)<box.width/2-30);
   assert.ok(Math.abs((y*zoom+pan.y-400)*scale)<box.height/2-30);
  }
  const p=zoomAt(zoom,pan,zoom*6,83,644);
  assert.ok(Math.abs((83-pan.x)/zoom-(83-p.x)/(zoom*6))<1e-7);
  assert.ok(Math.abs((644-pan.y)/zoom-(644-p.y)/(zoom*6))<1e-7);
 }
});
test('um toque junto a cruzamentos apresenta alternativas sem capturar ruas paralelas distantes',()=>{
 const items=[line('1',[[0,0],[10,0]]),line('2',[[0,4],[10,4]]),line('3',[[10,0],[10,4]])];
 assert.deepEqual(nearestSections(items,[10,0],1,6),['1','3']);
 assert.deepEqual(nearestSections(items,[2,3.7],4,13),['2']);
 assert.deepEqual(nearestSections(items,[1,20],4,13),[]);
});
test('rótulos mantêm altura em pixels, priorizam o selecionado e evitam colisões',()=>{
 const items=Array.from({length:9},(_,i)=>({anchor:{x:600,y:400,length:100},id:i,code:'T0'+i,caption:'100 m'}));
 for(const zoom of [1,2,20]){
  const labels=placeCodes(items,8,{width:1200,height:800},zoom,{x:600-600*zoom,y:400-400*zoom});
  assert.equal(labels[0].id,8);
  assert.equal(labels[0].h,23);
  for(let i=0;i<labels.length;i++)for(const b of labels.slice(i+1)){
   const a=labels[i];
   assert.ok(Math.abs(a.x-b.x)>(a.w+b.w)/2||Math.abs(a.y-b.y)>(a.h+b.h)/2);
  }
 }
});

test('A planta localiza uma definição vazia sem criar ou gravar uma meta',()=>{
  const data=createWorkArea(project(),{name:'Travessia'},{ids:['A','B'],reviewed:true});
  const original=structuredClone(data);
  const view=mapView(data);
  const [item]=view.sections;
  assert.equal(item.id,data.workAreas[0].id);
  assert.equal(item.definitionOnly,true);
  assert.equal(item.target,undefined);
  assert.equal(mapLabels(view).get(item.id).code,'T01');
  assert.deepEqual(sectionShapes(view).get(item.id),data.cadDetails.map(({points})=>({points,area:true})));
  assert.equal(mapView(data,'Drenagem').sections.length,0);
  assert.deepEqual(data,original);
});

test('Duas metas em unidades distintas usam o mesmo código e um único contorno, inclusive após filtrar',()=>{
  const empty=createWorkArea(project(),{name:'Oeste'},{ids:['B'],reviewed:true});
  const base=createWorkArea(empty,{name:'Leste',discipline:'Pavimentação',withService:true},{ids:['A'],reviewed:true});
  const data=addAreaService(base,base.workAreas[1].id,{discipline:'Drenagem',service:'Tubulação',quantity:18,unit:'m',confirmed:true});
  const [first,second]=data.sections;
  const map=mapView(data,'Todas',second.id);
  const labels=mapLabels(data);
  assert.equal(labels.get(first.id).code,'T02');
  assert.equal(labels.get(second.id).code,'T02');
  assert.equal(map.sections.length,2);
  assert.equal(map.sections[1].id,second.id);
  const drainage=mapView(data,'Drenagem');
  assert.equal(drainage.sections.length,1);
  assert.equal(mapLabels(drainage).get(second.id).code,'T02');
  assert.match(mapLabels(drainage).get(second.id).subtitle,/Tubulação.*18 m/);
  assert.deepEqual(sectionShapes(drainage).get(second.id),sectionShapes(mapView(data)).get(first.id));
  assert.deepEqual(sectionShapes(drainage).get(second.id),[{points:data.cadDetails[0].points,area:true}]);
});
