import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMatrix} from '../src/visionCalibration.js';
import {routeLine} from '../src/visionNavigation.js';
import {fitKerb} from '../src/visionKerb.js';
import {gpsMatrix,manualPose} from '../src/visionPose.js';
import {alignedPose} from '../src/visionAim.js';

const x=450000,y=7800000;
const route=routeLine({points:[[x,y-80],[x,y+80]]});
function capture(sign,side,roll){
  const width=1280,height=720,fov=66,eyeHeight=1.65;
  const pose=manualPose(sign>0?2:182,-10,roll);
  const camera={width,height,fov,pose,eyeHeight,easting:x+sign*1.25,northing:y};
  const matrix=gpsMatrix(camera);
  const anchor=manualPose(sign>0?59:239,-10,roll);
  const points=[10,23].map(d=>applyMatrix(matrix,[x+sign*side*3.5,y+sign*d]));
  return {camera,points,frame:{width,height,fov,anchor,angle:0,session:10,sign,route,
    fix:{easting:x-1,northing:y,accuracy:3}}};
}
test('os dois lados da via corrigem o rumo e o deslocamento lateral sem trocar a progressiva',()=>{
  for(const sign of [1,-1])for(const side of [-1,1])for(const roll of [0,-12,9]){
    const {frame,points,camera}=capture(sign,side,roll);
    const station=fitKerb(frame,points,side,7,1.65);
    assert.ok(Math.abs(station.easting-camera.easting)<.00001);
    assert.equal(station.northing,camera.northing);
    assert.ok(!station.source&&!station.latitude);
    const pose=alignedPose(station,frame.anchor,0,10);
    for(const key of ['forward','right','up'])
      assert.ok(pose[key].every((value,index)=>Math.abs(value-camera.pose[key][index])<1e-6));
    assert.equal(alignedPose(station,frame.anchor,90,10),null);
    assert.equal(alignedPose(station,frame.anchor,0,11),null);
  }
});
test('rejeita o céu, sentido trocado, pontos repetidos e medidas inválidas',()=>{
  const {frame,points}=capture(1,1,0);
  const fit=(pair,width=7,eye=1.6)=>fitKerb(frame,pair,1,width,eye);
  assert.throws(()=>fit([[50,10],points[1]]));
  assert.throws(()=>fit([...points].reverse()));
  assert.throws(()=>fit([points[0],points[0]]));
  assert.throws(()=>fit([points[0],[-10,10]]));
  assert.throws(()=>fit(points,NaN));
  assert.throws(()=>fit(points,31));
  assert.throws(()=>fit(points,7,0));
  assert.throws(()=>fitKerb({...frame,fix:{easting:x+30,northing:y}},points,1,7,1.6));
});
