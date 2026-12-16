import {serviceLabel} from './serviceLabel.js';

// Diagnose recorded planning gaps only. Never infer engineering quantities or unit prices.
export function planningNeeds(data,sections=data.sections){
 const resourcesBySection=new Map();
 for(const r of data.resources){if(!resourcesBySection.has(r.sectionId))resourcesBySection.set(r.sectionId,[]);resourcesBySection.get(r.sectionId).push(r);}
 const needs=[];
 for(const s of sections){
  const resources=resourcesBySection.get(s.id)||[];
  const label=serviceLabel(s);
  if(s.needsQuantityReview)needs.push({key:`quantity:${s.id}`,kind:'quantity',sectionId:s.id,title:'Conferir quantitativo do serviço',body:`${label} • Confira a quantidade prevista e a unidade antes de programar o serviço.`,action:s.areaId?'Conferir serviço':'Conferir trecho',dialog:{type:'section',id:s.id}});
  if(!resources.length)needs.push({key:`resources:${s.id}`,kind:'resources',sectionId:s.id,title:s.areaId?'Planejar recursos do serviço':'Planejar recursos do trecho',body:`${label} • Abra as sugestões de materiais, equipes e equipamentos${s.areaId?'':' para '+(s.discipline||'o serviço')}.`,action:'Ver sugestões',dialog:{type:'resource',sectionId:s.id}});
  else for(const r of resources){
   const reasons=[];
   if(!(r.quantity>0))reasons.push('quantidade zerada');
   if(!(r.price>0))reasons.push('preço zerado');
   if(!r.source?.trim())reasons.push('fonte do preço ausente');
   if(!r.priceDate)reasons.push('data do preço ausente');
   if(reasons.length)needs.push({key:`pricing:${r.id}`,kind:'pricing',sectionId:s.id,title:'Conferir cadastro do recurso',body:`${label} • ${r.name}: ${reasons.join(', ')}.`,action:'Conferir recurso',dialog:{type:'resource',id:r.id}});
  }
 }
 // Quantity review first, then resource planning, then incomplete resource details.
 const priority={quantity:0,resources:1,pricing:2};
 return needs.sort((a,b)=>priority[a.kind]-priority[b.kind]);
}
