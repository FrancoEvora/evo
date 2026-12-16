import {estimateAreas} from './areaBudget.js';

const cents=n=>Math.round((n+n*Number.EPSILON)*100)/100;
const valid=n=>Number.isFinite(n)&&n>=0;

// Preserve "unknown" when no item has a price. A reported zero is different.
function subtotal(items){
  const priced=items.filter(item=>item.amount!=null);
  return {
    amount:priced.length?cents(priced.reduce((sum,item)=>sum+item.amount,0)):null,
    complete:items.length>0 && items.every(item=>item.complete),
  };
}

export function standaloneCost(entry){
  if(valid(entry.amount))return {amount:cents(entry.amount),complete:true,source:'declared'};
  const cost=subtotal((entry.resources||[]).map(r=>{
    const complete=valid(r.price)&&valid(r.quantity);
    return {amount:complete?r.quantity*r.price:null,complete};
  }));
  return {...cost,source:cost.amount==null?'unknown':'resources'};
}

function serviceCost(row,service,fraction){
  if(fraction==null)return {amount:null,complete:false,source:'review'};
  const area=row.mode==='area';
  const plan=area?row:service;
  if(plan.amount==null)return {amount:null,complete:false,source:'unknown'};
  if(area&&row.services.length>1)return {amount:null,complete:false,source:'unweighted'};
  return {amount:cents(plan.amount*fraction),complete:plan.complete,
    source:area?'area':service.usingResources?'resources':'rate'};
}

const clean=value=>String(value||'').trim().replace(/\s+/g,' ');
function usage(resource,fraction,standalone=false){
  const name=clean(resource.name)||'Recurso sem nome',unit=clean(resource.unit);
  // A zero quotation in the resource plan is an unset price (areaBudget).
  // In the diary a missing price is null, and an explicit zero is permitted.
  const price=valid(resource.price)&&(standalone||resource.price>0)?resource.price:null;
  const estimated=standalone||fraction==null||!(resource.quantity>0)?null:resource.quantity*fraction;
  const used=standalone?resource.quantity:resource.used;
  const cost=qty=>qty===0?0:qty!=null&&price!=null?qty*price:null;
  return {name,unit,standalone,estimated,used,estimatedCost:cost(estimated),usedCost:cost(used)};
}

function groupUsage(items){
  const groups=new Map();
  for(const r of items){
    const key=JSON.stringify([r.name.normalize('NFC').toLocaleLowerCase('pt-BR'),r.unit.normalize('NFKC')]);
    if(!groups.has(key))groups.set(key,{key,name:r.name,unit:r.unit,items:[]});
    groups.get(key).items.push(r);
  }
  function sum(list,key){
    const qty=list.filter(r=>r[key]!=null);
    const cost=subtotal(list.map(r=>({amount:r[key+'Cost'],complete:r[key+'Cost']!=null})));
    return {...cost,quantity:qty.length?qty.reduce((sum,r)=>sum+r[key],0):null};
  }
  return [...groups.values()].map(({items,...group})=>({
    ...group,hasPlan:items.some(r=>!r.standalone),estimated:sum(items.filter(r=>!r.standalone),'estimated'),used:sum(items,'used')
  })).sort((a,b)=>(b.estimated.amount??b.used.amount??0)-(a.estimated.amount??a.used.amount??0)||
    a.name.localeCompare(b.name,'pt-BR'));
}

export function consumptionSummary(data,estimate=estimateAreas(data)){
  const measured=new Map(),resources=new Map(),standalone=[],services=[],usageRows=[];
  const counts={approved:0,pending:0,rejected:0};
  for(const e of data.entries){
    if(!Object.hasOwn(counts,e.state))continue;
    counts[e.state]++;
    if(e.state!=='approved')continue;
    if(e.kind==='standalone'){
      const items=(e.resources||[]).map(r=>usage(r,null,true));
      standalone.push({entry:e,items,...standaloneCost(e)});
      usageRows.push(...items);
    }else measured.set(e.sectionId,(measured.get(e.sectionId)||0)+e.quantity);
  }
  standalone.sort((a,b)=>String(b.entry.date).localeCompare(String(a.entry.date)));
  for(const r of data.resources){
    if(!resources.has(r.sectionId))resources.set(r.sectionId,[]);
    resources.get(r.sectionId).push(r);
  }
  for(const row of estimate.rows){
    const lines=[];
    for(const service of row.services){
      const {section}=service;
      const approved=measured.get(section.id)||0;
      const fraction=section.needsQuantityReview||!(section.target>0)?null:Math.min(approved/section.target,1);
      const items=(resources.get(section.id)||[]).map(r=>usage(r,fraction));
      // The manual usage ledger is independent of approved production.
      for(const item of items)if(approved>0||item.used>0)usageRows.push(item);
      if(approved>0)lines.push({section,approved,fraction,items});
    }
    if(!lines.length)continue;
    // A completed area can be recognised as a whole. Never divide an area
    // price equally across services with different targets or units.
    if(row.mode==='area'&&row.services.length>1&&lines.length===row.services.length&&
       lines.every(line=>line.fraction>=1-Number.EPSILON*8)){
      services.push({area:row.area,lines,source:row.complete?'area':'unknown',amount:row.amount,complete:row.complete});
    }else{
      const byId=new Map(row.services.map(s=>[s.section.id,s]));
      for(const line of lines)services.push({area:row.area,lines:[line],
        ...serviceCost(row,byId.get(line.section.id),line.fraction)});
    }
  }
  const all=[...services,...standalone];
  const grouped=groupUsage(usageRows);
  return {
    counts,services,standalone,resources:grouped,
    ...subtotal(all),incomplete:all.filter(item=>!item.complete).length,
    serviceCost:subtotal(services),standaloneCost:subtotal(standalone),
    estimatedResources:subtotal(grouped.filter(r=>r.hasPlan).map(r=>r.estimated)),
    usedResources:subtotal(grouped.map(r=>r.used)),
    actual:cents(data.expenses.reduce((sum,e)=>sum+e.amount,0)),
  };
}
