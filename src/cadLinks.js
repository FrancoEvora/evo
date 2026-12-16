import {activeSections} from './areaSchema.js';
// Proximity between the imported XY representation and a management section.
// A shared corridor is a review hint, never an allocation of project quantities.
export const infrastructure = {
  drenagem:'Drenagem', agua:'Água', esgoto:'Esgoto',
  energia:'Energia', rede:'Rede', pavimentacao:'Pavimentação'
};

// Resolve the physical selection, never a particular service's quantity.
// Keep objects separate so the gaps between polygons do not become edges.
function locator(data) {
  const ref=data.mapReference;
  if(ref?.coordinateMode!=='meters'||!Number.isFinite(ref.metersPerUnit)||ref.metersPerUnit<=0) return ()=>[];
  const areas=new Map((data.workAreas||[]).map(a=>[a.id,a]));
  let objects;
  return section=>{
    const area=areas.get(section?.areaId);
    const selection=area?area.selection:section?.takeoff;
    if(selection){
      objects??=new Map(['roads','lots','cadDetails'].flatMap(key=>(data[key]||[]).map(item=>[item.id,item])));
      const parts=[];
      for(const item of selection.items){
        const obj=objects.get(item.id);
        if(!obj?.points?.length || (selection.fileId && obj.source?.fileId!==selection.fileId) ||
           (selection.sha256 && obj.source?.sha256!==selection.sha256) ||
           (selection.revision!=null && obj.source?.revision!==selection.revision)) return [];
        parts.push({points:obj.points,filled:selection.baseUnit==='m²',id:item.id});
      }
      return parts;
    }
    const anchor=area?data.sections.find(s=>s.id===area.anchorSectionId):section;
    const points=anchor?.points;
    return points?.length>1 && points.some(([x,y])=>x!==points[0][0] || y!==points[0][1]) ? [{points}] : [];
  };
}

export function canLocateSection(data, section) {
  return locator(data)(section).length>0;
}

function pointDistance(p, a, b) {
  const x = b[0]-a[0], y = b[1]-a[1];
  const t = x || y ? Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y))) : 0;
  return Math.hypot(p[0]-a[0]-t*x,p[1]-a[1]-t*y);
}

const side = (a,b,p) => (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
function segmentDistance(a,b,c,d) {
  // Include interior crossings. Collinear contact is covered by the projections.
  if (side(a,b,c)*side(a,b,d)<0 && side(c,d,a)*side(c,d,b)<0) return 0;
  return Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b));
}

// Split long polylines into bounded runs to reject distant curves in one comparison.
// Adjacent runs share their endpoint. A point is handled as a degenerate edge.
function bounds(points, first=0, last=points.length-1) {
  const box = {points, first, last, x0:Infinity, y0:Infinity, x1:-Infinity, y1:-Infinity};
  for (let i=first; i<=last; i++) {
    const [x,y] = points[i];
    box.x0 = Math.min(box.x0,x); box.y0 = Math.min(box.y0,y);
    box.x1 = Math.max(box.x1,x); box.y1 = Math.max(box.y1,y);
  }
  return box;
}
function halves(box) {
  const mid = (box.first+box.last) >> 1;
  return box.children ??= [bounds(box.points,box.first,mid), bounds(box.points,mid,box.last)];
}

function within(a,b,limit) {
  if (a.x1+limit<b.x0 || b.x1+limit<a.x0 || a.y1+limit<b.y0 || b.y1+limit<a.y0) return Infinity;
  if (b.last-b.first>a.last-a.first) return within(b,a,limit);
  if (a.last-a.first>8) {
    const [left,right] = halves(a);
    const first = within(left,b,limit);
    return first===0 ? 0 : Math.min(first,within(right,b,Math.min(limit,first)));
  }
  let best = Infinity;
  for(let i=a.first; i<Math.max(a.last,a.first+1); i++) {
    for(let j=b.first; j<Math.max(b.last,b.first+1); j++) {
      const distance = segmentDistance(a.points[i],a.points[Math.min(i+1,a.last)],
        b.points[j],b.points[Math.min(j+1,b.last)]);
      if (distance===0) return 0;
      if (distance<=limit && distance<best) best=distance;
    }
  }
  return best;
}

function contains(box,[x,y]){
  if(x<box.x0||x>box.x1||y<box.y0||y>box.y1) return false;
  let inside=false;
  for(let i=1;i<box.points.length;i++){
    const [ax,ay]=box.points[i-1], [bx,by]=box.points[i];
    if((ay>y)!==(by>y) && x<ax+(y-ay)*(bx-ax)/(by-ay)) inside=!inside;
  }
  return inside;
}
const prepare=parts=>parts.map(part=>({filled:part.filled,box:bounds(part.points)}));
function distanceTo(parts,candidate,limit){
  let best=Infinity;
  for(const {box,filled} of parts){
    if(filled && contains(box,candidate.points[0])) return 0;
    best=Math.min(best,within(box,candidate,Math.min(limit,best)));
    if(best===0) break;
  }
  return best;
}

export function nearbyInfrastructure(data, section, radiusMeters, candidates) {
  if (!Number.isFinite(radiusMeters) || radiusMeters<0) return [];
  const locate=locator(data),parts=locate(section);
  if(!parts.length) return [];
  const scale = data.mapReference.metersPerUnit;
  const limit = radiusMeters/scale;
  const selected=prepare(parts),others=[];
  const visited=new Set([section.areaId]);
  for(const s of activeSections(data)){
    if(s.id===section.id || (s.areaId && visited.has(s.areaId))) continue;
    if(s.areaId) visited.add(s.areaId);
    const other=locate(s);
    if(other.length) others.push({section:s,parts:prepare(other)});
  }
  // The infrastructure list excludes the defining objects themselves. In
  // Quantitativos they must remain selectable for services of this same area.
  const result = [], seen = new Set(candidates ? [] : parts.map(p=>p.id).filter(Boolean));
  for(const detail of candidates || data.cadDetails || []) {
    if (!Object.hasOwn(infrastructure,detail.semantic) || !detail.points?.length || seen.has(detail.id)) continue;
    const box = bounds(detail.points);
    const distance = distanceTo(selected,box,limit);
    if (!Number.isFinite(distance)) continue;
    seen.add(detail.id);
    const shared = others.find(other=>Number.isFinite(distanceTo(other.parts,box,limit)));
    const type = detail.source?.sourceType;
    const kind = type==='structure' || detail.points.length===1 ? 'Dispositivo' :
      type==='pipe' ? 'Tubo' : detail.closed ? 'Contorno' : 'Traçado';
    result.push({detail,kind,distanceMeters:distance*scale,sharedWith:shared?.section.name || null});
  }
  return result.sort((a,b)=>a.distanceMeters-b.distanceMeters);
}
