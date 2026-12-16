import {validateData} from './model.js';
import {areaRows} from './areaSchema.js';
import {record,positive,validRate,modeValid,validSource} from './areaEstimateSchema.js';
export {validateAreaEstimates} from './areaEstimateSchema.js';

const money=value=>Math.round((value+value*Number.EPSILON)*100)/100;

function readRate(value){
  if(value==null) return null;
  if(typeof value==='string'){
    let text=value.trim();
    if(!text) return null;
    if(/^\d{1,3}(?:\.\d{3})+,\d+$/.test(text)) text=text.replaceAll('.','');
    if(!/^\d+(?:[.,]\d+)?$/.test(text)) throw Error('Confira o preço unitário. Use um valor como 125,50.');
    value=Number(text.replace(',','.'));
  }
  if(!validRate(value)) throw Error('O preço unitário deve ser positivo e de até 1 trilhão.');
  return value;
}

// Price only the planned quantities, regardless of consumption or payments.
function plannedCosts(resources){
  const costs=new Map();
  for(const r of resources){
    const cost=costs.get(r.sectionId) || {resources:0,resourcesComplete:true};
    if(positive(r.quantity) && positive(r.price)) cost.resources+=r.quantity*r.price;
    else cost.resourcesComplete=false;
    costs.set(r.sectionId,cost);
  }
  return costs;
}

function calculate(row){
  const services=row.services.map(s=>{
    const usingResources=s.rate===null && s.hasResources;
    const amount=usingResources ? (s.resourcesComplete||s.resources>0?s.resources:null) :
      s.rate!==null && positive(s.quantity) && !s.section.needsQuantityReview ? money(s.quantity*s.rate) : null;
    const complete=usingResources?s.resourcesComplete:amount!==null;
    return {...s,usingResources,amount,complete};
  });
  let amount=null,pending=0;
  if(row.mode==='area'){
    if(row.rate!==null && positive(row.quantity)) amount=money(row.quantity*row.rate);
    else pending=1;
  }else{
    const known=services.filter(s=>s.amount!==null);
    if(known.length) amount=money(known.reduce((sum,s)=>sum+s.amount,0));
    pending=services.length?services.filter(s=>!s.complete).length:1;
  }
  return {...row,services,amount,pending,complete:pending===0};
}

// Quantities are live. Discard incompatible prices from the calculation after
// a change of unit without rewriting the stored quote during a read.
function currentPrice(saved,unit){
  if(saved?.unit===unit && validRate(saved?.rate)) return {rate:saved.rate,source:saved.source};
  return {rate:null,source:''};
}

export function estimateAreas(data){
  const costs=plannedCosts(data.resources);
  const rows=areaRows(data).map(area=>{
    const plan=data.areaPlan;
    const saved=plan && Object.hasOwn(plan,area.id)?plan[area.id].estimate:undefined;
    const prices=new Map(saved?.services.map(q=>[q.sectionId,q]));
    const services=area.services.map(section=>{
      const cost=costs.get(section.id);
      return {section,quantity:section.target,unit:section.unit,...currentPrice(prices.get(section.id),section.unit),
        resources:money(cost?.resources??0),hasResources:!!cost,resourcesComplete:cost?.resourcesComplete??false};
    });
    const quantity=positive(area.selection?.base)?Number(area.selection.base.toFixed(3)):null;
    const unit=area.selection?.baseUnit||'';
    const mode=saved?.mode??(!quantity||!unit||services.some(s=>s.hasResources)?'services':'area');
    return calculate({area,quantity,unit,mode,...currentPrice(saved,unit),services});
  });
  const total=money(rows.reduce((sum,row)=>sum+(row.amount??0),0));
  const pending=rows.filter(row=>!row.complete).length;
  return {rows,total,pending,complete:rows.length>0 && pending===0};
}

function updatePrice(current,input){
  const rate=Object.hasOwn(input,'rate')?readRate(input.rate):current.rate;
  const source=Object.hasOwn(input,'source')?input.source:current.source;
  if(!validSource(source)) throw Error('Informe uma fonte de preço de até 200 caracteres.');
  if(rate!==null && !current.unit) throw Error('A quantidade está sem unidade para este preço.');
  return {rate,source:rate===null?'':source.trim()};
}

export function previewEstimate(row,input){
  if(!record(input)||!modeValid(input.mode)) throw Error('Escolha como estimar o custo do trecho.');
  if(input.mode==='area' && (!row.quantity || !row.unit)) throw Error('Este trecho não tem quantitativo físico. Use os serviços.');
  if(input.services!==undefined && !Array.isArray(input.services)) throw Error('Confira os serviços da estimativa.');
  const available=new Set(row.services.map(s=>s.section.id)),changes=new Map();
  for(const change of input.services||[]){
    if(!record(change)||!available.has(change.sectionId)||changes.has(change.sectionId))
      throw Error('Serviço repetido ou de outro trecho na estimativa.');
    changes.set(change.sectionId,change);
  }
  const services=row.services.map(s=>{
    const change=changes.get(s.section.id);
    return change?{...s,...updatePrice(s,change)}:s;
  });
  return calculate({...row,mode:input.mode,...updatePrice(row,input),services});
}

export function setAreaEstimates(data,drafts){
  const rows=new Map(estimateAreas(data).rows.map(r=>[r.area.id,r]));
  const areaPlan={...data.areaPlan};
  for(const [id,input] of drafts){
    const current=rows.get(id);
    if(!current)throw Error('Trecho não encontrado para a estimativa.');
    const row=previewEstimate(current,input);
    const {mode,unit,rate,source}=row;
    const services=row.services.filter(s=>s.rate!==null).map(s=>({
      sectionId:s.section.id,unit:s.unit,rate:s.rate,source:s.source
    }));
    const prior=Object.hasOwn(areaPlan,id)?areaPlan[id]:{};
    areaPlan[id]={...prior,estimate:{mode,unit,rate,source,services}};
    rows.delete(id);
  }
  return validateData({...data,areaPlan});
}

export function setAreaEstimate(data,areaId,input){
  return setAreaEstimates(data,[[areaId,input]]);
}
