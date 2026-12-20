// Only the reviewed, selected services become commitments. Never edit a
// period which has started or consume production already in the diary.
import {areaRows,validAreaDate} from './areaSchema.js';
import {setAreaDates} from './areaPlan.js';
import {commitmentGoal} from './commitmentGoal.js';
import {quantityText,today} from './model.js';
import {dayCount,saveCommitment,scheduleAllowance,shiftDay} from './schedule.js';
import {buildVdcPlan} from './vdcPlan.js';

const EPS=1e-7;
const normal=s=>s?.trim().toLocaleLowerCase('pt-BR');
const changed=(p,q)=>!p||p.start!==q.start||p.end!==q.end||Math.abs(p.quantity-q.quantity)>EPS||
  p.responsible!==q.responsible||(p.capacity??null)!==q.capacity||(p.predecessorId||'')!==q.predecessorId;

export function publicationOptions(data,scenarioId,asOf=today()){
  const scenario=data.vdc?.scenarios?.find(s=>s.id===scenarioId);
  if(!scenario)throw Error('Selecione um cenário salvo antes de aplicar.');
  const plan=buildVdcPlan(data,scenario,asOf);
  const areas=new Map(areaRows(data).map(a=>[a.id,a]));
  const byId=new Map(plan.rows.map(r=>[r.id,r]));
  const rows=plan.rows.filter(r=>!r.completed).map(r=>{
    const area=areas.get(r.areaId);
    const id=r.sectionId;
    const blocked=lock=>({row:r,area,lock});
    if(!id)return blocked('Vincule um serviço ao trecho em Quantitativos.');
    if(!r.target)return blocked('Confira a quantidade do serviço em Quantitativos.');
    if(r.blocked)return blocked('Resolva o impedimento antes de programar.');
    const open=(data.schedule||[]).filter(c=>c.sectionId===id&&c.end>=asOf);
    const active=open.find(c=>c.start<=asOf);
    const future=open.filter(c=>c.start>asOf),previous=future[0];
    if(open.some(c=>c.blocked))return blocked('Há uma ordem com impedimento. Confira o planejamento.');
    if(future.length>1||previous?.originId||(previous&&open.some(c=>c.originId===previous.id)))
      return blocked('Preservadas as ordens parceladas ou reprogramadas. Edite-as no planejamento.');
    const pending=r.predecessors.filter(k=>!byId.get(k)?.completed);
    if(pending.length>1||pending.some(k=>!byId.get(k)?.sectionId))
      return blocked('A ordem aceita um pré-requisito. Revise os vínculos ou aguarde a conclusão dos anteriores.');
    const predecessorId=pending[0]||r.predecessors.find(k=>byId.get(k)?.sectionId)||'';
    const recordedToday=data.entries.some(e=>e.sectionId===id&&e.state!=='rejected'&&e.date===asOf);
    const protect=active?.end||(recordedToday?asOf:'');
    if(protect==='9999-12-31')return blocked('A ordem ativa já alcança o limite do calendário.');
    const earliest=protect?shiftDay(protect,1):asOf;
    const start=r.start<earliest?earliest:r.start;
    const end=r.end<start?start:r.end;
    const allowance=scheduleAllowance(data,{id:previous?.id,sectionId:id,start,end},asOf);
    const free=allowance?.free||0;
    if(free<EPS)return blocked('Saldo já medido ou reservado. A programação atual será mantida.');
    const override=scenario.overrides?.[id];
    // An inferred pace may already aggregate several crews. Never multiply
    // a saved daily capacity a second time when the scenario is reopened.
    const capacity=override?.productivity?override.productivity*r.crews:previous?.capacity??null;
    const quantity=Math.min(previous?.quantity||free,free);
    const assigned=previous?.responsible||r.responsible;
    const responsible=normal(assigned)==='a definir'?'':assigned.trim();
    const proposed={start,end,quantity,responsible,capacity,predecessorId};
    return {row:r,area,previous,active,earliest,free,proposed,adjusted:start!==r.start,
      predecessor:byId.get(predecessorId),oldPredecessor:byId.get(previous?.predecessorId),
      differs:changed(previous,proposed)};
  });
  // A protected period can push its successor beyond the simulated dates.
  // Suggest that shift in the editor, keeping the successor's duration.
  const items=new Map(rows.map(item=>[item.row.id,item]));
  for(const item of [...rows].sort((a,b)=>a.row.start.localeCompare(b.row.start))){
    const prior=items.get(item.proposed?.predecessorId)?.proposed;
    if(!prior||prior.end<item.proposed.start||prior.end>='9999-12-31')continue;
    const start=shiftDay(prior.end,1);
    const end=shiftDay(start,dayCount(item.proposed.start,item.proposed.end)-1);
    if(!validAreaDate(end))continue;
    Object.assign(item.proposed,{start,end});
    item.shifted=true;
    item.differs=changed(item.previous,item.proposed);
  }
  return {scenario,plan,rows};
}

function orderFor(item,edit,name){
  const {proposed,previous,row,free,earliest}=item;
  const {start=proposed.start,end=proposed.end,responsible=proposed.responsible}=edit;
  if(!validAreaDate(start)||!validAreaDate(end)||end<start||start<earliest)
    throw Error('Confira o intervalo e preserve os períodos já iniciados.');
  if(typeof responsible!=='string'||!normal(responsible)||normal(responsible)==='a definir')
    throw Error('Defina a equipe ou o responsável.');
  const goal=commitmentGoal({quantity:edit.quantity??proposed.quantity},row.target);
  if(goal.error)throw Error(goal.error);
  if(goal.quantity>free+EPS)throw Error('Saldo livre de '+quantityText(free)+' '+row.unit+'.');
  const commitment={...proposed,sectionId:row.sectionId,start,end,responsible:responsible.trim(),quantity:goal.quantity,
    id:previous?.id,note:previous?previous.note:('Cenário VDC · '+name+(row.crews>1?' · '+row.crews+' equipes previstas':''))};
  if(!changed(previous,commitment))throw Error('A ordem já está igual à proposta. Desmarque este serviço.');
  return commitment;
}

// Build an immutable preview once. The confirmation sends exactly these
// commitments in a single project revision, without saving partial batches.
export function previewPublication(data,scenarioId,edits,asOf=today()){
  const {scenario,plan,rows}=publicationOptions(data,scenarioId,asOf);
  if(!edits.length)throw Error('Marque ao menos um serviço.');
  const candidates=new Map(rows.map(item=>[item.row.id,item]));
  const selected=new Map(),changes=[],problems=[];
  for(const edit of edits){
    const item=candidates.get(edit.id);
    if(!item||selected.has(edit.id))throw Error('Serviço ausente, já concluído ou repetido. Reabra a prévia.');
    if(item.lock)throw Error(item.row.code+' · '+item.lock);
    try{
      const input=orderFor(item,edit,scenario.name);
      const change={...item,input,warnings:[]};
      selected.set(edit.id,change);changes.push(change);
    }catch(e){problems.push(item.row.code+' · '+e.message);}
  }
  if(problems.length)throw Error(problems.join(' '));

  // All replacements leave the old schedule together, to avoid counting an
  // obsolete predecessor when the alternative reverses two activities.
  const replacing=new Set(changes.map(c=>c.previous?.id).filter(Boolean));
  const keep=(data.schedule||[]).filter(c=>!replacing.has(c.id));
  let next={...data,schedule:keep};
  const events=[];
  function account(c,n){
    if(c.end<asOf)return;
    events.push([c.start<asOf?asOf:c.start,n]);
    if(c.end<'9999-12-31')events.push([shiftDay(c.end,1),-n]);
  }
  const dateChanges=new Map();
  for(const c of keep)account(c,1);
  for(const change of changes){
    const {input,row,previous,active,area,warnings,predecessor,free}=change;
    if(change.adjusted)warnings.push('Início ajustado para preservar a ordem ativa ou medição de hoje.');
    if(change.shifted)warnings.push('Proposta ajustada à entrega de '+predecessor.code+'.');
    if(row.pending>0)warnings.push(quantityText(row.pending)+' '+row.unit+' em conferência já foram descontados.');
    if(row.estimated)warnings.push('Duração sem produtividade informada. Confira as datas.');
    if(input.capacity&&input.quantity/dayCount(input.start,input.end)>input.capacity+EPS)warnings.push('Ritmo acima da capacidade diária.');
    if(input.end>row.deadline&&row.deadline)warnings.push('Entrega após a referência de prazo.');
    if(row.crews>1)warnings.push('O cenário prevê '+row.crews+' equipes. Confira a mobilização com o responsável.');
    if(row.resources.some(r=>r.shortage>EPS))warnings.push('Há material com saldo insuficiente no serviço.');
    if(input.quantity<free-EPS)warnings.push('Ficarão '+quantityText(free-input.quantity)+' '+row.unit+' sem programação.');
    if(previous?.predecessorId&&previous.predecessorId!==input.predecessorId)
      warnings.push('O pré-requisito anterior será substituído ou retirado.');
    if(predecessor&&!predecessor.completed){
      const prior=selected.get(predecessor.id);
      if(prior&&prior.input.end>=input.start)throw Error(row.code+' deve começar após a entrega de '+predecessor.code+'.');
      warnings.push('A ordem ficará impedida até a conclusão de '+predecessor.code+'.');
    }
    if(keep.some(c=>c.predecessorId===row.id&&c.end>=asOf&&c.start<=input.end))
      warnings.push('Há outra frente que depende deste serviço antes da nova entrega.');
    // Restore only this row, so saveCommitment can check its history and retain its ID.
    if(previous)next={...next,schedule:[...next.schedule,previous]};
    try{next=saveCommitment(next,input,asOf);}
    catch(e){throw Error(row.code+' · '+e.message);}
    account(input,row.crews);
    // One date belongs to the entire area. A shared or active area's date
    // cannot be silently reassigned by editing just one of its services.
    if(active)continue;
    if(area.services.length===1){
      if(area.date!==input.start)dateChanges.set(area.id,{area,date:input.start});
    }else if(!area.date){
      const ids=new Set(area.services.map(s=>s.id));
      const first=keep.filter(p=>ids.has(p.sectionId)&&p.end>=asOf).reduce((d,c)=>d<c.start?d:c.start,input.start);
      if(!dateChanges.has(area.id)||first<dateChanges.get(area.id).date)dateChanges.set(area.id,{area,date:first});
    }
  }
  // Shared crews are warnings for planners who can stagger shifts. The
  // schedule validator still rejects any overlap for a single service.
  for(const {input,warnings} of changes){
    if(next.schedule.some(p=>p.sectionId!==input.sectionId&&p.start<=input.end&&p.end>=input.start&&normal(p.responsible)===normal(input.responsible)))
      warnings.push('Responsável em mais de uma frente no período.');
  }
  let peak=0,total=0;
  for(const [,n] of events.sort(([a,x],[b,y])=>a.localeCompare(b)||x-y)){total+=n;peak=Math.max(peak,total);}
  const dates=[...dateChanges.values()];
  next=setAreaDates(next,dates);
  // A previously valid scenario can be applied only in part. Reject a
  // partial choice that would create a loop in the operating schedule.
  buildVdcPlan(next,undefined,asOf);
  const first=changes.reduce((a,b)=>a.input.start<=b.input.start?a:b);
  return {source:data,next,asOf,scenario,plan,dates,changes,first,peak,limit:data.vdc?.goals?.crews,
    created:changes.length-replacing.size,updated:replacing.size};
}

export function confirmPublication(review,current,day=today()){
  if(!review?.changes?.length||review.source!==current||review.asOf!==day)
    throw Error('A obra ou a data mudou. Feche e confira a prévia novamente.');
  return review.next;
}
