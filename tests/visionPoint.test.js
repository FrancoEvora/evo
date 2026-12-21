import test from 'node:test';
import assert from 'node:assert/strict';
import {drainRecords} from '../src/drainage.js';
import {drainPoints} from '../src/drainPoints.js';
import {pointRequest,pointPath,pointHUD,pointHint} from '../src/visionPoint.js';
import {firstGuideObject} from '../src/visionAuto.js';
import {routeLine,locateRoute} from '../src/visionNavigation.js';
import {manualPose,gpsMatrix} from '../src/visionPose.js';
import {projectFrame,inspectPoint,paintFrame} from '../src/visionFrame.js';
import {remoteDestination,remoteSelection,remoteStation} from '../src/visionRemote.js';
import {practiceView} from '../src/visionPractice.js';

const data={
  mapReference:{coordinateMode:'meters',crs:'SA-SIR-23S',minX:225000,minY:7932000,scale:1},
  cadDetails:[{id:'object-1',points:[[60,740]],source:{fileId:'file',objectId:'A',sha256:'abc',revision:1},
    drainage:{kind:'GRELHA',label:'BL-010',graphicCenter:{
      insertion:[225000,7932000],center:[224999.5,7932000],handle:'A',sha256:'abc'
    }}}]
};
const [insert,center]=drainPoints(data,drainRecords(data.cadDetails.map(item=>({item})))[0]);
const initial=pointRequest({pointTarget:center});
const marker=pointPath(data,initial,'file');
const route=routeLine(marker);

test('Centro gráfico selecionado permanece no mesmo local em Campo e Simular, sem criar um percurso',()=>{
  const ordinary={id:'cad:object-1',points:[insert.xy]};
  assert.deepEqual(marker.points,[[224999.5,7932000]]);
  assert.equal(route.length,0);
  assert.equal(firstGuideObject([ordinary,marker],initial,{easting:225000,northing:7932000}),marker);
  assert.equal(remoteSelection([ordinary,marker],initial),marker);
  assert.deepEqual(remoteDestination(marker,'file'),initial);
  const sample=remoteStation(route);
  assert.deepEqual(sample.point,center.xy);
  const frame=practiceView(sample,{width:800,height:600,fov:65});
  assert.equal(frame.objects[0].item.id,marker.id);
  assert.equal(frame.objects[0].lines.length,0);
  assert.equal(inspectPoint(frame,frame.objects[0].point).item.pointTarget,center);
  assert.notEqual(pointRequest({},insert).navTarget,initial.navTarget);
});
test('Uma troca de arquivo, posição, revisão ou seleção não redireciona para o primeiro elemento',()=>{
  assert.equal(pointPath(data,initial,'other'),null);
  assert.equal(pointPath(data,initial,'file','cad:object-1'),null);
  assert.equal(pointPath(data,initial,'file',''),null);
  assert.equal(pointPath({...data,cadDetails:[]},initial,'file'),null);
  const moved=structuredClone(data);moved.cadDetails[0].points[0][0]+=1;
  assert.equal(pointPath(moved,initial,'file'),null);
  const retired={...data,cadSources:[{fileId:'file',revision:2}]};
  assert.equal(pointPath(retired,initial,'file'),null);
  assert.equal(firstGuideObject([{id:'other'}],initial),undefined);
  assert.equal(remoteSelection([{id:'other'}],initial),undefined);
});
test('Distância e azimute continuam disponíveis sem bússola. Dentro da margem GPS não há seta',()=>{
  const now=Date.now(),fix={source:'gps',easting:224999.5,northing:7931992,accuracy:4,timestamp:now};
  const position=locateRoute(route,fix);
  assert.equal(position.distance,8);
  const noCompass=pointHUD(route,position,fix,null,{now});
  assert.equal(noCompass.bearing,0);assert.equal(noCompass.turn,undefined);
  const facingEast=manualPose(90,-10);
  assert.equal(pointHUD(route,position,fix,facingEast,{now}).turn,-90);
  assert.equal(pointHUD(route,position,fix,facingEast,{now:now+11000}),null);
  const uncertain=pointHUD(route,position,{...fix,accuracy:9},facingEast,{now});
  assert.ok(uncertain.margin);
  assert.equal(uncertain.bearing,null);assert.equal(uncertain.turn,undefined);
});
test('Ponto projetado recebe destaque próprio, mesmo com nomes ocultos. Fora de quadro orienta o giro e a inclinação',()=>{
  const fix={easting:224999.5,northing:7931992},width=800,height=600;
  const matrix=pose=>gpsMatrix({width,height,fov:65,eyeHeight:1.6,...fix,pose});
  const frame=projectFrame([marker],matrix(manualPose(0,-10)),width,height,{fix,radius:75});
  const tags=[];
  const ctx=new Proxy({measureText:()=>({width:120}),fillText:txt=>tags.push(txt)},{get:(o,k)=>o[k]??(()=>{})});
  paintFrame(ctx,frame,{labels:false});
  assert.deepEqual(tags,['BL-010 · Centro gráfico']);
  assert.equal(projectFrame([marker],matrix(manualPose(180,-10)),width,height,{fix,radius:75}).objects.length,0);
  const hint=(az,pitch,distance=8)=>pointHint({distance,heading:0},manualPose(az,pitch),{radius:75,eyeHeight:1.6},0);
  assert.match(hint(180,-10),/Gire/);
  assert.match(hint(0,45),/baixo/);
  assert.match(hint(0,-70),/Levante/);
  assert.match(hint(0,-10,100),/alcance/);
});
