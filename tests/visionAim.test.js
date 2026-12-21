import test from 'node:test';
import assert from 'node:assert/strict';
import {alignSight,alignedPose,stationExtent} from '../src/visionAim.js';
import {manualPose,headingOf,gpsMatrix} from '../src/visionPose.js';
import {sightLine} from '../src/visionGuide.js';
import {planView,preparePaths,projectFrame} from '../src/visionFrame.js';

const here=[234500,7926100],dest=[234530,7926140];
const sight=sightLine(here,dest,1.6);
const relative=(heading,pitch=-8,roll=0)=>({...manualPose(heading,pitch,roll),absolute:false,source:'web',time:10});
const point=preparePaths([{id:'bl',points:[dest]}]);
const matrix=pose=>gpsMatrix({width:1280,height:720,fov:65,eyeHeight:1.6,easting:here[0],northing:here[1],pose});
const projected=pose=>projectFrame(point,matrix(pose),1280,720).objects[0]?.point;
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b);

test('A mira usa a referência em planta mesmo sem norte, respeita a rolagem e acompanha o giro',()=>{
 const pose=relative(102,-8,12),station=alignSight(sight,pose,90,3,110);
 const current=alignedPose(station,pose,90,3);
 const [x,y]=projected(current);
 close(x,640);close(y,360);close(headingOf(current),sight.heading);
 assert.equal(projected(alignedPose(station,relative(282,-8,12),90,3)),undefined);
 assert.ok(projected(alignedPose(station,relative(112,-8,12),90,3))[0]<640);
 assert.equal(station.source,undefined);
});
test('Troca de sensor, sessão ou orientação de tela não reutiliza o ajuste anterior',()=>{
 const pose=relative(60),station=alignSight(sight,pose,90,5,20);
 for(const other of [null,{...pose,absolute:true},{...pose,source:'native'}])assert.equal(alignedPose(station,other,90,5),null);
 assert.equal(alignedPose(station,pose,270,5),null);
 assert.equal(alignedPose(station,pose,90,6),null);
});
test('Sem sensor recente, somente a vista fixa centraliza o ponto indicado',()=>{
 for(const pose of [null,relative(15)]){
  const s=alignSight(sight,pose,90,5,2010);
  assert.equal(s.anchor,undefined);
  const [x,y]=projected(alignedPose(s,null,90,5));close(x,640);close(y,360);
 }
});
test('A planta de um alvo isolado inclui a vizinhança e um GPS fresco sem deslocar a coordenada',()=>{
 const fix={source:'gps',timestamp:Date.now(),easting:here[0],northing:here[1]};
 const a=planView(stationExtent(point,fix),700,350);
 const [x,y]=here;
 assert.ok(x*a[0]+a[2]>0&&y*a[4]+a[5]<350);
 const box=stationExtent(point,null);
 assert.deepEqual(box,stationExtent(point,{...fix,timestamp:fix.timestamp-60000}));
 assert.deepEqual(box,stationExtent(point,{...fix,easting:0}));
 assert.deepEqual(box,stationExtent(point,{...fix,source:'simulated'}));
 const [l,b,r,t]=box[0].bounds;
 assert.ok(r-l>=55&&t-b>=55);
 close((l+r)/2,dest[0]);close((b+t)/2,dest[1]);
});
