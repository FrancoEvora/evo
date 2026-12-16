import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,addEntry,sectionMetrics,today,validateData} from '../src/model.js';
import {attachToEntry,serializeDiary,openDiary,detachDiaryFiles,mergeDiaryAddition} from '../src/diary.js';
import {consumptionSummary} from '../src/consumption.js';
import {weeklySchedule} from '../src/schedule.js';
const base=()=>emptyProject('Obra de teste');
const free={kind:'standalone',date:today(),activity:' Limpeza de área '};
const linked={sectionId:'a',note:'Sub-base compactada',quantity:8,date:today()};
const area={id:'a',target:40,name:'Acesso',points:[],unit:'m²'};
const project=()=>({...base(),sections:[area]});
function file(){
 const id=crypto.randomUUID();
 return {id,name:'responsabilidade.pdf',path:[crypto.randomUUID(),crypto.randomUUID(),'diary',id+'.pdf'].join('/'),
   mime:'application/pdf',kind:'ART',size:530,sha256:id.replaceAll('-','').repeat(2)};
}
test('avulsa mínima usa o diário e a conferência sem exigir ou criar trecho, meta, orçamento ou despesa',()=>{
 const d=validateData(addEntry(base(),{...free,state:'approved',id:'forjado'}));
 const [e]=d.entries;
 assert.notEqual(e.id,'forjado');
 assert.equal(e.activity,'Limpeza de área');
 assert.equal(e.state,'pending');
 assert.equal(e.quantity,null);
 assert.equal(e.amount,null);
 assert.equal(e.sectionId,null);
 assert.deepEqual([d.sections.length,d.resources.length,d.expenses.length,weeklySchedule(d,today()).total],[0,0,0,0]);
 assert.equal(consumptionSummary(d).amount,null);
});
test('registro de campo aceita decimais brasileiros e preços em branco ou zero',()=>{
 const d=validateData(addEntry(base(),{...free,quantity:'123,4',unit:'m²',amount:'0',resources:[
   {name:'Trator',quantity:'0,5',unit:'h',price:'120,05'},{name:'Água',quantity:2,unit:'m³',price:''}
 ]}));
 const [e]=d.entries;
 assert.equal(e.quantity,123.4);
 assert.equal(e.amount,0);
 assert.deepEqual(e.resources.map(r=>[r.quantity,r.price]),[[.5,120.05],[2,null]]);
 assert.deepEqual(validateData(openDiary(JSON.parse(JSON.stringify(serializeDiary(d))))),d);
});
test('bloqueia datas inválidas, metas misturadas e dados incompletos ou não numéricos',()=>{
 for(const patch of [{date:'2025-02-29'},{date:'2999-01-01'},{activity:'   '},{amount:'-2'},
    {sectionId:'a'},{quantity:2},{unit:'m'},{quantity:0,unit:'m'},{quantity:Infinity,unit:'m'},
    {resources:[{name:'Água',unit:'L',quantity:-1}]},{resources:[{name:'Trator',unit:'h',quantity:1,price:'errado'}]},
    {resources:Array(41).fill({name:'Trator',quantity:1,unit:'h'})}])
   assert.throws(()=>validateData(addEntry(project(),{...free,...patch})));
 const d=addEntry(base(),free);
 d.entries[0].quantity='5';d.entries[0].unit='m';
 assert.throws(()=>validateData(d));
});
test('versões anteriores leem medições sem registros órfãos e preservam o diário avulso',()=>{
 const d=addEntry(addEntry(project(),linked),{...free,quantity:500,unit:'m²'});
 const disk=serializeDiary(d);
 assert.deepEqual(disk.entries.map(e=>e.sectionId),['a']);
 assert.equal(disk.standaloneEntries.length,1);
 const current=validateData(openDiary({...disk,location:'Nova sede'}));
 assert.equal(current.entries.length,2);
 assert.equal(sectionMetrics(current,area).reported,8);
 assert.equal(current.location,'Nova sede');
 assert.equal(serializeDiary(current).standaloneEntries.length,1);
 assert.throws(()=>openDiary({...disk,standaloneEntries:[disk.entries[0]]}));
});
test('anexar a um registro aprovado mantém o aceite e separa o arquivo da cópia de gestão',()=>{
 for(const work of [free,linked]){
   const d=addEntry(project(),work);
   const a=file();d.entries[0].state='approved';
   const next=validateData(attachToEntry(d,d.entries[0].id,[a]));
   assert.equal(next.entries[0].state,'approved');
   assert.equal(d.entries[0].attachments,undefined);
   assert.throws(()=>attachToEntry(next,d.entries[0].id,[a]));
   const portable=validateData(detachDiaryFiles(next));
   assert.equal(JSON.stringify(portable).includes(a.path),false);
   assert.deepEqual(portable.entries[0].archivedFiles,['ART · responsabilidade.pdf']);
   assert.equal(next.entries[0].attachments.length,1);
 }
});
test('a revisão do tablet pode acrescentar ao diário sem apagar mudanças feitas na web',()=>{
 const d=project();
 const other=addEntry(d,linked);
 other.location='Sede';
 const [e]=addEntry(d,free).entries;
 const combined=validateData(mergeDiaryAddition(other,d,e,[],false));
 assert.equal(combined.entries.length,2);
 assert.equal(combined.location,'Sede');
 assert.throws(()=>mergeDiaryAddition(combined,d,e,[],false));
 const [saved]=combined.entries;
 const a=file();
 saved.state='approved';
 const extra=mergeDiaryAddition(combined,d,e,[a],true);
 assert.equal(extra.entries[0].state,'approved');
 assert.equal(mergeDiaryAddition(extra,d,e,[a],true),extra);
 const [entry]=addEntry(d,{...linked,quantity:35}).entries;
 assert.throws(()=>validateData(mergeDiaryAddition(other,d,entry,[],false)),/superior/);
 assert.throws(()=>mergeDiaryAddition({...d,sections:[{...area,unit:'m'}]},d,entry,[],false),/mudou/);
});
