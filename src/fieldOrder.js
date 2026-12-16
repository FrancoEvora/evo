import {today} from './model.js';
import {weeklySchedule} from './schedule.js';
import {areaRows} from './workAreas.js';

const EPS = 1e-7;
const onDay = (row, day) => row.start <= day && day <= row.end;
const normalized = name => name.trim().toLocaleLowerCase('pt-BR');
const known = value => Number.isFinite(value) && value >= 0;

// Consumption and reserved stock are stored per section. There is no historical
// stock ledger or daily allocation, even for single-day commitments.
function resourceBalance(resource) {
  const {quantity, used, category, unit, stock} = resource;
  const material = category === 'Material' && !!unit && unit !== 'verba';
  const balance = known(quantity) && known(used) && unit ? Math.max(0, quantity - used) : null;
  const reserved = material && known(stock) ? stock : null;
  const gap = balance != null && reserved != null ? Math.max(0, balance - reserved) : null;
  const warning = balance == null || !quantity ? 'Conferir cadastro'
    : used - quantity > EPS ? 'Consumo acima do previsto'
    : material && reserved == null ? 'Estoque a conferir' : '';
  return {id:resource.id, name:resource.name, stage:resource.stage, category, unit, balance, reserved, gap, warning};
}

function orderState(row) {
  if (row.complete) return 'complete';
  if (row.blocked) return 'blocked';
  if (row.remaining <= EPS) return 'review';
  if (row.late) return 'late';
  if (row.overBooked || row.overCapacity) return 'replan';
  if (row.dueToday) return 'due';
  return 'scheduled';
}

export function fieldOrder(data, date=today(), asOf=today(), responsible='') {
  const {days,rows} = weeklySchedule(data,asOf,date);
  // A date belongs to the area, even before any service or crew is assigned.
  // It never contributes to order counts, reported quantities or stock.
  const catalog = areaRows(data);
  const areas = catalog.filter(area=>area.date===date);
  const positions = new Map(), areaCounts = new Map();
  catalog.forEach((area,index)=>{
    if (area.date) areaCounts.set(area.date,(areaCounts.get(area.date)||0)+1);
    for (const service of area.services) positions.set(service.id,index);
  });
  const position = row=>positions.get(row.sectionId)??catalog.length;
  const owners = new Map();
  for (const row of rows) owners.set(normalized(row.responsible),row.responsible.trim());
  const people = [...owners.values()].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const selected = rows.filter(r=>!responsible || normalized(r.responsible)===normalized(responsible));
  const week = days.map(day=>({
    day,areaCount:areaCounts.get(day)||0,total:selected.filter(row=>onDay(row,day)).length
  }));
  const plans = selected.filter(row=>onDay(row,date)).sort((a,b)=>position(a)-position(b));
  const active = new Map(), dayReported = new Map();
  for (const plan of plans) {
    if (plan.blocked || plan.remaining<=EPS) continue;
    const owner = normalized(plan.responsible);
    active.set(owner,(active.get(owner)||0)+1);
  }
  for (const item of data.entries) {
    if (item.date!==date || item.date>asOf || !['pending','approved'].includes(item.state)) continue;
    dayReported.set(item.sectionId,(dayReported.get(item.sectionId)||0)+item.quantity);
  }
  const orders = plans.map(row=>{
    const state = orderState(row);
    const resources = row.resources.filter(r=>r.category!=='Reserva').map(resourceBalance);
    const alerts = [];
    if (!row.complete) {
      if (row.blocked) alerts.push(row.reason);
      if (row.overBooked) alerts.push('As metas em aberto ultrapassam o saldo do serviço.');
      if (row.overCapacity) alerts.push('O ritmo necessário supera a capacidade diária cadastrada.');
      if (row.afterDeadline) alerts.push('A programação ultrapassa o prazo do serviço.');
      if (!row.blocked && row.remaining > EPS && active.get(normalized(row.responsible))>1)
        alerts.push('Mesmo responsável em mais de uma frente. Confirme os horários.');
    }
    return {
      ...row, state, alerts, resources, reportedToday:dayReported.get(row.sectionId)||0,
      canReport:date===asOf && !row.blocked && row.remaining>EPS && row.balance.remaining>EPS,
      needsAttention:resources.filter(r=>r.gap>EPS || r.warning).length
    };
  });
  return {date,asOf,people,week,areas,orders};
}
