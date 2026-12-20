import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldSelection, sheetChoice, makeSheet, loadSheetBlob, updateLink, validateSheets, localScope} from '../src/sheets.js';
import {samplePDF} from '../src/sheetDemo.js';
import {serializeDiary, openDiary, detachDiaryFiles} from '../src/diary.js';
const pdf=()=>new File([samplePDF()],'Planta.pdf',{type:'application/pdf'});
const context=()=>{
 const owner=crypto.randomUUID(),project=crypto.randomUUID(),stored=new Map();
 const bucket={upload:async(k,blob)=>{stored.set(k,blob);return {error:null};},download:async k=>({data:stored.get(k)})};
 return {client:{storage:{from:()=>bucket}},owner,project};
};
test('Sem seleção ou com a obra vazia a prancha abre na página 1',()=>{
 const list=[{links:[],id:'P1'}];
 assert.deepEqual(sheetChoice([],fieldSelection([],null)),{matched:false,page:1,sheet:undefined});
 assert.deepEqual(sheetChoice(list,fieldSelection([],null)),{matched:false,page:1,sheet:list[0]});
});
test('Uma ordem mantém o serviço da disciplina correta e prioriza a página explicitamente escolhida',()=>{
 const svc={id:'T2',discipline:'Drenagem',source:{fileId:'pluvial'}};
 const a={id:'a',services:[{id:'T1'},svc]};
 const field=fieldSelection([a],'T2');
 assert.deepEqual([field.areaId,field.sectionId,field.fileId],['a','T2','pluvial']);
 const general={links:[],discipline:'Drenagem'},exact={fileId:'pluvial',links:[]};
 const target=updateLink({links:[]},'T2',25);
 const pick=sheetChoice([general,exact,target],field);
 assert.equal(pick.sheet,target);assert.equal(pick.page,25);
 assert.equal(sheetChoice([general,exact,{...target,archived:true}],field).sheet,exact);
 assert.equal(sheetChoice([general,updateLink(target,'T2',null)],field).sheet,general);
});
test('Uma prancha fica privada, preserva as notas no projeto e não leva arquivos a uma cópia de outra conta',async()=>{
 const c=context(),s=await makeSheet(c,pdf(),{sectionId:'D01',revision:' R1 '});
 assert.equal(s.revision,'R1');
 const note={id:'n',x:0.453,y:0.812,page:1,sectionId:'D01',label:'Conferir detalhe',date:new Date().toISOString(),author:'Teste'};
 s.marks=[note];validateSheets([s]);
 assert.throws(()=>validateSheets([{...s,marks:[{...note,y:-1}]}]));
 assert.throws(()=>validateSheets([{...s,calibrations:{1:{fileKey:'outra',page:1}}}]));
 assert.throws(()=>validateSheets([s,s]));
 assert.throws(()=>validateSheets([updateLink(s,'D01',0.5)]));
 const data=openDiary(serializeDiary({entries:[],sheets:[s]}));
 assert.equal(data.sheets[0].marks[0].label,note.label);assert.equal(detachDiaryFiles(data).sheets,undefined);
 assert.equal((await loadSheetBlob(c,localScope(c),s)).size,pdf().size);
 const other={...c,owner:crypto.randomUUID()};assert.notEqual(localScope(c),localScope(other));
 await assert.rejects(()=>loadSheetBlob(other,localScope(other),s));
});
test('Um PDF local dispensa envio, evita arquivos inválidos e mantém a identificação do escopo',async()=>{
 const s=await makeSheet({},pdf(),{local:true});
 assert.equal(s.file.path,undefined);assert.equal(localScope({}),'device');
 await assert.rejects(()=>makeSheet({},new File(['inválido'],'Falso.pdf'),{local:true}));
 await assert.rejects(()=>makeSheet(context(),{name:'A.pdf',size:11*1024*1024}));
 await assert.rejects(()=>makeSheet({},{name:'B.pdf',size:82*1024*1024},{local:true}));
});
