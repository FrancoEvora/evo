import assert from 'node:assert/strict';
import test from 'node:test';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {seedSchedule} from '../src/schedule.js';
import {visionLayers} from '../src/visionLayers.js';
import {practiceRoutes,practiceView} from '../src/visionPractice.js';
import {manualPose} from '../src/visionPose.js';
import {projectFrame,preparePaths} from '../src/visionFrame.js';
import {routeLine,atDistance,locateRoute,routeTurn,navigationQuality,routeRibbon,walkRoute} from '../src/visionNavigation.js';

const demo=()=>enhanceDemo(seedSchedule(demoProject(),'2026-12-18'),'2026-12-18');
const item={id:'trecho',points:[[0,0],[0,20],[0,20],[30,20]]};

test('O próximo ponto fica no traçado e não corta uma curva. A inversão mantém a geometria de origem.',()=>{
  const route=routeLine(item),back=routeLine(item,true);
  assert.equal(route.length,50);
  assert.equal(route.segments.length,2);
  assert.deepEqual(atDistance(route,25),{point:[5,20],heading:90});
  const fix={easting:0,northing:15};
  const p=locateRoute(route,fix);
  assert.deepEqual(p.target,[0,20]);
  assert.deepEqual(p.bend,{turn:90,distance:5});
  assert.equal(p.remaining,35);
  assert.equal(routeTurn(p,358),2);
  assert.equal(routeTurn(p,2),-2);
  const opposite=locateRoute(back,fix);
  assert.equal(opposite.remaining,15);
  assert.deepEqual(opposite.target,[0,7]);
  assert.equal(opposite.bearing,180);
  assert.deepEqual(item.points,[[0,0],[0,20],[0,20],[30,20]]);
});

test('Fora do trecho, a seta aponta para o ponto mais próximo. Um alvo isolado não vira uma via.',()=>{
  const p=locateRoute(routeLine(item),{easting:-17,northing:6});
  assert.ok(p.off);
  assert.equal(p.distance,17);
  assert.deepEqual(p.target,[0,6]);
  const point=routeLine({points:[[2,3]]});
  assert.equal(locateRoute(point,{easting:2,northing:6}).distance,3);
  assert.equal(point.length,0);
  assert.equal(routeLine({points:[[Infinity,12]]}),null);
  assert.equal(locateRoute(point,null),null);
  const ring=routeLine({closed:true,points:[[0,0],[3,0],[3,4]]});
  assert.equal(ring.length,12);
  const [x,y]=atDistance(ring,11).point;
  assert.ok(Math.hypot(x-.6,y-.8)<1e-8);
});

test('Só projeta com GPS recente e rumo adequado, inclusive quando o azimute é fixo',()=>{
  const now=Date.now(),fix={source:'gps',accuracy:5,timestamp:now};
  const pose={...manualPose(0,-10),absolute:true};
  assert.equal(navigationQuality(fix,pose,{now}),'');
  assert.equal(navigationQuality(fix,pose,{now:now+10001,manual:true}),'Posição antiga');
  assert.equal(navigationQuality({...fix,accuracy:18},pose,{now}),'GPS impreciso');
  assert.equal(navigationQuality(fix,{...pose,absolute:false},{now}),'Sem rumo confiável');
  assert.equal(navigationQuality(fix,{...pose,headingAccuracy:50},{now}),'Sem rumo confiável');
  assert.equal(navigationQuality(fix,null,{now,manual:true}),'');
  assert.equal(navigationQuality(null,pose,{now}),'Sem posição');
});

test('Filtra origem do serviço e deixa os quantitativos intactos ao percorrer o guia',()=>{
  const data=demo(),snapshot=structuredClone(data);
  const water=visionLayers(data,'guide',{fileId:'exemplo-agua'});
  assert.ok(water.some(x=>x.serviceId==='A01'));
  assert.ok(water.every(x=>x.fileId==='exemplo-agua'));
  assert.ok(!water.some(x=>x.serviceId==='D01'));
  for(const sample of practiceRoutes(data)){
    for(const reverse of [true,false]){
      const route=routeLine(sample.item,reverse);
      const station=walkRoute(sample,route,10);
      assert.equal(station.station.source,undefined);
      const frame=practiceView(station,{width:1000,height:620,fov:65});
      const ribbon=routeRibbon(route,frame);
      assert.ok(ribbon.some(s=>s.arrow));
      assert.ok(ribbon.some(s=>!s.arrow));
      assert.ok(ribbon.every(s=>s.poly.every(([x,y])=>x>=-1e-5&&x<=1000.00001&&y>=-1e-5&&y<=620.00001)));
      assert.ok(Math.abs(locateRoute(route,station.station).progress-10)<1e-6);
    }
  }
  assert.deepEqual(data,snapshot);
});

test('Recorta a faixa e as setas na área calibrada, inclusive nas laterais',()=>{
  const path={id:'teste',points:[[12,0],[12,90]]};
  const frame=projectFrame(preparePaths([path]),[1,0,0,0,1,0,0,0,1],100,100,
    {hull:[[12,3],[16,3],[16,73],[12,73]]});
  const ribbon=routeRibbon(routeLine(path),frame);
  assert.ok(ribbon.some(s=>!s.arrow));
  assert.ok(ribbon.every(s=>s.poly.every(([x,y])=>x>=12&&x<=16&&y>=3&&y<=73)));
});
