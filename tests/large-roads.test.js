import test from 'node:test';
import assert from 'node:assert/strict';
import {Worker} from 'node:worker_threads';
import {nearbyEdgePairs} from '../src/roadSpatialIndex.js';
import {generateSections,applyGenerated} from '../src/roads.js';
import {emptyProject} from '../src/model.js';
const road=(id,points)=>({id,name:id,points,level:0});
const project=roads=>({...emptyProject('Rede extensa'),roads,mapReference:{metersPerUnit:1}});

test('spatial index finds every overlapping box including verticals and touching boundaries',()=>{
 let seed=789;const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
 const edges=Array.from({length:350},(_,i)=>{const a=[random()*100,random()*100];return {a,b:[i%3?a[0]+random()*20:a[0],a[1]+random()*20]};});
 edges.push({a:[0,0],b:[0,10]},{a:[0,10],b:[5,10]},{a:[0,10+5e-8],b:[2,12]});
 const expected=[];
 for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
  const a=edges[i],b=edges[j];
  if([0,1].every(k=>Math.min(a.a[k],a.b[k])<=Math.max(b.a[k],b.b[k])+1e-7&&Math.min(b.a[k],b.b[k])<=Math.max(a.a[k],a.b[k])+1e-7))expected.push(`${i}:${j}`);
 }
 const actual=[...nearbyEdgePairs(edges)].map(([i,j])=>`${i}:${j}`);
 assert.equal(new Set(actual).size,actual.length);assert.deepEqual(actual.sort(),expected.sort());
});

test('50,000-vertex network retains intersections, vertices, source chainages and repeat protection',t=>{
 const roads=Array.from({length:10},(_,r)=>({...road(`Rua ${r}`,Array.from({length:5000},(_,i)=>[i,r*100])),chainageMeters:Array.from({length:5000},(_,i)=>i*1.001)}));
 roads.push(road('Transversal',[[2500.5,-50],[2500.5,950]]));
 const d=project(roads),before=JSON.stringify(d),start=performance.now(),result=generateSections(d);
 t.diagnostic(`50,000 vertices: ${Math.round(performance.now()-start)} ms`);
 assert.equal(result.candidates.length,31);assert.equal(JSON.stringify(d),before);
 assert.ok(Math.abs(result.candidates.reduce((s,c)=>s+c.lengthMeters,0)-(10*4999*1.001+1000))<1e-6);
 for(const r of roads.slice(0,10)){
  const candidates=result.candidates.filter(c=>c.roadId===r.id);
  assert.equal(candidates.length,2);
  assert.deepEqual(candidates[0].points.slice(0,-1),r.points.slice(0,2501));
  assert.deepEqual(candidates[1].points.slice(1),r.points.slice(2501));
  assert.deepEqual(candidates[0].points.at(-1),[2500.5,r.points[0][1]]);
 }
 const saved=applyGenerated(d,result.candidates);assert.equal(generateSections(saved).candidates.length,0);
});

test('dense sampled curved axis above previous limit is not simplified',()=>{
 const points=Array.from({length:4001},(_,i)=>[i*.1,Math.sin(i/150)*10]);
 const result=generateSections(project([road('Curva',points)]));
 assert.equal(result.candidates.length,1);assert.deepEqual(result.candidates[0].points,points);
});

test('large base still rejects partially overlapping axes',()=>{
 const points=Array.from({length:3000},(_,i)=>[i,0]);
 assert.throws(()=>generateSections(project([road('A',points),road('B',[[1200.5,0],[1201.5,0]])])),/sobrepostos/);
});

function runWorker(data,options={}){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(`const {parentPort,workerData}=require('node:worker_threads');global.self={postMessage:value=>parentPort.postMessage(value)};import(workerData.url).then(()=>parentPort.on('message',data=>self.onmessage({data}))).catch(e=>{throw e});`,{eval:true,workerData:{url:new URL('../src/roads.worker.js',import.meta.url).href}});
  const timer=setTimeout(()=>{worker.terminate();reject(Error('Worker test timeout'));},10000);
  worker.once('message',result=>{clearTimeout(timer);worker.terminate();resolve(result);});
  worker.once('error',e=>{clearTimeout(timer);worker.terminate();reject(e);});
  worker.postMessage({data,options});
 });
}

test('generation worker returns large geometry and reports validation errors',async()=>{
 const d=project([road('A',Array.from({length:3001},(_,i)=>[i,0]))]);
 const result=await runWorker(d);assert.equal(result.candidates.length,1);assert.deepEqual(result.candidates[0].points,d.roads[0].points);
 const invalid=await runWorker(d,{maxLength:1});assert.match(invalid.error,/1.000/);assert.deepEqual(invalid.candidates,[]);
});
