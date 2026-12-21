import {validateManilhas} from './manilhas.js';
import {checkExecutionDate,standaloneRecord,validateStandalone} from './diary.js';
import {resolveCRS} from './geoReference.js';
import {validateGeo} from './geoRecords.js';
import {validateVisionControls} from './visionControls.js';
import {validateOccurrences} from './occurrences.js';
import {validateOrthophoto} from './ortho.js';
import {validateDiaryAttachments} from './diaryFiles.js';
import {validateAreaEstimates} from './areaEstimateSchema.js';
import {validateWorkAreas} from './areaSchema.js';
import {validateSheets} from './sheets.js';
import {validateVdc} from './vdcCore.js';
import {validateSchedule} from './schedule.js';
export const disciplines = ['Drenagem','Terraplenagem','Pavimentação','Energia','Paisagismo','Água','Esgoto','Sinalização','Sistema viário','Urbanístico','Outros / multidisciplinar'];
export {units} from './units.js';
export const uid = () => crypto.randomUUID();
export const today = () => new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const money = n => Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
export const exactMoney = n => Number(n||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:2,maximumFractionDigits:2});
export const num = n => Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:2});
export const quantityText = n => Number(n||0).toLocaleString('pt-BR',{maximumFractionDigits:3});
export function numeric(value,label='Valor',positive=false){const n=Number(value);if(value===''||!Number.isFinite(n)||n<0||(positive&&n<=0)||n>1e12)throw Error(`${label}: informe um número ${positive?'maior que zero':'não negativo'}.`);return n;}
export function sectionMetrics(data,s){
 const entries=data.entries.filter(e=>e.sectionId===s.id&&e.state!=='rejected');
 const approved=entries.filter(e=>e.state==='approved').reduce((n,e)=>n+e.quantity,0);
 const reported=entries.reduce((n,e)=>n+e.quantity,0);
 const resources=data.resources.filter(r=>r.sectionId===s.id);
 const budget=resources.reduce((n,r)=>n+r.quantity*r.price,0);
 const remaining=resources.reduce((n,r)=>n+Math.max(0,r.quantity-r.used)*r.price,0);
 const expenses=data.expenses.filter(e=>e.sectionId===s.id);
 const actual=expenses.reduce((n,e)=>n+e.amount,0), paid=expenses.filter(e=>e.paid).reduce((n,e)=>n+e.amount,0);
 const pct=s.target?Math.min(100,approved/s.target*100):0;
 const status=s.blocked?'Bloqueado':approved>=s.target&&s.target>0?'Concluído':reported>0?'Em execução':'Previsto';
 return {approved,reported,pending:reported-approved,budget,remaining,actual,paid,payable:actual-paid,forecast:actual+remaining,pct,status,resources};
}
export function totals(data,sections=data.sections){return sections.reduce((t,s)=>{const m=sectionMetrics(data,s);for(const k of ['budget','remaining','actual','paid','payable','forecast'])t[k]+=m[k];t.weight+=m.budget;t.earned+=m.budget*m.pct/100;t.pending+=m.pending>0?1:0;t.active+=m.status==='Em execução'?1:0;t.blocked+=s.blocked?1:0;return t;},{budget:0,remaining:0,actual:0,paid:0,payable:0,forecast:0,weight:0,earned:0,pending:0,active:0,blocked:0});}
export function addEntry(data,input,id=uid(),geo){
 let entry;
 if(input.kind==='standalone')entry=standaloneRecord(input,today());
 else{
   const s=data.sections.find(s=>s.id===input.sectionId);
   if(!s)throw Error('Selecione um trecho válido.');
   if(s.needsQuantityReview)throw Error('Confira a quantidade e a unidade do trecho gerado antes de registrar execução.');
   const quantity=numeric(input.quantity,'Quantidade executada',true);
   const m=sectionMetrics(data,s);
   if(m.reported+quantity>s.target+1e-7)throw Error(`O registro ultrapassa o saldo de ${num(s.target-m.reported)} ${s.unit}. Revise a quantidade prevista primeiro.`);
   if(!input.note?.trim())throw Error('Descreva o serviço executado.');
   checkExecutionDate(input.date,today());
   entry={...input,quantity};
 }
 return {...data,entries:[{...entry,...(geo?{geo:validateGeo(geo)}:{}),id,state:'pending',createdAt:new Date().toISOString()},...data.entries]};
}
export function validateData(d){if(!d||d.schemaVersion!==1)throw Error('Arquivo de projeto incompatível.');for(const k of ['sections','resources','entries','expenses','files'])if(!Array.isArray(d[k]))throw Error(`Campo ${k} inválido.`);if(d.sections.length>1000||d.resources.length>10000||d.entries.length>10000||d.expenses.length>10000)throw Error('O arquivo excede o limite desta versão.');for(const key of ['resources','entries','expenses']){const seen=new Set();for(const item of d[key]){if(!item.id||seen.has(item.id))throw Error('Identificadores ausentes ou duplicados.');seen.add(item.id);for(const prop of ['quantity','price','used','stock','amount'])if(prop in item && typeof item[prop]!=='number' && !(key==='entries'&&item.kind==='standalone'&&item[prop]===null&&['quantity','amount'].includes(prop)))throw Error('Quantidades e valores devem ser números.');}}if(d.roads!==undefined){if(!Array.isArray(d.roads)||d.roads.length>3000)throw Error('Sistema viário inválido.');const roadIds=new Set();for(const r of d.roads){if(!r.id||roadIds.has(r.id)||typeof r.name!=='string'||!Array.isArray(r.points)||r.points.length<2||r.points.length>5000||r.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n))))throw Error('Eixo viário inválido.');roadIds.add(r.id);if(!Number.isInteger(r.level??0)||Math.abs(r.level??0)>20)throw Error('Nível viário inválido.');}}for(const k of ['cadDetails','lots'])if(d[k]!==undefined){if(!Array.isArray(d[k])||d[k].length>(k==='cadDetails'?12000:5000))throw Error('Elementos da planta inválidos.');for(const f of d[k])if(!f.id||!Array.isArray(f.points)||f.points.length<(k==='cadDetails'&&f.source?.sourceType==='structure'?1:2)||f.points.length>5000||f.points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n))))throw Error('Geometria de referência inválida.');}if(d.cadLayerRules!==undefined&&(!Array.isArray(d.cadLayerRules)||d.cadLayerRules.length>500||d.cadLayerRules.some(r=>!r||typeof r.layer!=='string'||!r.layer.trim()||!['roads','lots','reference','ignore'].includes(r.role))))throw Error('Classificações de camadas inválidas.');if(d.cadSources!==undefined&&!Array.isArray(d.cadSources))throw Error('Fontes CAD inválidas.');if(d.mapReference){const r=d.mapReference;if(!['unscaled','meters','geographic'].includes(r.coordinateMode)||!Number.isFinite(r.minX)||!Number.isFinite(r.minY)||!Number.isFinite(r.scale)||r.scale<=0||!Number.isFinite(r.ratio)||r.ratio<=0||(r.metersPerUnit!==null&&(!Number.isFinite(r.metersPerUnit)||r.metersPerUnit<=0)))throw Error('Referência espacial inválida.');}const ids=new Set();for(const s of d.sections){if(!s.id||ids.has(s.id)||!s.name?.trim())throw Error('Trechos sem identificação ou duplicados.');ids.add(s.id);if(typeof s.target!=='number')throw Error('Quantidade prevista deve ser numérica.');numeric(s.target,'Quantidade prevista',true);if(!Array.isArray(s.points)||s.points.some(p=>!Array.isArray(p)||p.length<2||p.some(n=>!Number.isFinite(n))))throw Error('Geometria inválida.');}for(const r of d.resources){if(!ids.has(r.sectionId))throw Error('Recurso sem trecho.');numeric(r.quantity);numeric(r.used);numeric(r.price);numeric(r.stock||0);}
const projection=d.mapReference?.fieldCrs;
if(projection!==undefined&&(typeof projection!=='string'||resolveCRS(projection)?.code!==projection))
  throw Error('Projeção de campo inválida.');
validateVisionControls(d);
validateManilhas(d.manilhas);
validateOccurrences(d);
validateOrthophoto(d.orthophoto);
const latest=today();
for(const e of d.entries){
 if(!['pending','approved','rejected'].includes(e.state))throw Error('Medição inválida.');
 validateGeo(e.geo);
 validateDiaryAttachments(e.attachments);
 if(e.archivedFiles!==undefined&&(!Array.isArray(e.archivedFiles)||e.archivedFiles.some(v=>typeof v!=='string')))
   throw Error('Referências de anexos inválidas.');
 if(e.kind==='standalone')validateStandalone(e,latest);
 else{
   if(!ids.has(e.sectionId))throw Error('Medição inválida.');
   numeric(e.quantity,'Medição',true);
 }
}
for(const e of d.expenses){if(!ids.has(e.sectionId))throw Error('Despesa sem trecho.');numeric(e.amount,'Despesa',true);}for(const s of d.sections)if(sectionMetrics(d,s).reported>s.target+1e-7)throw Error('Execução superior à quantidade prevista.');validateWorkAreas(d);validateAreaEstimates(d);validateVdc(d.vdc);validateSheets(d.sheets);return validateSchedule(d);}
export function emptyProject(name){return {schemaVersion:1,name,location:'',demo:false,roads:[],sections:[],resources:[],entries:[],expenses:[],files:[],lots:[],audit:[],extent:[0,0,1200,800]};}
export function insights(d){let list=[];for(const s of d.sections){const m=sectionMetrics(d,s);if(s.blocked)list.push({type:'danger',title:`Liberar ${s.name}`,body:s.blockReason||'Há uma restrição registrada.',sectionId:s.id});if(m.pending>0)list.push({type:'warning',title:`Conferir ${num(m.pending)} ${s.unit}`,body:`${s.name} tem execução aguardando aprovação.`,sectionId:s.id});const shortage=m.resources.filter(r=>r.category==='Material'&&r.quantity-r.used-r.stock>0);if(shortage.length)list.push({type:'warning',title:`Planejar compra • ${s.name}`,body:`${shortage.length} recurso(s) com saldo a comprar.`,sectionId:s.id});if(m.forecast>m.budget*1.01)list.push({type:'danger',title:`Revisar previsão • ${s.name}`,body:`Previsão ${money(m.forecast-m.budget)} acima do orçamento atual.`,sectionId:s.id});if(s.deadline&&s.deadline<today()&&m.pct<100)list.push({type:'danger',title:`Prazo vencido • ${s.name}`,body:`Verificar o cronograma e a produtividade.`,sectionId:s.id});}return list;}
export function download(name,content,type='application/json'){
 const blob=new Blob([content],{type});
 if(window.MannyAndroid?.saveFile){
   const reader=new FileReader();
   reader.onload=()=>window.MannyAndroid.saveFile(name,type.split(';')[0],reader.result.split(',')[1]);
   reader.onerror=()=>window.alert('Não foi possível preparar o arquivo. Tente de novo.');
   reader.readAsDataURL(blob);
   return;
 }
 const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
export function csvCell(v){let str=String(v??'');if(/^[=+@\-\t\r]/.test(str))str="'"+str;return '"'+str.replaceAll('"','""')+'"';}
