import {inForce,networkKind} from './networks.js';

const hydraulic=new Set(['drenagem','esgoto','agua']);
const matches=(a,b)=>[a?.[0],a?.[1],b?.[0],b?.[1]].every(Number.isFinite)&&
  Math.hypot(a[0]-b[0],a[1]-b[1])<1e-7;
const unique=(map,key,value)=>map.set(key,map.has(key)?null:value);

// The native import stores analytical XY length in sourceLengthMeters,
// including arcs. The declared pipe length and slopeRaw have other meanings.
function lengthInPlan(item,ref){
  const length=item.source.sourceLengthMeters;
  if(Number.isFinite(length)&&length>0)return length;
  if(ref?.coordinateMode!=='meters'||!Number.isFinite(ref.metersPerUnit)||ref.metersPerUnit<=0)return null;
  let sum=0;
  for(let i=1;i<item.points.length;i++){
    const a=item.points[i-1],b=item.points[i];
    if(!a||!b)return null;
    sum+=Math.hypot(a[0]-b[0],a[1]-b[1]);
  }
  const meters=sum*ref.metersPerUnit;
  return meters>0&&Number.isFinite(meters)?meters:null;
}

// Invert.flowDir describes the STRUCTURE. "out" at the first vertex and
// "in" at the last vertex both mean forward along the displayed geometry.
function profile(first,last,length){
  const a=String(first?.flowDir??'').trim().toLowerCase();
  const b=String(last?.flowDir??'').trim().toLowerCase();
  const bidirectional=(a==='both'||b==='both')&&(!a||a==='both')&&(!b||b==='both');
  const conflict=!bidirectional&&(!!a&&a===b||[a,b].some(dir=>dir&&dir!=='in'&&dir!=='out'));
  const flow=conflict||bidirectional?0:a==='out'||b==='in'?1:a==='in'||b==='out'?-1:0;
  const start=first?.elevationMeters,end=last?.elevationMeters;
  const drop=Number.isFinite(start)&&Number.isFinite(end)?start-end:NaN;
  const grade=length?Math.abs(drop)/length:NaN;
  return {flow,fall:Number.isFinite(drop)?Math.sign(drop)||0:0,grade:Number.isFinite(grade)?grade:null,
    source:'LandXML · Invert',...(conflict&&{conflict:true}),...(bidirectional&&{bidirectional:true})};
}

export function landHydraulics(data){
  const current=inForce(data),structures=new Map(),pipes=new Map(),results=new Map();
  for(const item of data.cadDetails||[]){
    const {source:s,properties:p,name}=item;
    if(s?.format!=='landxml'||(!s.fileId&&!s.sha256)||!p?.network||!name||!current(item))continue;
    // Names may repeat between PipeNetworks in a single drawing. The
    // parser's object ID carries the network index even when names coincide.
    const index=/^PipeNetwork:(\d+):/.exec(s.objectId)?.[1];
    const scope=JSON.stringify([s.fileId,s.sha256,s.revision,index,p.network,p.networkType]);
    if(s.sourceType==='structure'){
      const entries=new Map();
      if(Array.isArray(p.inverts))for(const entry of p.inverts){
        if(entry?.refPipe)unique(entries,entry.refPipe,entry);
      }
      unique(structures,scope+name,{point:item.points?.[0],entries});
    }else if(s.sourceType==='pipe'&&hydraulic.has(networkKind(item))){
      unique(pipes,scope+name,{item,scope});
    }
  }
  for(const record of pipes.values()){
    if(!record)continue;
    const {item,scope}=record,{id,points,properties:p}=item;
    if(!id||!p.refStart||!p.refEnd||p.refStart===p.refEnd||!Array.isArray(points)||points.length<2||item.closed)continue;
    const start=structures.get(scope+p.refStart),end=structures.get(scope+p.refEnd);
    if(!start||!end)continue;
    const forward=matches(start.point,points[0])&&matches(end.point,points.at(-1));
    const reverse=matches(end.point,points[0])&&matches(start.point,points.at(-1));
    if(forward===reverse)continue;
    const a=start.entries.get(item.name),b=end.entries.get(item.name);
    // Missing data is distinct from ambiguous duplicate references.
    if(a===null||b===null||!a&&!b)continue;
    results.set(id,profile(forward?a:b,forward?b:a,lengthInPlan(item,data.mapReference)));
  }
  return results;
}
