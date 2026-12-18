import test from 'node:test';
import assert from 'node:assert/strict';
import {guideText,nearestPath,sightLine,sensorRank,hasNorth} from '../src/visionGuide.js';
import {gpsMatrix,manualPose} from '../src/visionPose.js';
import {preparePaths,projectFrame} from '../src/visionFrame.js';

test('Uma orientação com norte válido prevalece sobre o sensor de jogo do Android',()=>{
 const web={absolute:true,source:'web',accuracy:0};
 for(const native of [{source:'native',absolute:true,accuracy:0},{source:'native',absolute:false,accuracy:3}]){
   assert.ok(sensorRank(web)>sensorRank(native));
   assert.equal(hasNorth(native),false);
 }
 assert.ok(sensorRank({source:'native',absolute:true,accuracy:2})>sensorRank(web));
});
test('Dois toques na planta sem GPS colocam a referência no centro da câmera em qualquer quadrante',()=>{
 const station=[233328,7923683],eyeHeight=1.6;
 for(const [x,y] of [[12,11],[-6,8],[-5,-14],[0,-20],[16,0]]){
  const target=[station[0]+x,station[1]+y];
  const s=sightLine(station,target,eyeHeight);
  const matrix=gpsMatrix({...s,width:1200,height:800,fov:65,eyeHeight,pose:manualPose(s.heading,s.pitch)});
  const {objects}=projectFrame(preparePaths([{points:[target]}]),matrix,1200,800,{fix:s,radius:75});
  assert.ok(Math.hypot(objects[0].point[0]-600,objects[0].point[1]-400)<1e-5);
 }
 assert.equal(sightLine(station,station,eyeHeight),null);
});
test('Assistente usa a projeção no traçado e orienta quando o projeto está fora de alcance ou atrás',()=>{
 const fix={easting:0,northing:0};
 const paths=preparePaths([{points:[[15,-50],[15,50]]},{points:[[0,-19]]}]);
 const nearest=nearestPath(paths,fix);
 assert.equal(nearest.distance,15);
 assert.equal(nearest.heading,90);
 assert.match(guideText(nearest,manualPose(0,0),0,10),/15 m.*10 m/);
 assert.match(guideText(nearest,manualPose(0,0),0,30),/direita/);
 assert.match(guideText(nearest,manualPose(190,0),0,30),/esquerda/);
 assert.match(guideText(nearest,manualPose(90,35),0,30),/baixo/);
 assert.equal(nearestPath([],fix),null);
});
