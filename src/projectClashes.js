import {areaRows} from './areaSchema.js';
import {drawingSources} from './drawingSources.js';

// The plan is a shared coordinate frame. Points returned to the renderer stay
// in that frame. Only distances and LandXML elevations are expressed in metres.
const EPS=1e-8;
const key=(...values)=>JSON.stringify(values);
const same=(a,b)=>Math.abs(a[0]-b[0])<=EPS&&Math.abs(a[1]-b[1])<=EPS;
const midpoint=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
const valid=points=>points?.length&&points.every(p=>Number.isFinite(p?.[0])&&Number.isFinite(p?.[1]));

function current(ref,source) {
  return !ref.supersededBy&&ref.classification?.role!=='ignore'&&
    (!source?.sha256||!ref.sha256||ref.sha256===source.sha256)&&
    (source?.revision==null||ref.revision==null||ref.revision===source.revision);
}

// Join inverts in the pipe's own drawing and network. A structure's rim,
// block insertion Z or ground elevation is never a replacement for an invert.
function pipeProfile(item,structures) {
  const p=item.properties;
  if(item.source.format!=='landxml'||item.source.sourceType!=='pipe'||p?.shape!=='CircPipe'||
      p.curved||item.points.length!==2||!p.network||!item.name||!p.refStart||!p.refEnd||
      !Number.isFinite(p.diameterMeters)||p.diameterMeters<=0||
      !Number.isFinite(p.thicknessMeters)||p.thicknessMeters<=0)return null;
  function at(name,end) {
    const structure=structures.get(key(item.source.fileId,p.network,name));
    if(!structure||!same(structure.points[0],end)||!Array.isArray(structure.properties.inverts))return null;
    const matches=structure.properties.inverts.filter(v=>v?.refPipe===item.name);
    return matches.length===1?matches[0].elevationMeters:null;
  }
  const start=at(p.refStart,item.points[0]),end=at(p.refEnd,item.points[1]);
  if(!Number.isFinite(start)||!Number.isFinite(end))return null;
  return {start,end,diameter:p.diameterMeters,wall:p.thicknessMeters};
}

// Keep the original CAD elements, even if Quantitativos groups two edges as
// one estimated axis. Only the explicitly selected objects inherit that link.
export function clashCatalog(data) {
  const ref=data.mapReference;
  const metersPerUnit=['meters','geographic'].includes(ref?.coordinateMode)&&
    Number.isFinite(ref.metersPerUnit)&&ref.metersPerUnit>0?ref.metersPerUnit:null;
  // An obsolete object by itself does not retire every item in its drawing.
  const visible=rows=>rows?.filter(r=>!r.source?.supersededBy);
  const drawings=drawingSources({...data,roads:visible(data.roads),lots:visible(data.lots),cadDetails:visible(data.cadDetails)});
  const active=new Map(drawings.map(s=>[s.fileId,{...s,items:[]}]));
  const metadata=new Map();
  for(const doc of data.files||[])if(doc.cadImport)metadata.set(doc.id,doc.cadImport);
  for(const s of data.cadSources||[])metadata.set(s.fileId,s);
  const structures=new Map(),byId=new Map(),byObject=new Map(),originals=new Map();
  function add(raw,role) {
    const {source,points}=raw,origin=active.get(source?.fileId);
    if(!origin||!current(source,metadata.get(source.fileId))||!valid(points))return;
    const fileId=source.fileId,objectId=source.objectId||raw.id;
    const layer=String(source.layer||raw.layer||'Sem camada');
    const item={fileId,id:raw.id,objectId,layer,points,closed:role==='lots'||!!raw.closed,areas:[],
      name:data.cadAliases?.[raw.id]?.name||raw.label||raw.name||objectId};
    if(source.sourceType==='structure'&&raw.properties?.network){
      const k=key(fileId,raw.properties.network,raw.name);
      structures.set(k,structures.has(k)?null:raw);
    }
    const k=key(fileId,objectId);
    if(byObject.has(k))return byObject.get(k);
    byObject.set(k,item);byId.set(key(fileId,raw.id),item);
    origin.items.push(item);originals.set(item,raw);
    return item;
  }
  for(const role of ['roads','lots','cadDetails'])for(const raw of data[role]||[])add(raw,role);
  for(const area of areaRows({...data,sections:data.sections||[]})){
    const links=new Map();
    function bind(item,service) {
      if(!item)return;
      if(!links.has(item))links.set(item,{id:area.id,code:area.code,name:area.name,services:[]});
      if(service)links.get(item).services.push(service);
    }
    function bindSelection(selection,service) {
      if(!selection?.fileId||!Array.isArray(selection.items))return;
      const items=selection.items.map(obj=>byId.get(key(selection.fileId,obj.id)));
      if(items.some(item=>!item||!current(selection,originals.get(item).source)))return;
      for(const item of items)bind(item,service);
    }
    const anchor=area.services.find(s=>s.id===area.anchorSectionId);
    bindSelection(area.selection);
    for(const service of area.services) {
      const selection=service.takeoff||area.selection;
      if(selection){bindSelection(selection,service);continue;}
      const raw=anchor||service,source=raw.source;
      if(!source?.fileId||!current(source,metadata.get(source.fileId)))continue;
      const item=byObject.get(key(source.fileId,source.objectId||raw.id));
      bind(item||add(raw,'sections'),service);
    }
    for(const [item,link] of links)item.areas.push(link);
  }
  const sources=[];
  for(const source of active.values()){
    if(!source.items.length)continue;
    const counts=new Map();
    for(const item of source.items){
      counts.set(item.layer,(counts.get(item.layer)||0)+1);
      if(metersPerUnit)item.profile=pipeProfile(originals.get(item),structures);
    }
    source.layers=Array.from(counts,([name,count])=>({name,count}))
      .sort((a,b)=>a.name.localeCompare(b.name,'pt-BR',{numeric:true}));
    sources.push(source);
  }
  return {sources,metersPerUnit};
}

// Spatial index for files and for long polylines. Splitting longest extent
// avoids a quadratic scan for dense alignments that share X or Y ranges.
function box(points,item) {
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const [x,y] of points){
    x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
  }
  return {x0,y0,x1,y1,points,item};
}
function index(rows) {
  if(rows.length<=8)return {rows};
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const r of rows){
    x0=Math.min(x0,r.x0);x1=Math.max(x1,r.x1);y0=Math.min(y0,r.y0);y1=Math.max(y1,r.y1);
  }
  rows.sort(x1-x0>y1-y0?(a,b)=>a.x0-b.x0+a.x1-b.x1:(a,b)=>a.y0-b.y0+a.y1-b.y1);
  const mid=rows.length>>1;
  return {x0,y0,x1,y1,left:index(rows.slice(0,mid)),right:index(rows.slice(mid))};
}
const within=(a,b,pad)=>a.x1+pad>=b.x0&&a.y1+pad>=b.y0&&b.x1+pad>=a.x0&&b.y1+pad>=a.y0;
function query(node,target,pad,visit) {
  if(node.rows){
    for(const row of node.rows)if(within(target,row,pad))visit(row);
  }else if(within(target,node,pad)){
    query(node.left,target,pad,visit);
    query(node.right,target,pad,visit);
  }
}
function edges(shape){
  if(shape.edges)return shape.edges;
  const p=shape.points,list=[];
  for(let i=1;i<p.length;i++)if(!same(p[i-1],p[i]))list.push(box([p[i-1],p[i]]));
  if(shape.item.closed&&!same(p.at(-1),p[0]))list.push(box([p.at(-1),p[0]]));
  if(!list.length)list.push(box([p[0],p[0]]));
  return shape.edges=list;
}

const clamp=t=>Math.min(1,Math.max(0,t));
const lerp=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])];
function foot(p,a,b){
  const dx=b[0]-a[0],dy=b[1]-a[1];
  return lerp(a,b,clamp(((p[0]-a[0])*dx+(p[1]-a[1])*dy)/(dx*dx+dy*dy||1)));
}
function inside(shape,[x,y]) {
  if(!shape.item.closed)return false;
  let result=false;
  const p=shape.points;
  for(let i=0,j=p.length-1;i<p.length;j=i++){
    const [u,v]=p[i],[s,t]=p[j];
    if((v>y)!==(t>y)&&x<u+(y-v)*(s-u)/(t-v))result=!result;
  }
  return result;
}

function vertical(a,b,t,u){
  if(!a||!b)return null;
  const zA=a.start+t*(a.end-a.start),zB=b.start+u*(b.end-b.start);
  // Assumes a common vertical datum, straight grade and internal diameters.
  // A positive vertical gap at this point does not certify a clear corridor.
  const clearance=Math.max(zB-zA-a.diameter,zA-zB-b.diameter)-a.wall-b.wall;
  return {zA,zB,clearance,conflict:clearance<=EPS};
}

const pointKey=p=>key(Math.round(p[0]*1e6),Math.round(p[1]*1e6));

// A crossing drawn with intermediate vertices has four alternating incident
// rays. A tangency or a T-junction is a contact, not a through crossing.
function through(point,left,right) {
  if(left.points.length<2||right.points.length<2)return false;
  const rays=[],location=box([point]);
  for(const [side,path] of [left,right].entries()){
    path.index??=index(edges(path).slice());
    query(path.index,location,EPS,edge=>{
      const [p,q]=edge.points;
      if(!same(point,foot(point,p,q)))return;
      for(const end of edge.points)if(!same(point,end))
        rays.push({side,angle:Math.atan2(end[1]-point[1],end[0]-point[0])});
    });
  }
  rays.sort((a,b)=>a.angle-b.angle);
  return rays.length===4&&rays.every((ray,i)=>ray.side!==rays[(i+1)%4].side);
}

function compare(left,right,pad,check,send) {
  const {item:a}=left,{item:b}=right;
  let nearest=null,station=0;
  const intersections=new Map(),overlaps=[],ends=new Set();
  function meet(kind,point,profile=null){
    // A vertex shared by adjacent segments must produce a single issue.
    const k=pointKey(point);
    if(!intersections.has(k)||kind==='cross')
      intersections.set(k,{kind,point,pointA:point,pointB:point,distance:0,vertical:profile});
  }
  function approach(pointA,pointB){
    const distance=Math.hypot(pointA[0]-pointB[0],pointA[1]-pointB[1]);
    if(distance<=EPS)meet('touch',pointA);
    else if(distance<=pad&&(!nearest||distance<nearest.distance))
      nearest={kind:'near',point:midpoint(pointA,pointB),pointA,pointB,distance,vertical:null};
  }
  function intersect([p,q],[r,s]){
    const dx=q[0]-p[0],dy=q[1]-p[1],ux=s[0]-r[0],uy=s[1]-r[1];
    const hx=r[0]-p[0],hy=r[1]-p[1],det=dx*uy-dy*ux,den=dx*dx+dy*dy;
    const d=Math.sqrt(den),e=Math.hypot(ux,uy);
    if(Math.abs(det)>1e-13*d*e){
      const t=(hx*uy-hy*ux)/det,u=(hx*dy-hy*dx)/det;
      if(t>=0&&t<=1&&u>=0&&u<=1){
        const interior=Math.min(t*d,(1-t)*d,u*e,(1-u)*e)>EPS;
        meet(interior?'cross':'touch',lerp(p,q,t),interior?vertical(a.profile,b.profile,t,u):null);
        return;
      }
    }else if(d&&e&&Math.abs(hx*dy-hy*dx)<=EPS*d){
      const t=(hx*dx+hy*dy)/den,u=t+(ux*dx+uy*dy)/den;
      const lo=Math.max(0,Math.min(t,u)),hi=Math.min(1,Math.max(t,u));
      if((hi-lo)*d>EPS){
        const from=lerp(p,q,lo),to=lerp(p,q,hi);
        ends.add(pointKey(from));ends.add(pointKey(to));
        overlaps.push({start:station+lo*d,end:station+hi*d,from,to});
        return;
      }
    }
    approach(p,foot(p,r,s));approach(q,foot(q,r,s));
    approach(foot(r,p,q),r);approach(foot(s,p,q),s);
  }
  right.index??=index(edges(right));
  for(const element of edges(left)){
    check();
    query(right.index,element,pad,other=>{check();intersect(element.points,other.points);});
    const [p,q]=element.points;
    station+=Math.hypot(p[0]-q[0],p[1]-q[1]);
  }
  // Merge adjacent runs along the same path. Keep separate shared runs and
  // place each marker on an actual segment, including around bends.
  overlaps.sort((a,b)=>a.start-b.start);
  for(let i=0;i<overlaps.length;){
    let j=i,last=overlaps[i].end;
    while(++j<overlaps.length&&overlaps[j].start<=last+EPS)last=Math.max(last,overlaps[j].end);
    const at=(overlaps[i].start+last)/2;
    while(i<j-1&&overlaps[i].end<at)i++;
    const part=overlaps[i];
    meet('overlap',lerp(part.from,part.to,clamp((at-part.start)/(part.end-part.start))));
    i=j;
  }
  for(const [k,h] of intersections)if(h.kind==='touch'){
    if(ends.has(k))intersections.delete(k);
    else if(through(h.point,left,right))h.kind='cross';
  }
  if(!intersections.size){
    if(inside(left,b.points[0]))meet('inside',b.points[0]);
    else if(inside(right,a.points[0]))meet('inside',a.points[0]);
    else if(nearest)send(nearest);
  }
  for(const hit of intersections.values())send(hit);
}

// No write path: these are review candidates, never a new section, budget,
// predecessor or automatic approval. Stop on dense pathological drawings.
export function projectClashes(catalog,{fileA,fileB,layerA='',layerB='',tolerance=0,limit=500}={}) {
  const result={hits:[],pairs:0,truncated:false};
  const left=catalog.sources.find(s=>s.fileId===fileA),right=catalog.sources.find(s=>s.fileId===fileB);
  if(!left||!right||fileA===fileB)return result;
  if(!Number.isFinite(tolerance)||tolerance<0||tolerance>50)throw Error('Informe uma proximidade de 0 a 50 metros.');
  const scale=catalog.metersPerUnit;
  if(tolerance&&!scale)throw Error('É preciso uma escala válida para comparar distâncias em metros.');
  const pad=tolerance/(scale||1)+EPS;
  const cap=Number.isInteger(limit)?Math.max(1,Math.min(limit,2000)):500;
  const pick=(source,layer)=>source.items.filter(i=>!layer||i.layer===layer).map(i=>box(i.points,i));
  const candidates=index(pick(right,layerB));
  const stop=Symbol();
  let budget=500000;
  function check(){if(--budget<0)throw stop;}
  try{
    for(const item of pick(left,layerA)){
      query(candidates,item,pad,other=>{
        check();result.pairs++;
        compare(item,other,pad,check,hit=>{
          if(result.hits.length>=cap)throw stop;
          const a=item.item,b=other.item;
          const id=key(...[key(a.fileId,a.id),key(b.fileId,b.id)].sort(),...hit.point.map(v=>v.toFixed(6)));
          result.hits.push({...hit,a,b,id,distance:hit.distance*(scale||1)});
        });
      });
    }
  }catch(e){
    if(e!==stop)throw e;
    result.truncated=true;
  }
  result.hits.sort((a,b)=>Number(!!b.vertical?.conflict)-Number(!!a.vertical?.conflict)||a.distance-b.distance);
  return result;
}
