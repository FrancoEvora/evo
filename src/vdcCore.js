import {validateScenarios} from './vdcPlan.js';
import {validateModel} from './vdcModel.js';
import {validateCash} from './vdcCash.js';
import {validateRecords} from './vdcRecords.js';
import {validAreaDate} from './areaSchema.js';

const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const text=(x,max=300)=>typeof x==='string'&&!!x.trim()&&x.length<=max;
const num=x=>Number.isFinite(x)&&x>=0;
const days=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
const stringKeys=['code','name','areaId','sectionId','service','unit','discipline','responsible','fileId','release'];
const dateKeys=['earlyStart','earlyEnd','lateStart','lateEnd'];
const numeric=['target','remaining','approved','actualPct','baseCost','crewCost','idleDays','idleCost','mobilization','crews','productivity','dailyCost','idleRate','float'];
function snapshot(row){
  const out={id:row.id,start:row.start,end:row.end,duration:row.duration,
    cost:row.cost,remainingCost:row.remainingCost,predecessors:[...row.predecessors]};
  for(const key of [...stringKeys,...dateKeys,...numeric])if(row[key]!=null)out[key]=row[key];
  for(const key of ['critical','completed','sharedBudget','partial','blocked','estimated'])out[key]=!!row[key];
  return out;
}
function checkBase(b){
  if(!plain(b)||!text(b.id)||!text(b.name)||!text(b.author,500)||!validAreaDate(b.asOf)
    ||typeof b.approvedAt!=='string'||!Number.isFinite(Date.parse(b.approvedAt))||
    !validAreaDate(b.start)||!validAreaDate(b.end)||!num(b.cost)||!num(b.duration)||!Number.isInteger(b.duration)||b.start>b.end||!num(b.remainingCost)||
    !Array.isArray(b.rows)||!b.rows.length||b.rows.length>4000||
    typeof b.scenarioId!=='string'||typeof b.note!=='string'||b.note.length>1200)throw Error('Linha de base VDC inválida.');
  const ids=new Set();
  for(const r of b.rows){
    if(!plain(r)||!text(r.id)||ids.has(r.id)||!validAreaDate(r.start)||!validAreaDate(r.end)||
      !num(r.duration)||!Number.isInteger(r.duration)||r.start>r.end||!num(r.cost)||!num(r.remainingCost)||!Array.isArray(r.predecessors)||
      r.predecessors.some(id=>!text(id))||stringKeys.some(k=>r[k]!=null&&typeof r[k]!=='string')||
      dateKeys.some(k=>r[k]!=null&&!validAreaDate(r[k]))||numeric.some(k=>r[k]!=null&&!Number.isFinite(r[k])))throw Error('Atividade inválida na linha de base.');
    ids.add(r.id);
  }
  if(b.rows.some(r=>r.predecessors.some(key=>key===r.id||!ids.has(key))))throw Error('Vínculo inválido na linha de base.');
}
export function validateVdc(value){
  if(value===undefined)return;
  if(!plain(value))throw Error('Configuração VDC inválida.');
  validateScenarios(value.scenarios);
  validateCash(value.cash);
  validateRecords(value.records);
  validateModel(value.model);
  if(value.baseline!==undefined)checkBase(value.baseline);
  if(value.history!==undefined){
    if(!Array.isArray(value.history))throw Error('Histórico de linhas de base inválido.');
    value.history.forEach(checkBase);
    const versions=[value.baseline,...value.history].filter(Boolean);
    if(new Set(versions.map(v=>v.id)).size!==versions.length)throw Error('Linha de base repetida.');
  }
  const goals=value.goals;
  if(goals!==undefined&&(!plain(goals)||(goals.deadline&&!validAreaDate(goals.deadline))||
    ['budget','crews'].some(k=>goals[k]!=null&&(!num(goals[k])||goals[k]>1e12))||
    (goals.crews!=null&&(!Number.isInteger(goals.crews)||goals.crews<1))))throw Error('Confira os limites de prazo, orçamento e equipes.');
}
export function adoptBaseline(data,plan,scenario,{author,note='',name,revision}){
  if(!plan?.rows?.length||plan.invalid)throw Error('Resolva o plano antes de aprovar a linha de base.');
  const prev=data.vdc||{};
  const baseline={id:crypto.randomUUID(),approvedAt:new Date().toISOString(),author,
    revision:revision??null,asOf:plan.asOf,scenarioId:scenario?.id||'',name:name.trim(),note:note.trim(),start:plan.start,end:plan.end,
    cost:plan.cost,remainingCost:plan.remainingCost,partial:!!plan.partial,duration:plan.duration,
    rows:plan.rows.map(snapshot)};
  checkBase(baseline);
  const history=prev.baseline?[prev.baseline,...(prev.history||[])]:prev.history||[];
  return {...data,vdc:{...prev,baseline,history}};
}
// An approved baseline remains a reference even when the associated activity
// is later removed, renamed, repriced or split by the planner.
export function compareBase(plan,baseline){
  const saved=new Map(baseline.rows.map(r=>[r.id,r]));
  const rows=plan.rows.map(r=>{
    const was=saved.get(r.id); saved.delete(r.id);
    return {row:r,was,difference:was?days(was.end,r.end):null,cost:r.cost-(was?.cost||0)};
  });
  for(const was of saved.values())rows.push({row:null,was,difference:null,cost:-was.cost});
  return {days:days(baseline.end,plan.end),cost:plan.cost-baseline.cost,
    added:rows.filter(r=>!r.was).length,removed:saved.size,rows};
}
