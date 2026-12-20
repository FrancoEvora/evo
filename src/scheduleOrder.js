import {areaRows,validAreaDate} from './areaSchema.js';
import {setAreaDate} from './areaPlan.js';
import {saveCommitment,scheduleAllowance} from './schedule.js';
import {today} from './model.js';

// A saved forecast has no crew or confirmed quantity. Use it as an input to
// the order editor, never as evidence that a crew is already on site.
export const crewName=value=>/^a definir$/i.test(value?.trim()||'')?'':value?.trim()||'';

export function orderDraft(data,service,{now=today(),day,forecast}={}){
  const planned=forecast??data.areaPlan?.[service.areaId||service.id]?.date;
  const start=[day,planned,now].find(d=>validAreaDate(d)&&d>=now);
  const draft={sectionId:service.id,responsible:crewName(service.responsible),start,end:start};
  const a=scheduleAllowance(data,draft,now);
  // A full balance is a suggestion. Don't hide a prior measurement inside
  // today's target or suggest another order for an occupied date.
  if(!service.needsQuantityReview&&!a.overlap&&!a.period.reported&&a.free>0)draft.quantity=a.free;
  return draft;
}

// One area can have several disciplines and several orders on different days.
// Do not reschedule an unrelated service when editing the date of one order.
export function followsOrder(data,area,form,now,forecastDraft){
  if(!area||form.start<now)return false;
  if(forecastDraft)return true;
  if(form.originId)return false;
  const services=new Set(area.services.map(s=>s.id));
  if(data.schedule?.some(r=>r.id!==form.id&&r.end>=now&&services.has(r.sectionId)))return false;
  if(!area.date)return true;
  if(services.size>1)return false;
  const prior=form.id&&data.schedule?.find(r=>r.id===form.id);
  return !prior||prior.start===area.date;
}

export function saveFieldOrder(data,form,now=today(),forecastDraft){
  const area=areaRows(data).find(a=>a.services.some(s=>s.id===form.sectionId));
  if(!area)throw Error('Escolha um serviço de um trecho definido em Quantitativos.');
  if(!crewName(form.responsible))throw Error('Informe a equipe ou o responsável pela ordem.');
  if(forecastDraft && (area.id!==forecastDraft.areaId||area.date!==forecastDraft.before))
    throw Error('A previsão do trecho mudou. Confira a data antes de salvar.');
  if(!form.id&&form.start<now)throw Error('Escolha hoje ou uma data futura para começar.');
  const next=saveCommitment(data,form,now);
  if(!followsOrder(data,area,form,now,forecastDraft)||form.start===area.date)return next;
  return setAreaDate(next,area.id,form.start);
}
