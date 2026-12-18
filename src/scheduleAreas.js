import {csvCell,quantityText} from './model.js';
import {scheduleSummary} from './schedule.js';
import {serviceLabel} from './serviceLabel.js';
import {areaOrigin} from './areaDrawings.js';

// Only the physical areas exposed by Quantitativos may supply new commitments.
// Keep the original project for balances, predecessors and historical records.
export function scheduleCatalog(areas) {
  const byId = new Map(), byService = new Map();
  for (const area of areas) {
    byId.set(area.id,area);
    for (const service of area.services) byService.set(service.id,area);
  }
  return {areas,byId,byService,services:areas.flatMap(area=>area.services)};
}

export const areaLabel = area => area.code+' · '+area.name;
export function scheduleLabel(catalog,service) {
  const area = catalog.byService.get(service?.id);
  return [area?.code,serviceLabel(service)].filter(Boolean).join(' · ');
}

export const filters = {
  'Todos': ()=>true,
  'Vencem hoje': r=>r.dueToday,
  'Em atraso': r=>r.late,
  'Impedidos': r=>r.blocked,
  'A conferir': r=>r.pending>0,
  'Falta de material': r=>!r.complete && r.shortage,
  'Rever recursos': r=>!r.complete && (r.shortage || r.overCapacity || r.overBooked || !r.resources.length ||
    r.materials.some(m=>m.checkBudget || m.missing==null)),
  'Cumpridos': r=>r.complete
};

export function scheduleView(week,catalog,areaId,owner,filter,asOf) {
  // A legacy row becomes a new physical area after its second service is added.
  const area = catalog.byId.get(areaId) || catalog.byService.get(areaId);
  const services = area ? area.services : catalog.services;
  const scheduled = week.rows.filter(row=>{
    const source = catalog.byService.get(row.sectionId);
    return source && (!area || area.id===source.id);
  });
  const owners = [...new Set(scheduled.map(r=>r.responsible))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
  const rows = scheduled.filter(r=>(!owner || owner===r.responsible) && filters[filter](r));
  const counts = new Map();
  for (const row of scheduled) counts.set(row.sectionId,(counts.get(row.sectionId)||0)+1);
  return {area,services,owners,counts,rows,total:scheduled.length,summary:scheduleSummary(rows,asOf,week.end)};
}

export function scheduleFocus(catalog,id,schedule) {
  if (!id) return null;
  const commitment = schedule?.find(r=>r.id===id);
  const serviceId = commitment?.sectionId || id;
  const area = catalog.byService.get(serviceId);
  if (area) return {areaId:area.id,serviceId,commitment};
  return catalog.byId.has(id) ? {areaId:id} : null;
}

// Never replay dates against a stale physical area or silently undo a concurrent
// edit. Unchanged dates are absent from the draft, including after a reorder.
export function pendingDates(catalog,drafts) {
  return Array.from(drafts,([id,draft])=>{
    const area = catalog.byId.get(id);
    if (!area || (area.date||'')!==draft.before)
      throw Error('O cronograma mudou durante a edição. Descarte as alterações e confira as datas atuais.');
    return {area,date:draft.date};
  });
}

export function areaQuantity(area) {
  const {base,baseUnit} = area.selection||{};
  const value = Number(Number(base).toFixed(3));
  return value>0 && baseUnit ? {value,unit:baseUnit} : null;
}

export function areaCalendarCSV(areas) {
  const columns = ['Ordem','Código','Trecho','Quantidade base','Unidade','Camada','Data'];
  const includeSource = areas.some(area=>areaOrigin(area)?.fileId||areaOrigin(area)?.file||area.services.some(s=>s.takeoff?.file));
  if(includeSource)columns.push('Projeto do trecho','Revisão','Projetos das metas');
  const rows = areas.map((area,index)=>{
    const base = areaQuantity(area);
    const origin = areaOrigin(area);
    const row = [area.position??index+1,area.code,area.name,base?quantityText(base.value):'',base?.unit,origin?.layer,area.date];
    if(includeSource){
      const goals = new Set(area.services.map(s=>s.takeoff).filter(t=>t?.file).map(t=>t.file+(t.revision?' R'+t.revision:'')));
      row.push(origin?.file||origin?.name,origin?.revision,[...goals].join(' · '));
    }
    return row;
  });
  return '\uFEFF'+[columns,...rows].map(row=>row.map(csvCell).join(';')).join('\r\n');
}
