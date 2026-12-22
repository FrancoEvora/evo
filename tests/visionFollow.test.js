import test from 'node:test';
import assert from 'node:assert/strict';
import {canFollow,startFollowing,followedStation,freezeStation} from '../src/visionFollow.js';
import {advanceWalk} from '../src/visionWalk.js';
import {alignSight,alignedPose} from '../src/visionAim.js';
import {manualPose} from '../src/visionPose.js';
import {routeLine} from '../src/visionNavigation.js';
import {virtualObserver} from '../src/streetTrial.js';

const east=500000,north=9000000,route=routeLine({points:[[east,north],[east+120,north]]});
const sight={easting:east+2,northing:north-4.5,heading:91,pitch:-9,eyeHeight:1.6};
const sensor={...manualPose(80,-10),source:'native',time:500};
const station=Object.freeze(alignSight(sight,sensor,90,7,510));
function firstWalk(){
  const fix={source:'gps',easting:east,northing:north-3,timestamp:Date.now()-7500,accuracy:3};
  return advanceWalk(null,fix,route);
}
function next(walk,x,y){
  const fix={...walk.raw,easting:east+x,northing:north+y,timestamp:walk.raw.timestamp+1000};
  return advanceWalk(walk,fix,route);
}

test('só permite acompanhar com orientação alinhada e GPS próximo, sem inventar posição na simulação',()=>{
  const walk=firstWalk();
  assert.equal(canFollow(station,walk),true);
  assert.equal(canFollow(sight,walk),false);
  assert.equal(canFollow({...station,easting:east+40},walk),false);
  assert.equal(canFollow(null,walk),false);
  for(const raw of [null,virtualObserver(route),{...walk.raw,source:'map',accuracy:null}]){
    const simulated=advanceWalk(walk,raw,route);
    assert.equal(simulated,null);
    assert.equal(canFollow(station,simulated),false);
    assert.equal(startFollowing(station,simulated),station);
  }
});

test('desloca a projeção pela diferença GPS e mantém o ajuste de posição e a orientação original',()=>{
  let walk=firstWalk();
  const lock=Object.freeze(startFollowing(station,walk));
  assert.deepEqual(lock.origin,{x:east,y:north-3,startedAt:walk.startedAt});
  for(let i=1;i<=6;i++)walk=next(walk,i,-3+.5*i);
  const seen=followedStation(lock,walk);
  assert.ok(seen.easting>station.easting&&seen.northing>station.northing);
  assert.equal(seen.easting-walk.fix.easting,2);
  assert.equal(seen.northing-walk.fix.northing,-1.5);
  assert.equal(seen.sample,walk.fix);
  assert.equal(seen.anchor,station.anchor);
  assert.equal(seen.basis,station.basis);
  assert.deepEqual(alignedPose(seen,sensor,90,7),alignedPose(station,sensor,90,7));
  assert.equal(alignedPose(seen,sensor,90,8),null);
  assert.deepEqual(followedStation(lock,walk),seen);
});

test('interrompe o acompanhamento ao perder a posição ou iniciar outro percurso',()=>{
  const walk=firstWalk(),lock=startFollowing(station,walk);
  assert.equal(followedStation(lock,null),null);
  const reacquired=advanceWalk(null,{...walk.raw,timestamp:Date.now()},route);
  assert.notEqual(walk.startedAt,reacquired.startedAt);
  assert.equal(followedStation(lock,reacquired),null);
  assert.equal(followedStation(station,null),station);
  assert.equal(followedStation(null,walk),null);
  assert.equal(freezeStation(null),null);
});

test('fixa no ponto atual e retoma a partir dele sem somar de novo o deslocamento anterior',()=>{
  let walk=firstWalk();
  const lock=startFollowing(station,walk);
  for(let i=1;i<=4;i++)walk=next(walk,i*1.5,-3);
  const current=followedStation(lock,walk);
  const fixed=freezeStation(Object.freeze(current));
  assert.equal(fixed.easting,current.easting);
  assert.equal(fixed.anchor,station.anchor);
  assert.ok(!('sample' in fixed)&&!('origin' in fixed));
  walk=next(walk,7.5,-3);
  assert.equal(followedStation(fixed,walk),fixed);
  const resumed=startFollowing(fixed,walk);
  assert.equal(followedStation(resumed,walk).easting,fixed.easting);
  const later=next(walk,9,-3);
  assert.equal(followedStation(resumed,later).easting,fixed.easting+(later.fix.easting-walk.fix.easting));
});

test('recusa leituras virtuais, incompletas, antigas e de baixa qualidade mesmo com a mesma origem',()=>{
  const walk=firstWalk(),lock=startFollowing(station,walk);
  const invalid=[null,virtualObserver(route),{...walk.fix,source:'map',accuracy:null},
    {...walk.fix,accuracy:16},{...walk.fix,easting:NaN},{...walk.fix,northing:Infinity},
    {...walk.fix,timestamp:Date.now()-11000},{...walk.fix,timestamp:Date.now()+5000}];
  for(const broken of [{...walk,startedAt:null},...invalid.map(fix=>({...walk,fix}))]){
    assert.equal(canFollow(station,broken),false);
    assert.equal(startFollowing(station,broken),station);
    assert.equal(followedStation(lock,broken),null);
  }
});
