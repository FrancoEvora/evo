import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {classifyCadFeature,analyzeCadImport,resolveCadRoles,mergeCadLayerRules,cadDecisionReport,resolvedCadDecisions} from '../src/cadIntelligence.js';
import {prepareCadImport,applyCadImport} from '../src/cadImport.js';
import {parseDXF} from '../src/dxf.js';
import {parseLandXML} from '../src/landxml.js';
import {emptyProject,validateData} from '../src/model.js';
import {generateSections} from '../src/roads.js';
import {planningNeeds} from '../src/workIntelligence.js';

const line=(layer,id=layer)=>({id,layer,name:layer,kind:'drawing',closed:false,points:[[0,0],[100,0]],distances:[0,100],length:100});
const ring=layer=>({...line(layer),closed:true,points:[[0,0],[10,0],[10,10],[0,10],[0,0]],distances:[0,10,20,30,40],length:40});
const role=f=>classifyCadFeature(f,'dxf').role;
const parse=features=>({features,format:'dxf',crs:null,sourceUnit:'meters',warnings:[]});
const prepare=(data,parsed,extra={})=>{const analysis=analyzeCadImport(parsed);const roles=resolveCadRoles(parsed,analysis);return prepareCadImport(data,parsed,{roles,classification:analysis.decisions,...extra});};

test('smart selection distinguishes explicit axes, closed lots, construction references and display clutter',()=>{
 for(const name of ['EIXOS','EixoViario','C-ROAD-CL','ALINHAMENTO'])assert.equal(role(line(name)),'roads',name);
 for(const name of ['LOTES','Parcelas'])assert.equal(role(ring(name)),'lots',name);
 for(const name of ['BORDA_EIXO','MEIO_FIO','CALÇADA','LOTE_AREA_VERDE','APP','QUADRAS'])assert.equal(role(ring(name)),'reference',name);
 for(const name of ['COTAS','EIXO_ESTACAS','Curvas de nível','HACHURAS','CARIMBO','TEXTOS','ANOTAÇÕES'])assert.equal(role(line(name)),'ignore',name);
 for(const name of ['0','RUA A','X99']){const result=classifyCadFeature(line(name),'dxf');assert.equal(result.role,'ignore');assert.equal(result.review,true);}
 assert.equal(role(line('LOTES')),'ignore');assert.equal(role(ring('EIXOS')),'ignore');assert.equal(role(ring('EIXO_ROTATORIA')),'roads');
});
test('network and edge names take precedence over axis tokens and never generate road sections',()=>{
 const p=parse([line('EIXO_DRENAGEM'),line('EIXO_AGUA'),line('EIXO_ILUMINACAO'),line('BORDA_EIXO')]);
 const a=analyzeCadImport(p);assert.deepEqual(Object.values(a.roles),['reference','reference','reference','reference']);
 assert.equal(a.decisions.EIXO_DRENAGEM.semantic,'drenagem');assert.equal(a.decisions.EIXO_AGUA.semantic,'agua');
 const d=applyCadImport(emptyProject('Teste'),prepare(emptyProject('Teste'),p),{name:'networks.dxf',sha256:'1'});
 assert.equal(d.roads.length,0);assert.throws(()=>generateSections(d),/Não há eixos/);
});
test('display clutter is omitted before bounds calculation without modifying the original parsed data',()=>{
 const p=parse([line('EIXOS'),{...line('COTAS'),points:[[1e8,1e8],[1e8+100,1e8]]}]);const original=JSON.stringify(p);
 const out=prepare(emptyProject('Teste'),p);assert.equal(out.roads.length,1);assert.equal(out.details.length,0);assert.deepEqual(out.sourceExtent,[0,0,100,0]);assert.equal(JSON.stringify(p),original);
 assert.equal(out.roads[0].source.classification.role,'roads');assert.equal(out.roads[0].source.sourceLengthMeters,100);
});
test('mixed lot layers select only closed geometry and manual lot override still blocks open contours',()=>{
 const p=parse([ring('LOTES'),line('LOTES','open')]),a=analyzeCadImport(p);const out=prepare(emptyProject('Teste'),p);
 assert.equal(out.lots.length,1);assert.equal(a.reviewCount,1);
 const roles=resolveCadRoles(p,a,{overrides:{LOTES:'lots'}});assert.throws(()=>prepareCadImport(emptyProject('Teste'),p,{roles}),/abertos/);
});
test('LandXML object types and names classify alignments, networks and context parcels with review',()=>{
 const p=parseLandXML(fs.readFileSync(new URL('../public/examples/viario-exemplo.xml',import.meta.url),'utf8'));
 const a=analyzeCadImport(p);assert.equal(Object.values(a.roles).filter(v=>v==='roads').length,3);assert.equal(Object.values(a.roles).filter(v=>v==='lots').length,1);
 const alignment={...line(''),kind:'alignment',name:'Rede de drenagem'};
 assert.equal(classifyCadFeature(alignment,'landxml').role,'reference');
 assert.equal(classifyCadFeature({...ring(''),kind:'parcel',name:'Área verde'},'landxml').role,'reference');
 assert.equal(classifyCadFeature({...alignment,name:'Rua A'},'landxml').review,true);
});
test('DXF example automatically selects two axes and one lot, leaving the unknown layer for review',()=>{
 const p=parseDXF(fs.readFileSync(new URL('../public/examples/viario-exemplo.dxf',import.meta.url),'utf8'));
 const a=analyzeCadImport(p),roles=resolveCadRoles(p,a),report=cadDecisionReport(p,a,roles);
 assert.deepEqual(report.counts,{roads:2,lots:1,reference:0,ignore:1});assert.equal(report.review,1);
 const changed=resolveCadRoles(p,a,{overrides:{REFERENCIA:'reference'}});
 assert.equal(cadDecisionReport(p,a,changed,{REFERENCIA:'reference'}).review,0);
 const decisions=resolvedCadDecisions(p,a,changed,{REFERENCIA:'reference'});assert.ok(Object.values(decisions).some(d=>d.reason.includes('manual')));
});
test('explicit layer choices are remembered only in the supplied project, preserve other rules and check geometry',()=>{
 const prior=[{layer:'Auxiliar',role:'ignore'}],overrides={'EIXO-TÉCNICO':'reference',LOTES:'lots'};
 const rules=mergeCadLayerRules(prior,overrides);assert.equal(prior.length,1);assert.equal(rules.length,3);
 assert.equal(classifyCadFeature(line('eixo tecnico'),'dxf',rules).role,'reference');assert.equal(classifyCadFeature(line('eixo tecnico'),'dxf',[]).role,'roads');
 const result=classifyCadFeature(line('LOTES'),'dxf',rules);assert.equal(result.role,'ignore');assert.equal(result.review,true);
 const d=emptyProject('Projeto');d.cadLayerRules=rules;validateData(d);assert.deepEqual(JSON.parse(JSON.stringify(d)).cadLayerRules,rules);
 assert.throws(()=>validateData({...d,cadLayerRules:[{layer:'Eixo',role:'constructor'}]}),/camadas/);
});
test('untrusted layer names cannot inherit dictionary properties or create invalid saved rules',()=>{
 const p=parse([line('__proto__'),line('constructor'),line('toString')]);const a=analyzeCadImport(p);
 assert.deepEqual(Object.values(resolveCadRoles(p,a)),['ignore','ignore','ignore']);
 const overrides=Object.fromEntries([['__proto__','reference'],['constructor','roads']]);
 const roles=resolveCadRoles(p,a,{overrides});assert.equal(roles.__proto__,'reference');assert.equal(roles.constructor,'roads');
 assert.equal(prepareCadImport(emptyProject('Teste'),p,{roles}).roads.length,1);
 assert.deepEqual(mergeCadLayerRules([],{A:'constructor',B:'toString'}),[]);
});
test('manual mode remains available and its metadata does not claim automatic classification',()=>{
 const p=parse([line('COTAS'),line('EIXOS')]),a=analyzeCadImport(p);
 const roles=resolveCadRoles(p,a,{smart:false});assert.deepEqual(Object.values(roles),['reference','reference']);
 const decisions=resolvedCadDecisions(p,a,roles,{},false);assert.ok(Object.values(decisions).every(d=>d.role==='reference'&&d.reason.includes('modo manual')));
 assert.equal(cadDecisionReport(p,a,roles,{},false).mode,'manual');
});
test('additional smart import preserves resources and measurements and omits exact duplicate geometry',()=>{
 const p=parse([line('EIXOS')]);const source={name:'first.dxf',sha256:'1'};const d=applyCadImport(emptyProject('Teste'),prepare(emptyProject('Teste'),p,{source}),source);
 d.sections=[{id:'s',name:'Trecho',points:[],target:100,unit:'m'}];d.resources=[{id:'r',sectionId:'s',quantity:10,price:5,used:0,stock:0}];d.entries=[{id:'e',sectionId:'s',quantity:1,state:'approved'}];
 const second=parse([line('EIXOS'),ring('LOTES')]),nextSource={name:'second.dxf',sha256:'2'};
 const prepared=prepare(d,second,{confirmedReference:true,source:nextSource});assert.equal(prepared.skipped,1);
 const out=applyCadImport(d,prepared,nextSource);validateData(out);assert.strictEqual(out.sections,d.sections);assert.strictEqual(out.resources,d.resources);assert.strictEqual(out.entries,d.entries);assert.equal(out.roads.length,1);
});
test('planning gaps point to the correct form, stay scoped, and do not infer or mutate quantities and prices',()=>{
 const d=emptyProject('Teste');d.sections=[{id:'a',name:'A',discipline:'Drenagem',needsQuantityReview:true},{id:'b',name:'B',discipline:'Pavimentação'}];
 d.resources=[{id:'r',sectionId:'b',name:'Asfalto',quantity:0,price:0,source:'',priceDate:''}];const before=JSON.stringify(d);
 const needs=planningNeeds(d);assert.deepEqual(needs.map(n=>n.kind),['quantity','resources','pricing']);assert.deepEqual(needs[1].dialog,{type:'resource',sectionId:'a'});assert.deepEqual(needs[2].dialog,{type:'resource',id:'r'});
 assert.equal(planningNeeds(d,[d.sections[1]]).length,1);assert.equal(JSON.stringify(d),before);
 d.sections[0].needsQuantityReview=false;d.resources=[...d.sections.map(s=>({id:s.id,sectionId:s.id,name:'Material',quantity:10,price:50,source:'Cotação',priceDate:'2026-12-08'}))];assert.equal(planningNeeds(d).length,0);
 assert.deepEqual(planningNeeds(emptyProject('Vazio')),[]);
});
