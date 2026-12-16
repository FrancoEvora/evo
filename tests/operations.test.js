import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,addEntry,today,validateData} from '../src/model.js';
import {productionSummary} from '../src/operations.js';
import {workDraft} from '../src/workForms.js';

function fixture(){
 const data=emptyProject('Obra teste');
 data.sections=['a','b'].map(id=>({id,name:'Trecho '+id,discipline:'Drenagem',unit:'m',target:100,points:[],responsible:'Equipe '+id}));
 data.resources.push({...workDraft('resource',{sectionId:'a'},data.sections),id:'ra',quantity:20,price:50});
 return data;
}
test('formulários de execução e despesa salvam sem campos numéricos alheios',()=>{
 const d=fixture();
 const entry=workDraft('entry',{sectionId:'a',team:'Equipe do plano'},d.sections);
 assert.equal(entry.team,'Equipe do plano');
 assert.equal(entry.date,today());
 assert.equal('price' in entry,false);
 const next=addEntry(d,{...entry,quantity:'15.4',note:'Serviço executado'});
 const expense=workDraft('expense',{sectionId:'b'},d.sections);
 assert.equal('quantity' in expense,false);
 next.expenses.push({...expense,id:'cost',amount:15.23,description:'Transporte'});
 assert.equal(validateData(next).entries[0].state,'pending');
 assert.equal(productionSummary(next).actual,15.23);
});
test('avanço ponderado só inclui trechos orçados e medições aprovadas',()=>{
 let d=fixture();
 const params={...workDraft('entry',{sectionId:'a'},d.sections),note:'Equipe de campo',quantity:'25'};
 d=addEntry(d,params);
 d=addEntry(d,params);
 const s=productionSummary(d);
 assert.equal(s.progress,0);
 assert.equal(s.pending.length,2);
 assert.equal(s.unpriced.length,1);
 d.entries[0].state='approved';
 assert.equal(productionSummary(d).progress,25);
 assert.equal(productionSummary(d).byDiscipline[0].progress,25);
 d.sections[0].needsQuantityReview=true;
 assert.equal(productionSummary(d).progress,null);
 assert.equal(productionSummary(d).review.length,1);
});
test('projeto vazio não exibe percentuais fictícios',()=>{
 const s=productionSummary(emptyProject('Etapa 1'));
 assert.equal(s.progress,null);
 assert.equal(s.week.ppc,null);
 assert.equal(s.active.length,0);
});
test('validação da obra rejeita agenda de outro trecho e unidade divergente',()=>{
 const d=fixture();
 const item={sectionId:'inexistente',unit:'m',id:'1',responsible:'Equipe',quantity:50,start:today(),end:today()};
 assert.throws(()=>validateData({...d,schedule:[item]}),/não existe/);
 assert.throws(()=>validateData({...d,schedule:[{...item,sectionId:'a',unit:'m²'}]}),/unidade/);
});
