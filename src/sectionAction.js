import {numeric, sectionMetrics, today, units, validateData} from './model.js';
import {scheduleAllowance} from './schedule.js';
import {lineLength} from './roads.js';

function findSection(data,id) {
  const section=data.sections.find(s=>s.id===id);
  if(!section)throw Error('Trecho não encontrado. Reabra a obra.');
  return section;
}

function update(data,section,fields) {
  return validateData({...data,sections:data.sections.map(s=>s===section?{...s,...fields}:s)});
}

function fieldText(value,label,required=true) {
  const text=typeof value==='string'?value.trim():'';
  if((required&&!text)||text.length>200)throw Error('Informe '+label+' com até 200 caracteres.');
  return text;
}

// Renaming intentionally does not pass through the form that confirms a target.
export function renameSection(data,{sectionId,name,street}) {
  const section=findSection(data,sectionId);
  const fields={
    name:fieldText(name,'um nome para o trecho'),customName:true,
    ...(street===undefined?{}:{street:fieldText(street,'a rua ou setor',false)})
  };
  if(!section.areaId)return update(data,section,fields);
  return validateData({...data,
    sections:data.sections.map(s=>s.areaId===section.areaId?{...s,...fields}:s),
    workAreas:data.workAreas.map(a=>a.id===section.areaId?{...a,name:fields.name,street:fields.street??a.street}:a)
  });
}

export function renameCadObject(data,{id,name,reset=false}) {
  if(!id||!['roads','lots','cadDetails'].some(key=>data[key]?.some(item=>item.id===id)))
    throw Error('Objeto não encontrado na planta atual. Confira a revisão do desenho.');
  const cadAliases=reset?{...data.cadAliases}:{
    ...data.cadAliases,[id]:{name:fieldText(name,'um nome para o objeto')}
  };
  if(reset)delete cadAliases[id];
  return validateData({...data,cadAliases});
}

// Prefer source chainage, including arcs. Manual traces may have only vertices.
export function extentInMeters(data,section) {
  const ref=data.mapReference;
  if(ref&&ref.coordinateMode!=='meters')return null;
  let meters=section.lengthMeters;
  if(!(Number.isFinite(meters)&&meters>0)&&section.points?.length>1&&ref?.metersPerUnit>0)
    meters=lineLength(section.points)*ref.metersPerUnit;
  return Number.isFinite(meters)&&meters>0?Number(meters.toFixed(3))||null:null;
}

export function parseTarget(value) {
  let text=String(value??'').trim();
  // Accept pt-BR thousands separators when a decimal comma is present.
  if(/^\d{1,3}(?:\.\d{3})+,\d+$/.test(text))text=text.replaceAll('.','');
  if(!/^\d+(?:[.,]\d+)?$/.test(text))throw Error('Digite uma quantidade positiva, por exemplo 125,5.');
  return numeric(text.replace(',','.'),'Meta de execução',true);
}

export function goalLimits(data,section,asOf=today()) {
  const {reported}=sectionMetrics(data,section);
  const {reserved}=scheduleAllowance(data,{sectionId:section.id,start:asOf,end:asOf},asOf);
  const plans=(data.schedule||[]).filter(p=>p.sectionId===section.id);
  // Past periods can be rescheduled. Do not sum historical and replacement goals.
  const minimum=Math.max(reported+reserved,...plans.map(p=>p.quantity));
  const fixedUnit=!!plans.length||data.entries.some(e=>e.sectionId===section.id);
  return {minimum,reported,reserved,fixedUnit};
}

export function setExecutionGoal(data,{sectionId,quantity,unit,confirmed},asOf=today()) {
  const section=findSection(data,sectionId);
  if(section.takeoff)throw Error('A meta está vinculada ao projeto. Revise a seleção em Quantitativos.');
  if(confirmed!==true)throw Error('Confirme a quantidade e a unidade da meta.');
  if(!units.includes(unit))throw Error('Escolha uma unidade válida.');
  const target=parseTarget(quantity);
  const {fixedUnit,minimum}=goalLimits(data,section,asOf);
  if(fixedUnit&&unit!==section.unit)
    throw Error('Preserve a unidade das medições e dos compromissos existentes.');
  if(target+1e-7<minimum)
    throw Error('A meta deve cobrir as medições e os compromissos do trecho.');
  return update(data,section,{target,unit,needsQuantityReview:false});
}
