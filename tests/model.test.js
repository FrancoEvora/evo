import test from 'node:test';import assert from 'node:assert/strict';
import {emptyProject,addEntry,sectionMetrics,totals,validateData,numeric,csvCell,today} from '../src/model.js';
import {demoProject} from '../src/demo.js';import {importGeoJSON} from '../src/import.js';
const fixture=()=>{const d=emptyProject('Teste');d.sections=[{id:'s1',name:'Trecho 1',street:'Rua 1',target:120,unit:'m',points:[[0,0],[100,0]],blocked:false}];d.resources=[{id:'r1',sectionId:'s1',quantity:120,used:50,stock:10,price:100,category:'Material'}];d.expenses=[{id:'e1',sectionId:'s1',amount:4500,paid:false}];return d;};
test('execution is pending until approved',()=>{let d=addEntry(fixture(),{sectionId:'s1',quantity:20,date:today(),note:'Serviço executado'});assert.equal(sectionMetrics(d,d.sections[0]).approved,0);assert.equal(sectionMetrics(d,d.sections[0]).reported,20);d.entries[0].state='approved';assert.equal(sectionMetrics(d,d.sections[0]).approved,20);});
test('rejecting excludes quantity without removing the record',()=>{let d=addEntry(fixture(),{sectionId:'s1',quantity:20,date:today(),note:'Registro'});d.entries[0].state='rejected';assert.equal(sectionMetrics(d,d.sections[0]).reported,0);assert.equal(d.entries.length,1);});
test('cannot overmeasure even while other records are pending',()=>{let d=addEntry(fixture(),{sectionId:'s1',quantity:100,date:today(),note:'Registro'});assert.throws(()=>addEntry(d,{sectionId:'s1',quantity:21,date:today(),note:'Outro'}),/ultrapassa/);});
test('invalid or negative quantities are rejected',()=>{for(const v of [-1,NaN,Infinity,''])assert.throws(()=>numeric(v));assert.throws(()=>addEntry(fixture(),{sectionId:'s1',quantity:0,date:today(),note:'Outro'}));});
test('future execution is rejected',()=>assert.throws(()=>addEntry(fixture(),{sectionId:'s1',quantity:1,date:'2999-01-01',note:'Futuro'}),/data/));
test('forecast is actual plus remaining resource cost',()=>{const d=fixture(),m=sectionMetrics(d,d.sections[0]);assert.equal(m.budget,12000);assert.equal(m.remaining,7000);assert.equal(m.forecast,11500);assert.equal(m.payable,4500);});
test('payment does not add cost again',()=>{const d=fixture(),before=sectionMetrics(d,d.sections[0]);d.expenses[0].paid=true;const after=sectionMetrics(d,d.sections[0]);assert.equal(before.actual,after.actual);assert.equal(after.payable,0);assert.equal(after.paid,4500);});
test('overconsumption never produces negative cost to complete',()=>{const d=fixture();d.resources[0].used=130;assert.equal(sectionMetrics(d,d.sections[0]).remaining,0);});
test('aggregation filters scope and does not sum incompatible units',()=>{const d=fixture();d.sections.push({id:'s2',name:'Trecho 2',target:40,unit:'m²',points:[]});assert.equal(totals(d).budget,12000);assert.equal(totals(d,[d.sections[1]]).budget,0);});
test('backup validation rejects dangling resources and numeric strings',()=>{let d=fixture();d.resources[0].sectionId='unknown';assert.throws(()=>validateData(d),/sem trecho/);d=fixture();d.resources[0].quantity='120';assert.throws(()=>validateData(d),/números/);});
test('demo is internally valid',()=>assert.equal(validateData(demoProject()).sections.length,8));
test('CSV cannot execute spreadsheet formulas',()=>assert.equal(csvCell('=1+2'),'"\'=1+2"'));
test('GeoJSON retains road names and geometry without creating sections',()=>{
 const p=importGeoJSON({type:'FeatureCollection',features:[{
  type:'Feature',properties:{nome:'Rede'},
  geometry:{type:'LineString',coordinates:[[500000,7900000],[500100,7900000]]}
 }]});
 assert.deepEqual(p.sections,[]);
 assert.equal(p.roads.length,1);
 assert.equal(p.roads[0].name,'Rede');
 assert.equal(p.roads[0].points[0][1],p.roads[0].points[1][1]);
});
test('invalid geometry fails without modifying the project',()=>assert.throws(()=>importGeoJSON({type:'FeatureCollection',features:[{geometry:{type:'LineString',coordinates:[[NaN,0],[0,1]]}}]}),/coordenadas/));
