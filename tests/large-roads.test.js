import test from 'node:test';
import assert from 'node:assert/strict';
import {importGeoJSON} from '../src/import.js';
import {cleanLine,lineLength,projectRoads} from '../src/roads.js';
import {emptyProject,validateData} from '../src/model.js';

test('50,000 imported vertices remain source geometry even across intersections',()=>{
 const lines=Array.from({length:10},(_,r)=>Array.from({length:5000},(_,i)=>[i,r*100]));
 lines[9]=Array.from({length:5000},(_,i)=>[2500.5,i-100]);
 const geo={type:'FeatureCollection',features:[{
   type:'Feature',properties:{name:'Rede',quantidade:100,disciplina:'Drenagem'},
   geometry:{type:'MultiLineString',coordinates:lines}
 }]};
 const imported=importGeoJSON(geo,{coordinateMode:'meters'});
 const data=validateData({...emptyProject('Rede extensa'),...imported});
 assert.equal(data.sections.length,0);
 assert.equal(projectRoads(data).length,10);
 for(const r of projectRoads(data)){
  assert.equal(r.points.length,5000);
  assert.ok(Math.abs(lineLength(r.points)*data.mapReference.metersPerUnit-4999)<1e-6);
 }
});

test('dense curved axes retain every vertex within the drawing limit',()=>{
 const points=Array.from({length:4001},(_,i)=>[i*.1,Math.sin(i/150)*10]);
 assert.deepEqual(cleanLine(points),points);
 assert.throws(()=>cleanLine([...points,...points]),/5.000 pontos/);
});
