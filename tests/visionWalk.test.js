import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceWalk} from '../src/visionWalk.js';
import {routeLine,locateRoute} from '../src/visionNavigation.js';

const start=1_800_000_000_000,east=500000,north=9000000;
const route=routeLine({points:[[east,north],[east+150,north]]});
function sample(seconds,x=0,y=4.5,accuracy=3){
  return Object.freeze({easting:east+x,northing:north+y,source:'gps',crs:'EPSG:32728',
    x:11,y:22,timestamp:start+Math.round(seconds*1000),accuracy});
}
const walk=(state,point)=>advanceWalk(state,point,route,point.timestamp);

test('amortece variações do GPS parado sem criar deslocamento nem alterar leituras',()=>{
  let state=walk(null,sample(0));
  for(let i=1;i<=60;i++){
    const raw=sample(i,Math.sin(i*2)*1.5,4.5+Math.cos(i*2)*1.5);
    state=walk(Object.freeze(state),raw);
    assert.equal(state.fix.timestamp,raw.timestamp);
    assert.equal(state.fix.accuracy,raw.accuracy);
    assert.equal(state.fix.source,'gps');
    assert.equal(state.distance,0);
    assert.equal(state.moving,false);
    assert.equal(state.raw,raw);
    assert.equal('x' in state.fix,false);
    assert.equal('y' in state.fix,false);
    assert.equal(locateRoute(route,state.fix).offset,4.5);
  }
});

test('acompanha a caminhada sem encaixar no eixo e para quando as leituras estabilizam',()=>{
  for(const interval of [.25,1,2]){
    let state=walk(null,sample(0));
    for(let i=1;i<=20/interval;i++){
      const t=i*interval;
      const next=walk(state,sample(t,1.25*t));
      assert.ok(next.distance>=state.distance&&next.distance-state.distance<=2.5*interval+1e-6);
      assert.equal(next.fix.northing,north+4.5);
      assert.ok(next.fix.easting<=east+1.25*t);
      state=next;
    }
    assert.ok(state.moving&&state.distance>23&&state.distance<25);
    for(let t=21;t<=30;t++)state=walk(state,sample(t,25));
    assert.equal(state.moving,false);
    assert.ok(Math.abs(state.distance-25)<1.5);
  }
});

test('admite movimento lateral e soma a volta, mesmo longe da linha central',()=>{
  let state;
  for(let t=0;t<=24;t++)state=walk(state,sample(t,10,4+Math.min(t,24-t)));
  assert.equal(state.fix.easting,east+10);
  assert.ok(state.fix.northing<north+5&&state.distance>19&&state.distance<25);
});

test('descarta saltos isolados, duplicatas e mensagens atrasadas sem renovar a posição',()=>{
  const first=walk(null,sample(0));
  const spike=walk(first,sample(1,26));
  assert.equal(spike.fix,first.fix);
  assert.equal(spike.distance,0);
  assert.equal(walk(spike,sample(1,26)),spike);
  const ok=walk(spike,sample(2,.1));
  assert.equal(ok.fix.timestamp,start+2000);
  assert.equal(ok.distance,0);
  assert.equal(advanceWalk(ok,sample(1,80),route,start+2200),ok);
  const a=walk(ok,sample(3,63)),b=walk(a,sample(4,64)),c=walk(b,sample(5,63));
  assert.equal(b.fix.timestamp,ok.fix.timestamp);
  assert.equal(c.startedAt,start+5000);
  assert.equal(c.fix.easting,east+63);
  assert.equal(c.distance,0);
});

test('pausa com GPS indisponível e reinicia após nova sessão, referência ou intervalo longo',()=>{
  let state;
  for(let t=0;t<=7;t++)state=walk(state,sample(t,t));
  assert.ok(state.distance>0);
  const valid=sample(8,8);
  for(const input of [null,{...valid,source:'map'},{...valid,accuracy:0},{...valid,accuracy:16},
    {...valid,easting:NaN},{...valid,timestamp:start-5000},{...valid,timestamp:start+10001}])
    assert.equal(advanceWalk(state,input,route,start+8000),null);
  for(const next of [walk(null,valid),walk(state,sample(18,70)),walk(state,{...valid,crs:'EPSG:32729'}),
    advanceWalk(state,valid,{...route},valid.timestamp)]){
    assert.equal(next.distance,0);
    assert.equal(next.moving,false);
    assert.equal(next.fix.timestamp,next.startedAt);
  }
});
