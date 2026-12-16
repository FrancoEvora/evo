import {areaRows} from './areaSchema.js';
import {units} from './units.js';

export const record=value=>value!==null && typeof value==='object' && !Array.isArray(value);
export const positive=value=>Number.isFinite(value) && value>0;
export const validRate=value=>positive(value) && value<=1e12;
export const modeValid=mode=>mode==='area'||mode==='services';
export const validSource=value=>typeof value==='string' && value.length<=200;

export function validateAreaEstimates(data){
  if(data.areaPlan===undefined) return;
  if(!record(data.areaPlan)) throw Error('Plano de trechos inválido.');
  const areas=new Map(areaRows(data).map(area=>[area.id,area]));
  for(const [id,plan] of Object.entries(data.areaPlan)){
    const area=areas.get(id);
    if(!area || !record(plan)) throw Error('Plano sem trecho válido.');
    if(!Object.hasOwn(plan,'estimate')) continue;
    const q=plan.estimate;
    if(!record(q)||!modeValid(q.mode)||!Array.isArray(q.services)||!validSource(q.source)||
      !['','m','m²','un'].includes(q.unit)||(q.rate!==null && (!q.unit||!validRate(q.rate)))||
      (q.mode==='area' && (!q.unit || !area.selection)))
      throw Error('Estimativa de trecho inválida.');
    const available=new Set(area.services.map(s=>s.id));
    for(const item of q.services){
      if(!record(item)||!available.delete(item.sectionId)||!units.includes(item.unit)||
         !validRate(item.rate)||!validSource(item.source))
        throw Error('Preço inválido, serviço de outro trecho ou serviço repetido na estimativa.');
    }
  }
}
