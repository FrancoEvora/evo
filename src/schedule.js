import {commitmentGoal,goalPercent} from './commitmentGoal.js';
import {serviceLabel} from './serviceLabel.js';
import {csvCell, quantityText as num, today, uid} from './model.js';

const EPS = 1e-7;
const utc = day => new Date(day + 'T00:00:00Z');
const validDay = day => typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
  Number.isFinite(+utc(day)) && utc(day).toISOString().slice(0, 10) === day;
export const shiftDay = (day, offset) => new Date(+utc(day) + offset * 86400000).toISOString().slice(0, 10);
export const dayCount = (start, end) => Math.round((utc(end) - utc(start)) / 86400000) + 1;
const overlaps = (a, b) => a.start <= b.end && b.start <= a.end;
const inRange = (date, row) => date >= row.start && date <= row.end;
const byDate = (a,b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.id.localeCompare(b.id);
const label = value => typeof value === 'string' && value.trim().length && value.length <= 200;
const positive = value => typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 1e12;

function weekDays(anchor) {
  const monday = shiftDay(anchor, -((utc(anchor).getUTCDay()+6)%7));
  return Array.from({length:7}, (_,i) => shiftDay(monday,i));
}

// One section has at most one commitment on a given day. Entries can then
// be attributed by execution date without double counting or manual links.
export function validateSchedule(data) {
  if (data.schedule === undefined) return data;
  if (!Array.isArray(data.schedule) || data.schedule.length > 10000) throw Error('Planejamento semanal inválido.');
  const sections = new Map(data.sections.map(s=>[s.id,s]));
  const ids = new Map(), last = new Map();
  for (const row of data.schedule) {
    if (!label(row?.id) || ids.has(row.id)) throw Error('Compromisso sem identificação ou duplicado.');
    const s = sections.get(row.sectionId);
    if (!s) throw Error('O serviço deste compromisso não existe.');
    if (!validDay(row.start) || !validDay(row.end) || row.start > row.end) throw Error('Confira as datas de início e fim.');
    if (!label(row.responsible)) throw Error('Informe quem responde pelo compromisso.');
    if (!positive(row.quantity) || row.quantity > s.target + EPS) throw Error('A meta deve ser positiva e não ultrapassar a quantidade do serviço.');
    if (!label(row.unit) || row.unit !== s.unit) throw Error('A unidade deve coincidir com a dos compromissos do serviço.');
    if (row.capacity != null && !positive(row.capacity)) throw Error('Informe uma capacidade diária positiva.');
    if (row.predecessorId != null && row.predecessorId !== '' && (!sections.has(row.predecessorId) || row.predecessorId === s.id))
      throw Error('Selecione outro serviço como pré-requisito.');
    if (row.blocked != null && typeof row.blocked !== 'boolean') throw Error('Impedimento inválido.');
    for (const field of ['reason','note']) {
      if (row[field] != null && (typeof row[field] !== 'string' || row[field].length > 1000)) throw Error('Revise o motivo ou a observação.');
    }
    if (row.blocked && !row.reason?.trim()) throw Error('Descreva o impedimento.');
    ids.set(row.id, row);
  }
  for (const row of [...data.schedule].sort(byDate)) {
    if (row.start <= last.get(row.sectionId)) throw Error('Já existe compromisso para este serviço em uma das datas. Ajuste o intervalo.');
    last.set(row.sectionId, row.end);
    if (row.originId!=null && row.originId!=='') {
      const origin = ids.get(row.originId);
      if (origin?.sectionId !== row.sectionId || origin.end >= row.start || !row.note?.trim())
        throw Error('Confira a origem, o período e o motivo da reprogramação.');
    }
  }
  return data;
}

function indexBySection(items) {
  const index = new Map();
  for (const item of items) {
    if (!index.has(item.sectionId)) index.set(item.sectionId, []);
    index.get(item.sectionId).push(item);
  }
  return index;
}

function measure(entries, range) {
  let approved = 0, pending = 0;
  for (const e of entries) {
    if (range && !inRange(e.date,range)) continue;
    if (e.state === 'approved') approved += e.quantity;
    if (e.state === 'pending') pending += e.quantity;
  }
  return {approved, pending, reported: approved + pending};
}

function productivity(entries, approved) {
  const days = new Set(entries.filter(e=>e.state==='approved').map(e=>e.date)).size;
  return {measuredDays:days,average:days ? approved/days : null};
}

// A future period cannot have entries at this cut-off. Only today's
// commitment may require a second pass through the section's records.
function toReserve(row, entries, asOf) {
  return row.start>asOf ? row.quantity : Math.max(0,row.quantity-measure(entries,row).reported);
}

function context(data, asOf) {
  const entries = indexBySection(data.entries.filter(e=>e.date<=asOf && e.state !== 'rejected'));
  const resources = indexBySection(data.resources);
  const plans = indexBySection(data.schedule || []);
  const sections = new Map(data.sections.map(s=>[s.id,s]));
  const balances = new Map(), prior = new Map(), transferred = new Map();
  for (const row of data.schedule||[]) {
    if (row.originId) transferred.set(row.originId,(transferred.get(row.originId)||0)+row.quantity);
  }
  for (const section of data.sections) {
    const records = entries.get(section.id) || [];
    const m = measure(records);
    let reserved = 0;
    for (const row of (plans.get(section.id)||[]).filter(r=>r.end>=asOf).sort(byDate)) {
      prior.set(row.id,reserved);
      reserved += toReserve(row,records,asOf);
    }
    balances.set(section.id, {...m,...productivity(records,m.approved),reserved,remaining: Math.max(0, section.target-m.reported)});
  }
  return {entries, resources, sections, balances, prior, transferred, asOf};
}

function describe(ctx, row) {
  const section = ctx.sections.get(row.sectionId);
  const balance = ctx.balances.get(section.id);
  const predecessor = ctx.sections.get(row.predecessorId);
  const waiting = !!predecessor && ctx.balances.get(predecessor.id).approved + EPS < predecessor.target;
  const {approved, pending, reported} = measure(ctx.entries.get(section.id)||[], row);
  const complete = approved + EPS >= row.quantity;
  const remaining = Math.max(0, row.quantity - reported);
  const daysLeft = Math.max(0, dayCount(row.start > ctx.asOf ? row.start : ctx.asOf, row.end));
  const reasons = [
    row.blocked && row.reason,
    section.blocked && (section.blockReason || (section.areaId?'Serviço bloqueado':'Trecho bloqueado')),
    section.needsQuantityReview && (section.areaId?'Quantitativo do serviço em conferência':'Quantitativo do trecho em conferência'),
    waiting && 'Aguarda a conclusão de ' + serviceLabel(predecessor)
  ].filter(Boolean);
  const resources = ctx.resources.get(section.id)||[];
  const materials = resources.filter(r=>r.category==='Material' && r.unit && r.unit!=='verba').map(r=>{
    // Proportional estimate only. Don't promise the same stock twice or
    // silently treat an unknown balance as zero.
    const factor = r.quantity/section.target;
    const reservedStock = (ctx.prior.get(row.id)||0)*factor;
    const demand = daysLeft ? remaining*factor : 0;
    const available = Number.isFinite(r.stock) ? Math.max(0,r.stock-reservedStock) : null;
    const missing = available==null ? null : Math.max(0,demand-available);
    const checkBudget = daysLeft>0 && remaining>EPS && (!factor || r.quantity-r.used+EPS<reservedStock+demand);
    return {...r,demand,reservedStock,available,missing,checkBudget};
  });
  const transferred = ctx.transferred.get(row.id)||0;
  const transferable = Math.max(0,Math.min(remaining-transferred,balance.remaining-balance.reserved));
  const available = balance.remaining - balance.reserved;
  const pace = daysLeft ? remaining / daysLeft : null;
  return {...row,section,approved,pending,complete,remaining,predecessor,waiting,materials,resources,balance,transferred,transferable,
    blocked: !complete && reasons.length>0, reason: reasons.join(' · '),
    late: !complete && row.end<ctx.asOf, dueToday: !complete && row.end===ctx.asOf,
    daysLeft,pace,overCapacity: !!row.capacity && pace>row.capacity+EPS,
    overBooked: remaining>EPS && daysLeft>0 && available < -EPS,
    shortage: materials.some(r=>r.missing>EPS),
    afterDeadline: !!section.deadline && row.end>section.deadline};
}

export function weeklySchedule(data, asOf=today(), weekOf=asOf) {
  const days = weekDays(weekOf), start = days[0], end = days[6];
  const ctx = context(data, asOf);
  const rows = (data.schedule||[]).filter(r=>overlaps(r,{start,end})).sort(byDate).map(r=>describe(ctx,r));
  return {start,end,days,rows,...scheduleSummary(rows,asOf,end)};
}

// Reuse exactly the same PPC cut-off when the agenda has active filters.
export function scheduleSummary(rows, asOf, end) {
  const count = key=>rows.filter(r=>r[key]).length;
  // Multi-week commitments are evaluated once, in the week of their due date.
  const closed = rows.filter(r=>r.end<asOf && r.end<=end);
  const met = closed.filter(r=>r.complete).length;
  return {total:rows.length,completed:count('complete'),blocked:count('blocked'),
    late:count('late'),dueToday:count('dueToday'),closed:closed.length,met,
    ppc:closed.length ? Math.round(100*met/closed.length) : null};
}

export function scheduleAllowance(data, plan, asOf=today()) {
  const section = data.sections.find(s=>s.id===plan.sectionId);
  if (!section) return null;
  const others = (data.schedule||[]).filter(p=>p.id!==plan.id && p.end>=asOf);
  const entries = data.entries.filter(e=>e.sectionId===section.id && e.date<=asOf);
  const m = measure(entries);
  const period = measure(entries,plan);
  const remaining = Math.max(0,section.target-m.reported);
  const reserved = others.filter(p=>p.sectionId===section.id).reduce((sum,p)=>sum+toReserve(p,entries,asOf),0);
  const overlap = others.find(p=>p.sectionId===section.id && overlaps(p,plan));
  const shared = others.find(p=>overlaps(p,plan) && p.responsible.toLowerCase()===plan.responsible?.toLowerCase().trim());
  const free = Math.max(0,remaining-reserved);
  let maximum = Math.min(section.target,free+period.reported);
  if (plan.originId) {
    const origin = data.schedule?.find(p=>p.id===plan.originId);
    const assigned = (data.schedule||[]).filter(p=>p.originId===plan.originId && p.id!==plan.id).reduce((n,p)=>n+p.quantity,0);
    if (origin) maximum = Math.min(maximum,Math.max(0,origin.quantity-measure(entries,origin).reported-assigned));
  }
  return {section,...m,...productivity(entries,m.approved),remaining,reserved,period,overlap,shared,free,maximum};
}

function checkDependency(data, plan, asOf) {
  if (!plan.predecessorId) return;
  const links = indexBySection(data.schedule.filter(p=>p.end>=asOf && p.predecessorId));
  const ctx = context(data,asOf);
  const seen = new Set(), queue = [plan.predecessorId];
  while (queue.length) {
    const id = queue.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    if (ctx.balances.get(id).approved+EPS>=ctx.sections.get(id).target) continue;
    if (id===plan.sectionId) throw Error('Esse pré-requisito cria uma dependência circular.');
    for (const next of links.get(id)||[]) queue.push(next.predecessorId);
  }
}

export function saveCommitment(data, input, asOf=today()) {
  const rows = data.schedule || [];
  const previous = input.id && rows.find(row=>row.id===input.id);
  if (input.id && !previous) throw Error('Este compromisso não existe mais. Reabra a programação.');
  const allowance = scheduleAllowance(data,input,asOf);
  if (!allowance || (previous && previous.sectionId!==input.sectionId)) throw Error('Selecione um serviço válido.');
  const {section,maximum} = allowance;
  if (section.needsQuantityReview) throw Error('Confira o quantitativo e a unidade do serviço antes de planejar.');
  const goal=commitmentGoal(input,section.target);
  if(goal.error)throw Error(goal.error);
  const row = {
    id:previous?.id||uid(), sectionId:section.id, unit:section.unit,
    quantity:goal.quantity, start:input.start, end:input.end,
    responsible:input.responsible?.trim(), capacity:input.capacity==null || input.capacity==='' ? null : Number(input.capacity),
    predecessorId:input.predecessorId||'', blocked:!!input.blocked, reason:input.blocked?input.reason?.trim():'',
    note:input.note?.trim()||'', originId:previous?.originId||input.originId||''
  };
  const next = {...data,schedule:[...rows.filter(r=>r.id!==row.id),row]};
  validateSchedule(next);
  if (row.end<asOf || previous?.end<asOf) throw Error('Para períodos encerrados, reprograme o saldo em uma nova data.');
  if (previous) {
    const changed = previous.start!==row.start || previous.end!==row.end || previous.quantity!==row.quantity;
    if (changed && data.entries.some(e=>e.sectionId===section.id && e.state!=='rejected' && inRange(e.date,previous)))
      throw Error('Já há produção neste período. Preserve a meta e reprograme o saldo.');
  }
  if (row.quantity>maximum+EPS && !(previous && row.quantity===previous.quantity && row.start===previous.start && row.end===previous.end))
    throw Error('A meta ultrapassa o saldo disponível de '+num(maximum)+' '+row.unit+' ('+goalPercent(maximum,section.target)+' do serviço).');
  checkDependency(next,row,asOf);
  return next;
}

export function removeCommitment(data, id, asOf=today()) {
  const plan = data.schedule?.find(p=>p.id===id);
  if (!plan || plan.end<asOf || data.entries.some(e=>e.sectionId===plan.sectionId && e.state!=='rejected' && inRange(e.date,plan)))
    throw Error('Este compromisso já tem produção ou o período está encerrado.');
  return validateSchedule({...data,schedule:data.schedule.filter(p=>p.id!==id)});
}

export function scheduleCSV(rows, areasBySection) {
  const hasServices = rows.some(r=>r.section.areaId);
  const columns = [...(areasBySection?['Código do trecho']:[]),'Trecho','Rua ou setor','Disciplina',...(hasServices?['Serviço']:[]),'Responsável','Início','Fim','Unidade','Meta','Meta (% do serviço)','Aprovado','A conferir','Falta executar','Capacidade por dia','Ritmo necessário por dia','Atrasado','Impedimento','Pré-requisito','Material com déficit estimado','Observação'];
  return '\uFEFF'+[columns,...rows.map(r=>[
    ...(areasBySection?[areasBySection.get(r.sectionId)?.code||'']:[]),r.section.name,r.section.street,r.section.discipline,...(hasServices?[r.section.service||'']:[]),r.responsible,r.start,r.end,r.unit,
    num(r.quantity),goalPercent(r.quantity,r.section.target),num(r.approved),num(r.pending),num(r.remaining),r.capacity?num(r.capacity):'',r.pace!=null?num(r.pace):'',
    r.late?'Sim':'Não',r.reason,serviceLabel(r.predecessor),
    r.materials.filter(m=>m.missing>EPS).map(m=>m.name+' ('+num(m.missing)+' '+m.unit+')').join(', '),r.note
  ])].map(row=>row.map(csvCell).join(';')).join('\r\n');
}

export function seedSchedule(data, asOf=today()) {
  if (!data.demo || data.schedule!==undefined) return data;
  const days = weekDays(asOf);
  const fresh = data.audit?.length===1 && data.audit[0].id==='initial';
  const demoDates = {a0:days[0],p0:asOf<days[2]?asOf:days[2],a1:days[0],a5:asOf<days[3]?asOf:days[3]};
  const entries = data.entries.map(e=>{
    const date = fresh && demoDates[e.id];
    if (!date) return e;
    return {...e,date,createdAt:date+'T12:00:00Z',...(e.reviewedAt && {reviewedAt:date+'T12:30:00Z'})};
  });
  const schedule = [];
  const base = {...data,entries,schedule};
  for (const [sectionId,a,b,goal,capacity,predecessorId=''] of [
    ['D02',0,0,110,110],['D01',0,2,90,30],['E01',0,3,120,30],['D03',2,4,75,25,'D02'],
    ['P02',3,5,450,150],['P01',3,5,500,180,'D01'],['L01',4,6,300,100]
  ]) {
    const section = data.sections.find(s=>s.id===sectionId);
    if (!section?.unit || !section.responsible || section.needsQuantityReview) continue;
    const input = {id:'week-'+sectionId,sectionId,start:days[a],end:days[b],responsible:section.responsible,unit:section.unit,capacity};
    const quantity = Math.min(goal,scheduleAllowance(base,input,asOf).maximum);
    if (quantity<=EPS) continue;
    schedule.push({...input,quantity,predecessorId:data.sections.some(s=>s.id===predecessorId)?predecessorId:''});
  }
  return base;
}
