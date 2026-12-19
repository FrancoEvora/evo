import {validAreaDate,areaRows} from './areaSchema.js';
import {today,uid} from './model.js';
import {validateScenarios,buildVdcPlan} from './vdcPlan.js';

// One observation per service and measured day. Multiple crews or entries on the
// same day do not create fictitious extra working days. Costs are incurred, not paid.
export function productionHistory(data,asOf=today()){
  const facts=new Map();
  for(const a of areaRows(data))for(const s of a.services){
    facts.set(s.id,{id:s.id,code:a.code,service:s.service||s.name,area:a.name,team:s.responsible,
      unit:s.unit,discipline:s.discipline||'',dates:new Set(),teams:new Set(),amount:0,cost:null,
      approvedDays:0,progress:s.target,resources:[],manual:s.needsQuantityReview});
  }
  for(const e of data.entries){
    const f=facts.get(e.sectionId);
    if(!f||f.manual||!validAreaDate(e.date)||e.date>asOf||e.state!=='approved'||e.kind==='standalone'||!(e.quantity>0))continue;
    f.dates.add(e.date);f.amount+=e.quantity;
    if(e.team)f.teams.add(e.team);
  }
  for(const e of data.expenses){
    const f=facts.get(e.sectionId);
    if(!f||!validAreaDate(e.date)||e.date>asOf)continue;
    f.cost=(f.cost||0)+e.amount;
  }
  for(const e of data.resources){
    const f=facts.get(e.sectionId);
    if(f?.amount&&e.used>0)f.resources.push({name:e.name,unit:e.unit,used:e.used,rate:e.used/f.amount});
  }
  return [...facts.values()].filter(r=>r.amount>0).map(({dates,teams,...r})=>({
    ...r,team:teams.size?[...teams].join(', '):r.team,approvedDays:dates.size,rate:r.amount/dates.size,
    unitCost:r.cost==null?null:r.cost/r.amount,last:[...dates].sort().at(-1)}));
}
export function benchmarkScenario(data,scenario,target,fact,name,includePrice){
  if(!fact||target.completed||!target.sectionId||target.unit!==fact.unit||target.discipline!==fact.discipline)
    throw Error('Escolha um serviço em aberto da mesma disciplina e unidade.');
  if(data.vdc?.scenarios?.some(s=>s.name.trim().toLocaleLowerCase('pt-BR')===name.trim().toLocaleLowerCase('pt-BR')))
    throw Error('Já existe um cenário com esse nome. Escolha outro.');
  const overrides={...scenario?.overrides},entry={...overrides[target.id]};
  // Measured throughput belongs to the whole site team. Do not silently
  // multiply it by the number of crews from a different scenario.
  delete entry.duration;entry.productivity=fact.rate;entry.crews=1;
  if(includePrice){
    if(!(fact.unitCost>0&&target.target>0))throw Error('Sem despesas por unidade para este serviço.');
    entry.cost=Math.round(target.target*fact.unitCost*100)/100;
  }
  const draft={id:uid(),name:name.trim(),overrides:{...overrides,[target.id]:entry},...(scenario?.start?{start:scenario.start}:{})};
  const scenarios=[...(data.vdc?.scenarios||[]),draft];
  validateScenarios(scenarios);
  buildVdcPlan(data,draft);
  return {draft,next:{...data,vdc:{...data.vdc,scenarios}}};
}
