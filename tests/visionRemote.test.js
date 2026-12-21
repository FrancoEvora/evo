import assert from 'node:assert/strict';
import test from 'node:test';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {seedSchedule} from '../src/schedule.js';
import {preparePaths} from '../src/visionFrame.js';
import {practiceView} from '../src/visionPractice.js';
import {routeLine,locateRoute,routeRibbon} from '../src/visionNavigation.js';
import {remoteSelection,remoteStation,remoteProject,remoteDestination,remoteContext} from '../src/visionRemote.js';

function project(){
  const source=enhanceDemo(seedSchedule(demoProject(),'2026-12-18'),'2026-12-18');
  return {...source,demo:false,name:'Projeto de campo'};
}
const line=(points,closed=false)=>routeLine(preparePaths([{id:'a',points,closed}])[0]);
const frame={width:960,height:540,fov:65};

test('Simula o serviço do empreendimento escolhido sem gravar, recriar ou perder o vínculo com a origem',()=>{
  const data=project(),before=structuredClone(data);
  const {paths,context}=remoteProject(data,'exemplo-agua');
  assert.ok(paths.length);
  assert.ok(paths.every(p=>p.fileId==='exemplo-agua'));
  const item=remoteSelection(paths,{sectionId:'A01'});
  const dest=remoteDestination(item);
  assert.equal(dest.sectionId,'A01');assert.equal(dest.fileId,'exemplo-agua');assert.equal(dest.navTarget,item.id);
  assert.equal(remoteSelection(paths,dest),item);
  assert.equal(remoteSelection(paths,{sectionId:'D01'}),undefined);
  assert.equal(remoteSelection(paths,{sectionId:'A01',navTarget:'inexistente'}),undefined);
  assert.equal(remoteProject(data,'arquivo removido').paths.length,0);
  const path=routeLine(item);
  const station=remoteStation(path,5);
  assert.equal(station.station.source,undefined);
  assert.equal(station.station.timestamp,undefined);
  const scene=practiceView(station,{...frame,context:remoteContext(context,paths,item)});
  assert.ok(routeRibbon(path,scene).some(s=>s.arrow));
  assert.deepEqual(data,before);
});
test('Vista livre projeta a geometria métrica real no rumo escolhido, inclusive em UTM',()=>{
  const E=232500,N=7930250;
  const path=line([[E,N],[E+150,N]]);
  const route=remoteStation(path,12,{station:{easting:E,northing:N},target:[E+40,N]});
  assert.equal(route.free,true);assert.equal(route.bearing,90);
  const scene=practiceView(route,frame);
  assert.ok(scene.objects[0].lines[0].every(([x])=>Math.abs(x-frame.width/2)<.001));
  assert.equal(remoteStation(path,0,{station:{easting:E,northing:N},target:[E+190,N]}),null);
  assert.equal(remoteStation(path,0,{station:{easting:E,northing:N},target:[E,N]}),null);
  assert.equal(remoteStation(null),null);
});
test('A simulação percorre a peça selecionada sem ligar partes, mesmo em curva e no sentido inverso',()=>{
  const data=[{serviceId:'s',id:'a',points:[[5,1],[5,13],[23,13]]},
    {serviceId:'s',id:'b',points:[[55,99],[66,97]]}];
  const part=remoteSelection(data,{sectionId:'s',navTarget:'b'});
  assert.equal(part.id,'b');
  assert.equal(remoteSelection(data,{sectionId:'s'}).id,'a');
  const path=routeLine(data[0]);
  const station=remoteStation(path,14),back=remoteStation(routeLine(data[0],true),path.length-14);
  assert.deepEqual(station.station,{easting:7,northing:13});
  assert.deepEqual(back.station,station.station);
  assert.equal(station.bearing,90);
  assert.equal(remoteStation(path,400).walk,30);
});
test('Fim do contorno permanece no final mesmo quando a posição coincide com a partida',()=>{
  const path=line([[0,0],[100,0],[100,100],[0,100]],true);
  const route=remoteStation(path,path.length);
  assert.equal(locateRoute(path,route.station,route.walk).remaining,0);
  assert.equal(locateRoute(path,{...route.station,source:'gps'},route.walk).progress,0);
});
test('Um ponto de referência não inventa uma rota percorrível',()=>{
  const path=line([[500,200]]);
  const route=remoteStation(path,0);
  assert.equal(path.length,0);
  const projection=practiceView(route,frame);
  assert.equal(projection.objects.length,1);
  assert.deepEqual(routeRibbon(path,projection),[]);
});
