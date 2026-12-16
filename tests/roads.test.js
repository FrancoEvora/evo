import test from 'node:test';import assert from 'node:assert/strict';
import {updateSectionGeometry,lineLength,geometryKey,cleanLine,demoRoads,projectRoads} from '../src/roads.js';
import {withLegacySection} from './legacySection.js';
import {emptyProject,validateData,addEntry,today} from '../src/model.js';
import {importGeoJSON} from '../src/import.js';
const road=(id,points,level=0)=>({id,name:`Rua ${id}`,points,level});
const data=(roads,metersPerUnit=1)=>({...emptyProject('Teste'),roads,mapReference:{coordinateMode:'meters',minX:0,minY:0,ratio:1,scale:1/metersPerUnit,metersPerUnit}});
const feature=(type,coordinates,properties={})=>({type:'Feature',properties,geometry:{type,coordinates}});
const collection=features=>({type:'FeatureCollection',features});
test('GeoJSON multiline imports all roads with names, levels and true projected scale',()=>{const p=importGeoJSON(collection([feature('MultiLineString',[[[500000,7900000],[500100,7900000]],[[500050,7899950],[500050,7900050]]],{rua:'Principal',nivel:1})]),{coordinateMode:'meters'});assert.equal(p.roads.length,2);assert.equal(p.roads[0].name,'Principal');assert.equal(p.roads[0].level,1);assert.ok(Math.abs(lineLength(p.roads[0].points)*p.mapReference.metersPerUnit-100)<1e-6);});
test('additional geometry reuses the original coordinate transform',()=>{const first=importGeoJSON(collection([feature('LineString',[[500000,7900000],[500100,7900000]])]),{coordinateMode:'meters'});const second=importGeoJSON(collection([feature('LineString',[[500100,7900000],[500100,7900100]])]),{coordinateMode:'meters',reference:first.mapReference});assert.deepEqual(first.roads[0].points.at(-1),second.roads[0].points[0]);});
test('geographic coordinate approximation has a reasonable meter scale',()=>{const p=importGeoJSON(collection([feature('LineString',[[-47,-18],[-47,-17.999]])]),{coordinateMode:'geographic'});const meters=lineLength(p.roads[0].points)*p.mapReference.metersPerUnit;assert.ok(meters>110&&meters<112);});
test('bad or degenerate geometry, references, and unsupported holes are rejected',()=>{assert.throws(()=>cleanLine([[0,0],[0,0]]),/distintos/);assert.throws(()=>cleanLine([[0,0],[Infinity,2]]),/inválido/);assert.throws(()=>importGeoJSON(collection([feature('Polygon',[[[0,0],[1,0],[1,1],[0,0]],[[.1,.1],[.2,.1],[.2,.2],[.1,.1]]])])),/anéis/);const d=data([road('A',[[0,0],[1,0]])]);d.mapReference.scale=0;assert.throws(()=>validateData(d),/espacial/);});

test('editing a legacy section preserves its identity, links, budget, quantities and history',()=>{
 let d=withLegacySection(data([road('A',[[0,0],[100,0]])]));
 const id=d.sections[0].id;
 d.sections[0].target=100;
 d.sections[0].needsQuantityReview=false;
 d.resources=[{id:'r',sectionId:id,quantity:100,used:10,stock:0,price:20}];
 d.expenses=[{id:'bill',sectionId:id,amount:20,paid:false}];
 d=addEntry(d,{sectionId:id,date:today(),note:'Executado',quantity:10});
 const edited=updateSectionGeometry(d,id,[[0,0],[100,20]]);
 assert.equal(edited.sections.length,1);
 assert.deepEqual(edited.sections[0],{
   ...d.sections[0],points:[[0,0],[100,20]],lengthMeters:Math.hypot(100,20),geometryEdited:true
 });
 for(const key of ['entries','resources','expenses','roads'])assert.strictEqual(edited[key],d[key]);
 assert.deepEqual(d.sections[0].points,[[0,0],[100,0]]);
 validateData(edited);
});

test('legacy sections still require outstanding quantity confirmation before execution',()=>{
 const d=withLegacySection(data([road('A',[[0,0],[100,0]])]));
 assert.throws(()=>addEntry(d,{sectionId:d.sections[0].id,quantity:1,date:today(),note:'Teste'}),/Confira/);
});

test('editing unscaled drawings never treats pixels as meters or creates new sections',()=>{
 const d=withLegacySection({...data([road('A',[[0,0],[100,0]])]),mapReference:null});
 const edited=updateSectionGeometry(d,d.sections[0].id,[[0,0],[10,10]]);
 assert.equal(edited.sections[0].lengthMeters,null);
 assert.throws(()=>updateSectionGeometry(d,'missing',[[0,0],[10,10]]),/Trecho não encontrado/);
});

test('drawing keys ignore direction and redundant vertices but preserve bends',()=>{
 const base=geometryKey([[0,0],[10,0]]);
 assert.equal(geometryKey([[10,0],[5,0],[5,0],[0,0]]),base);
 assert.notEqual(geometryKey([[0,0],[5,1],[10,0]]),base);
});

test('only demo projects fall back to the sample network, without creating sections',()=>{
 const d=emptyProject('Teste');
 assert.deepEqual(projectRoads(d),[]);
 const demo={...d,demo:true};
 assert.deepEqual(projectRoads(demo),demoRoads());
 assert.deepEqual(demo.sections,[]);
 assert.deepEqual(demo.roads,[]);
});
