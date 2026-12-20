import {validateDiaryAttachments,prepareDiaryFile,retrieveDiaryFile,uploadDiaryFiles} from './diaryFiles.js';
import {validateSheetCalibration} from './sheetGeo.js';
import {serviceOrigin} from './areaDrawings.js';

const str=(s,max=240)=>typeof s==='string'&&s.length<=max;
const page=n=>Number.isInteger(n)&&n>=1&&n<=100000;
const id=s=>str(s)&&s.trim().length>0&&!['constructor','prototype','__proto__'].includes(s);
const validXY=m=>[m.x,m.y].every(x=>Number.isFinite(x)&&x>=0&&x<=1);

export function validateSheets(list){
 if(list===undefined)return;
 if(!Array.isArray(list)||list.length>500)throw Error('Use até 500 pranchas por obra.');
 const ids=new Set();
 for(const s of list){
   if(!s||!id(s.id)||ids.has(s.id)||!str(s.revision,48)||!str(s.discipline,120)||!str(s.fileId)||
      !Array.isArray(s.marks)||s.marks.length>2000||!Array.isArray(s.links)||s.links.length>2000||
      (s.archived!=null&&typeof s.archived!=='boolean'))throw Error('Cadastro de prancha inválido.');
   ids.add(s.id);
   validateDiaryAttachments([s.file]);
   if(s.file.mime!=='application/pdf'||s.id!==s.file.id)throw Error('Confira o PDF da prancha.');
   if(!s.calibrations||typeof s.calibrations!=='object'||Array.isArray(s.calibrations))throw Error('Referências da prancha inválidas.');
   for(const [n,v] of Object.entries(s.calibrations)){
     if(!page(+n)||String(+n)!==n||!v||v.page!==+n||v.fileKey!==s.id)throw Error('Calibração de outra folha ou revisão.');
     validateSheetCalibration(v);
   }
   const seen=new Set();
   for(const m of s.marks){
     if(!m||!id(m.id)||seen.has(m.id)||!page(m.page)||!validXY(m)||!str(m.label,240)||!m.label.trim()||!str(m.sectionId)||!str(m.author,500)||!str(m.date,36))throw Error('Anotação inválida na prancha.');
     seen.add(m.id);
   }
   const linked=new Set();
   for(const l of s.links){
     if(!l||!id(l.sectionId)||linked.has(l.sectionId)||!page(l.page))throw Error('Vínculo com o serviço inválido.');
     linked.add(l.sectionId);
   }
 }
}

export function fieldSelection(areas,selected,fileOverride){
 const area=areas.find(a=>a.services.some(s=>s.id===selected))||areas.find(a=>a.id===selected);
 const service=area?.services.find(s=>s.id===selected)||area?.services[0];
 const fileId=fileOverride??(serviceOrigin(area,service)?.fileId||service?.source?.fileId||'');
 return {sectionId:service?.id||'',areaId:area?.id||'',fileId,area,service};
}
export function sheetChoice(list,{sectionId,fileId,service}={}){
 const eligible=list.filter(s=>!s.archived);
 const linked=sectionId?eligible.find(s=>s.links.some(l=>l.sectionId===sectionId)):undefined;
 const byFile=fileId&&eligible.find(s=>s.fileId===fileId);
 const byKind=service?.discipline&&eligible.find(s=>s.discipline===service.discipline&&!s.fileId);
 const found=linked||byFile||byKind;
 return {sheet:found||eligible[0],matched:!!found,page:linked?.links.find(l=>l.sectionId===sectionId)?.page||1};
}
export function updateLink(s,sectionId,n){
 if(!sectionId)return s;
 return {...s,links:[...s.links.filter(r=>r.sectionId!==sectionId),...(n?[{sectionId,page:n}]:[])]};
}
export function localScope(context){
 return context.project&&context.owner?'project/'+context.owner+'/'+context.project:'device';
}

const dbName='manny-sheets-1';
async function dbOp(method,key,value){
 if(!globalThis.indexedDB)throw Error('O armazenamento offline está desativado neste aparelho.');
 const db=await new Promise((resolve,reject)=>{
   const req=indexedDB.open(dbName,1);
   req.onupgradeneeded=()=>req.result.createObjectStore('copies');
   req.onsuccess=()=>resolve(req.result);
   req.onerror=()=>reject(Error('Armazenamento local indisponível.'));
 });
 try{return await new Promise((resolve,reject)=>{
   const tx=db.transaction('copies',method==='get'||method==='list'?'readonly':'readwrite');
   const t=tx.objectStore('copies');
   const r=method==='put'?t.put(value,key):method==='list'?t.getAllKeys():t[method](key);
   tx.oncomplete=()=>resolve(r.result);
   tx.onabort=()=>reject(Error('Não foi possível atualizar a cópia local. Confira o espaço no aparelho.'));
 });}finally{db.close();}
}
export function storageKey(scope,id){return scope+'/'+id;}
export const removeCopy=(scope,id)=>dbOp('delete',storageKey(scope,id));
export const readCopy=(scope,id)=>dbOp('get',storageKey(scope,id));
export async function listCopies(scope){
 const prefix=scope+'/';
 return (await dbOp('list')).filter(k=>k.startsWith(prefix)).map(k=>k.slice(prefix.length));
}
export async function saveCopy(scope,s,blob,projectName){
 return dbOp('put',storageKey(scope,s.id),{s,blob,scope,projectName});
}
export async function makeSheet(context,file,{revision='',discipline='',fileId='',sectionId='',local=false}){
 if(!file||!file.name.toLowerCase().endsWith('.pdf')||file.size<6)throw Error('Selecione um PDF válido.');
 if(file.size>80*1024*1024)throw Error('Use um PDF local de até 80 MB.');
 if(!local&&file.size>10*1024*1024)throw Error('Use “Somente neste aparelho” para PDFs acima de 10 MB.');
 const first=await file.slice(0,8).text(),last=await file.slice(-1024).text();
 if(!first.startsWith('%PDF-')||!last.includes('%%EOF'))throw Error('O PDF está incompleto ou não é reconhecido.');
 const attachment=local?{id:crypto.randomUUID(),name:file.name,size:file.size,mime:'application/pdf'}:
    (await uploadDiaryFiles(context,[{file,kind:'Documento'}]))[0];
 return updateLink({id:attachment.id,file:attachment,revision:revision.trim(),discipline,fileId,local,
  links:[],marks:[],calibrations:{}},sectionId,1);
}
export async function loadSheetBlob(context,scope,s){
 let row;
 try{row=await readCopy(scope,s.id);}catch(e){if(s.local)throw e;}
 if(row?.scope===scope&&row.s.id===s.id&&row.blob?.size===s.file.size){
   if(s.local)return row.blob;
   const check=await prepareDiaryFile(new File([row.blob],s.file.name,{type:'application/pdf'}));
   if(check.sha256===s.file.sha256&&s.file.path===context.owner+'/'+context.project+'/diary/'+s.id+'.pdf')return row.blob;
 }
 if(s.local)throw Error('O arquivo local não está disponível. Selecione o PDF novamente.');
 return retrieveDiaryFile(context,s.file);
}
