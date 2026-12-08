import test from 'node:test';
import assert from 'node:assert/strict';
import {disciplines,emptyProject,sectionMetrics,validateData} from '../src/model.js';
import {resourceProfiles,resourceSuggestions,filterResourceSuggestions,draftSuggestedResource,resourceUnits} from '../src/resourceCatalog.js';

test('all supported disciplines offer valid units and explicit stage-specific suggestions without invented quantities or prices',()=>{
 const ids=new Set();
 for(const discipline of disciplines){const profiles=resourceProfiles(discipline);assert.ok(profiles.length);
  for(const profile of profiles)for(const item of resourceSuggestions(discipline,profile.id)){
   assert.ok(!ids.has(item.id));ids.add(item.id);assert.ok(item.stage&&item.name&&item.note);assert.ok(resourceUnits.includes(item.unit));assert.equal(item.discipline,discipline);assert.equal(item.quantity,undefined);assert.equal(item.price,undefined);
  }
 }
 assert.deepEqual(resourceSuggestions('Não definida','rede'),[]);
});
test('execution solution isolates asphalt, pavers and drainage surface materials',()=>{
 const asphalt=resourceSuggestions('Pavimentação','asfalto'),pavers=resourceSuggestions('Pavimentação','intertravado');
 assert.ok(asphalt.some(r=>r.name==='Mistura asfáltica usinada'&&r.unit==='t'));
 assert.ok(!pavers.some(r=>r.name.includes('asfáltica')));
 assert.ok(pavers.some(r=>r.name==='Peças de concreto para pavimento'));
 assert.ok(!resourceSuggestions('Drenagem','superficial').some(r=>r.name==='Tubos para drenagem pluvial'));
 const filtered=filterResourceSuggestions(resourceSuggestions('Drenagem','rede'),{category:'Equipamento',stage:'Escavação e preparação da vala',query:'escavacao escavadeira'});
 // Search matches the stage and name and is accent-insensitive.
 assert.equal(filtered.length,1);assert.equal(filtered[0].unit,'h');
});
test('choosing a new resource never carries quantities, consumption, stock or prices from a different item',()=>{
 const before={sectionId:'dr',name:'Tubo',quantity:100,price:400,used:20,stock:30,source:'Fornecedor',priceDate:'2026-12-08'};
 const item=resourceSuggestions('Drenagem','rede').find(i=>i.category==='Equipamento');const next=draftSuggestedResource(before,item);
 assert.equal(next.sectionId,'dr');assert.equal(next.name,item.name);assert.equal(next.quantity,'');assert.equal(next.price,'');assert.equal(next.source,'');assert.equal(next.used,0);assert.equal(next.stock,0);assert.equal(before.quantity,100);
 assert.equal(next.stage,item.stage);assert.equal(next.catalogId,item.id);
});
test('confirmed suggested resource is compatible with cost calculations and project validation',()=>{
 const d=emptyProject('Teste');const s={id:'dr',name:'Trecho A',discipline:'Drenagem',unit:'m',target:100,points:[]};d.sections=[s];
 const item=resourceSuggestions('Drenagem','rede').find(i=>i.name==='Tubos para drenagem pluvial');
 d.resources=[{...draftSuggestedResource({sectionId:s.id},item),id:'r',quantity:100,price:120,used:20,stock:10,source:'Cotação conferida'}];
 validateData(d);const m=sectionMetrics(d,s);assert.equal(m.budget,12000);assert.equal(m.remaining,9600);
});
