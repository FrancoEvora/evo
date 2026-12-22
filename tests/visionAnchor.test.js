import test from 'node:test';
import assert from 'node:assert/strict';
import {landmarks,residual,fixedView} from '../src/visionAnchor.js';
import {manualPose} from '../src/visionPose.js';

const w=180,h=120;
let seed=719;
const image=Uint8Array.from({length:w*h},()=>((seed=seed*16807%2147483647)%200)+10);
const shift=(dx,dy)=>image.map((_,i)=>(image[i-dy*w-dx]??0)+15);
const features=landmarks(image,w,h);
test('a referência fixa corrige o resíduo do giro e tolera mudança de luminosidade',()=>{
  assert.ok(features.length>=12);
  assert.deepEqual(residual(features,shift(3,-2),w,h),[3,-2]);
  const estimate=[1,0,2,0,1,-1,0,0,1];
  assert.deepEqual(residual(features,shift(3,-2),w,h,estimate),[1,-1]);
  assert.deepEqual(residual(features,image,w,h),[0,0]);
});
test('textura ausente, cena diferente, movimento amplo e poucos pontos usam apenas o sensor',()=>{
  const blank=new Uint8Array(w*h);
  assert.equal(landmarks(blank,w,h).length,0);
  assert.equal(residual(features,blank,w,h),null);
  assert.equal(residual(features,shift(30,5),w,h),null);
  assert.equal(residual(features.slice(0,3),image,w,h),null);
  const matrix=[1,2,3,4,5,6,7,8,9];
  assert.equal(fixedView(w,h,65)(matrix,{readyState:4},manualPose(90,-5),100),matrix);
});
