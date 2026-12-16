import test from 'node:test';
import assert from 'node:assert/strict';
import {nearbyInfrastructure} from '../src/cadLinks.js';

const section = {id:'s',name:'A',points:[[0,0],[10,0],[10,12]]};
const item = (id,points,semantic='drenagem',sourceType='drawing') =>
  ({id,points,semantic,source:{sourceType}});
const project = (...cadDetails) => ({
  sections:[section],mapReference:{coordinateMode:'meters',metersPerUnit:2},cadDetails
});

test('metric XY distances include interior crossings, vertices and isolated devices',()=>{
  const data = project(
    item('end',[[13,16]],'energia','structure'),
    item('point',[[3,1]]),
    item('beyond',[[3,-5.1]],'agua'),
    item('inside',[[5,-10],[5,20]],'esgoto','pipe'),
    item('parallel',[[1,-3],[4,-3]],'pavimentacao'),
    item('non-network',[[3,0]],'quadra'));
  const before = JSON.stringify(data);
  const links = nearbyInfrastructure(data,section,10);
  assert.deepEqual(links.map(l=>[l.detail.id,l.kind,l.distanceMeters]),[
    ['inside','Tubo',0],['point','Dispositivo',2],['parallel','Traçado',6],['end','Dispositivo',10]]);
  assert.equal(JSON.stringify(data),before);
});

test('one result per feature even for several contacts, collinear segments or shared endpoints',()=>{
  const line = item('line',[[1,0],[9,0],[11,0],[10,0],[10,0]],'rede');
  const data = project(line,line,item('dot',[[10,0]]));
  data.sections.push({id:'cross',name:'B',points:[[10,-6],[10,5]]});
  const links = nearbyInfrastructure(data,section,0);
  assert.deepEqual(links.map(l=>[l.detail.id,l.sharedWith]),[['line','B'],['dot','B']]);
});

test('sharing depends on the chosen radius and works across long polyline runs',()=>{
  const data = project(item('near',Array.from({length:1000},(_,x)=>[x-400,-1])));
  data.sections.push({id:'other',name:'C',points:[[0,-4],[10,-4]]});
  assert.equal(nearbyInfrastructure(data,section,2)[0].sharedWith,null);
  assert.equal(nearbyInfrastructure(data,section,6)[0].sharedWith,'C');
});

test('no suggestions without registered infrastructure, metric scale, section geometry or valid radius',()=>{
  const data = project(item('dot',[[10,0]]));
  for (const mapReference of [null,{}, {coordinateMode:'unscaled',metersPerUnit:1},
      {coordinateMode:'meters',metersPerUnit:0}])
    assert.deepEqual(nearbyInfrastructure({...data,mapReference},section,10),[]);
  for(const points of [[],[[10,0]],[[10,0],[10,0]]])
    assert.deepEqual(nearbyInfrastructure(data,{...section,points},10),[]);
  for(const radius of [-1,Infinity,NaN]) assert.deepEqual(nearbyInfrastructure(data,section,radius),[]);
  assert.deepEqual(nearbyInfrastructure(project(),section,10),[]);
});
