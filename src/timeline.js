import {estimateAreas} from './areaBudget.js';
import {areaDrawings,serviceOrigin} from './areaDrawings.js';
import {validAreaDate} from './areaSchema.js';
import {today} from './model.js';
import {dayCount} from './schedule.js';
import {takeoffChanged,takeoffInventory} from './takeoff.js';

const EPS=1e-7;
const labels={
  done:'Concluído',blocked:'Bloqueado',late:'Em atraso',active:'Em execução',
  future:'Previsto',unscheduled:'Sem programação'
};
const currency=n=>Math.round((n+Number.EPSILON*n)*100)/100;
const day=d=>validAreaDate(d)?d:'';
const mean=(items,key)=>items.length?items.reduce((sum,r)=>sum+r[key],0)/items.length:0;

function groupBySection(items){
  const index=new Map();
  for(const item of items){
    if(!index.has(item.sectionId))index.set(item.sectionId,[]);
    index.get(item.sectionId).push(item);
  }
  return index;
}

// The physical outline and a service's own takeoff can be on separate drawings.
// Use the adopted geometry only, and discard stale or partially missing selections.
function shapeLookup(data){
  const objects=new Map(),sections=new Map(data.sections.map(s=>[s.id,s]));
  const fixtures=new Map();
  if(data.demo&&data.coordinationSample)for(const item of data.cadDetails||[]){
    if(item.source?.objectId)fixtures.set(JSON.stringify([item.source.fileId,item.source.objectId]),item);
  }
  if(data.workAreas?.some(a=>a.selection)||data.sections.some(s=>s.takeoff)){
    for(const row of takeoffInventory(data).rows){
      objects.set(row.id,row);
      if(row.pair)objects.set(row.pair.id,row);
    }
  }
  return (area,section)=>{
    const takeoff=section?.takeoff||area.selection;
    if(!takeoff){
      const anchor=sections.get(area.anchorSectionId)||section;
      const fixture=anchor?.source&&fixtures.get(JSON.stringify([anchor.source.fileId,anchor.source.objectId]));
      if(fixture?.points?.length)return [{points:fixture.points,area:!!fixture.closed}];
      return anchor?.points?.length&&!anchor.source?.supersededBy?[{points:anchor.points,area:false}]:[];
    }
    if(!Array.isArray(takeoff.items))return [];
    const selected=[...new Set(takeoff.items.map(item=>objects.get(item.id)))];
    const target=section?.takeoff?section:{takeoff,unit:takeoff.unit,target:takeoff.target};
    if(selected.includes(undefined)||takeoffChanged(target,selected))return [];
    return selected.map(r=>({points:r.points,area:r.unit==='m²',estimated:!!r.pair}));
  };
}

// Reprogramming moves part of an old commitment. Count it only on the new dates.
// The simulation replays the current plan, not a historical snapshot of its edits.
function netCommitments(schedule){
  const moved=new Map();
  for(const p of schedule)if(p.originId)moved.set(p.originId,(moved.get(p.originId)||0)+p.quantity);
  const plans=schedule.map(p=>({...p,quantity:p.quantity-(moved.get(p.id)||0)})).filter(p=>p.quantity>EPS);
  return groupBySection(plans.sort((a,b)=>a.start.localeCompare(b.start)));
}

// Compile once per project revision. Frames reuse the CAD paths while scrubbing.
export function buildTimeline(data){
  const estimates=estimateAreas(data).rows;
  const {describe}=areaDrawings(data,estimates.map(r=>r.area));
  const plans=netCommitments(data.schedule||[]);
  const measurements=groupBySection(data.entries.filter(e=>e.kind!=='standalone'&&
    (e.state==='approved'||e.state==='pending')&&validAreaDate(e.date)));
  const shapesFor=shapeLookup(data),rows=[],dates=new Set(),files=new Map(),disciplines=new Set();
  for(const estimate of estimates){
    const {area,mode,services}=estimate;
    const sharedBudget=mode==='area'&&services.length>1;
    for(const item of services.length?services:[null]){
      const section=item?.section;
      const id=section?.id||area.id;
      const sourceRef=serviceOrigin(area,section)||section?.source;
      const fileId=sourceRef?.fileId||'',source=describe(sourceRef)||fileId;
      if(fileId)files.set(fileId,source);
      const discipline=section?.discipline||(section?'Sem disciplina':'Sem serviço');
      disciplines.add(discipline);
      const entries=measurements.get(id)||[],intervals=plans.get(id)||[];
      const deadline=day(section?.deadline),areaDate=day(area.date);
      // An interval commits its own quantity. Never repeat the full target at
      // the area's date when more specific commitments have already been made.
      const milestone=intervals.length?'':areaDate||deadline;
      const start=intervals[0]?.start||milestone,end=intervals.at(-1)?.end||milestone;
      for(const p of intervals){dates.add(p.start);dates.add(p.end);}
      if(milestone)dates.add(milestone);
      for(const e of entries)dates.add(e.date);
      const review=!!section?.needsQuantityReview;
      const target=review?0:section?.target??area.selection?.target??0;
      rows.push({
        id,sectionId:section?.id||'',areaId:area.id,position:area.position,code:area.code,
        name:area.name,street:area.street,service:section?.service||'',discipline,
        responsible:section?.responsible||'',fileId,source,shapes:shapesFor(area,section),
        review,target,unit:section?.unit||area.selection?.unit||'',deadline,areaDate,
        start,end,scheduled:!!start,milestone:!!milestone,
        budget:sharedBudget?null:mode==='area'?estimate.amount:item?.amount??null,
        sharedBudget,entries,intervals,
        blockReason:section?.blocked?section.blockReason||'Serviço bloqueado':'',
        completeQuote:mode==='area'?estimate.complete:!!item?.complete,
        areaBudget:estimate.amount,areaSize:services.length
      });
    }
  }
  const now=today();
  if(!dates.size)dates.add(now);
  const ordered=[...dates].sort();
  // If the last delivery is in the past, the player must still reach today
  // so an unfinished final milestone can be seen as overdue.
  return {rows,dates:ordered,start:ordered[0],end:ordered.at(-1)<now?now:ordered.at(-1),
    drawings:Array.from(files,([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label,'pt-BR')),
    disciplines:[...disciplines].sort((a,b)=>a.localeCompare(b,'pt-BR'))};
}

function progress(row,date){
  let approved=0,pending=0;
  for(const e of row.entries){
    if(e.date>date)continue;
    if(e.state==='approved')approved+=e.quantity;
    else pending+=e.quantity;
  }
  const {target,milestone,start}=row;
  let planned=milestone&&date>=start?target:0,due=milestone&&date>start?target:0;
  for(const p of row.intervals){
    if(p.start>date)break;
    if(p.end<date)due+=p.quantity;
    planned+=p.quantity*(date>=p.end?1:dayCount(p.start,date)/dayCount(p.start,p.end));
  }
  planned=Math.min(target,planned);
  const done=target>0&&approved+EPS>=target;
  const plannedPct=target>0?100*(planned/target):0;
  const actualPct=done?100:target>0?100*(approved/target):0;
  return {planned,approved,pending,plannedPct,actualPct,done,
    late:!!row.sectionId&&!done&&approved+EPS<Math.min(due,target),
    behind:!!row.sectionId&&approved+EPS<planned};
}

function describeRow(row,progresses,date){
  const result=progresses.get(row.id),{done,approved,late,plannedPct,actualPct}=result;
  const reasons=new Set();
  if(!done){
    if(row.review)reasons.add('Meta a conferir');
    if(row.blockReason)reasons.add(row.blockReason);
    let accumulated=0;
    for(const p of row.intervals){
      if(p.start>date)break;
      accumulated+=p.quantity;
      if(approved+EPS>=accumulated)continue;
      if(p.blocked)reasons.add(p.reason||'Compromisso bloqueado');
      const predecessor=progresses.get(p.predecessorId);
      if(predecessor&&!predecessor.done)reasons.add('Aguarda '+predecessor.label);
    }
  }
  const blocked=reasons.size>0;
  const state=done?'done':blocked?'blocked':late?'late':!row.scheduled?'unscheduled':
    approved>EPS||date>=row.start?'active':'future';
  const priced=row.budget!=null&&row.target>0;
  return {...row,...result,state,status:labels[state],blocked,reasons:[...reasons],
    plannedCost:priced?currency(row.budget*plannedPct/100):null,
    earnedCost:priced&&row.sectionId?currency(row.budget*actualPct/100):null};
}

function summaryFor(rows){
  const eligible=rows.filter(r=>r.sectionId&&r.target>0);
  const shared=new Map();
  let budget=null,plannedCost=null,earnedCost=null,partial=false;
  const add=(sum,n)=>n==null?sum:(sum??0)+n;
  for(const r of rows){
    if(!r.completeQuote||!r.sectionId||!r.target)partial=true;
    if(r.sharedBudget){
      if(!shared.has(r.areaId))shared.set(r.areaId,[]);
      shared.get(r.areaId).push(r);
      continue;
    }
    budget=add(budget,r.budget);
    plannedCost=add(plannedCost,r.plannedCost);
    earnedCost=add(earnedCost,r.earnedCost);
  }
  // A global area quote cannot be added to every service or allocated to
  // a filtered subset. Use the mean of service fractions for the whole area.
  for(const group of shared.values()){
    const {areaSize,areaBudget}=group[0];
    if(group.length!==areaSize||areaBudget==null){partial=true;continue;}
    budget=add(budget,areaBudget);
    if(group.some(r=>!r.target)){partial=true;continue;}
    plannedCost=add(plannedCost,currency(areaBudget*mean(group,'plannedPct')/100));
    earnedCost=add(earnedCost,currency(areaBudget*mean(group,'actualPct')/100));
  }
  const count=key=>rows.filter(r=>r[key]).length;
  const scheduled=count('scheduled');
  return {count:rows.length,areas:new Set(rows.map(r=>r.areaId)).size,meanCount:eligible.length,
    done:count('done'),late:count('late'),blocked:count('blocked'),scheduled,unscheduled:rows.length-scheduled,
    plannedPct:mean(eligible,'plannedPct'),actualPct:mean(eligible,'actualPct'),
    budget:budget==null?null:currency(budget),plannedCost:plannedCost==null?null:currency(plannedCost),
    earnedCost:earnedCost==null?null:currency(earnedCost),partial};
}

export function timelineFrame(model,date=today(),{discipline='',fileId=''}={}){
  if(!validAreaDate(date))throw Error('Confira a data da simulação.');
  // Predecessors may belong to a different drawing or discipline.
  const progresses=new Map();
  for(const r of model.rows){
    const label=[r.code,r.name,r.discipline,r.service!==r.discipline&&r.service].filter(Boolean).join(' · ');
    progresses.set(r.id,{...progress(r,date),label});
  }
  const rows=model.rows.filter(r=>(!discipline||discipline==='Todas'||r.discipline===discipline)&&
    (!fileId||r.fileId===fileId)).map(r=>describeRow(r,progresses,date));
  return {date,rows,summary:summaryFor(rows)};
}
