// Proximity between the imported XY representation and a management section.
// A shared corridor is a review hint, never an allocation of project quantities.
export const infrastructure = {
  drenagem:'Drenagem', agua:'Água', esgoto:'Esgoto',
  energia:'Energia', rede:'Rede', pavimentacao:'Pavimentação'
};

export function canLocateSection(data, section) {
  const ref = data.mapReference;
  return ref?.coordinateMode === 'meters' && Number.isFinite(ref.metersPerUnit) &&
    ref.metersPerUnit > 0 && section?.points?.length > 1 &&
    section.points.some(([x,y]) => x !== section.points[0][0] || y !== section.points[0][1]);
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

export function nearbyInfrastructure(data, section, radiusMeters) {
  if (!canLocateSection(data,section) || !Number.isFinite(radiusMeters) || radiusMeters<0) return [];
  const scale = data.mapReference.metersPerUnit;
  const limit = radiusMeters/scale;
  const selected = bounds(section.points);
  const others = data.sections.filter(s=>s.id!==section.id && canLocateSection(data,s))
    .map(s=>({section:s,box:bounds(s.points)}));
  const result = [], seen = new Set();
  for(const detail of data.cadDetails || []) {
    if (!Object.hasOwn(infrastructure,detail.semantic) || !detail.points?.length || seen.has(detail.id)) continue;
    const box = bounds(detail.points);
    const distance = within(selected,box,limit);
    if (!Number.isFinite(distance)) continue;
    seen.add(detail.id);
    const shared = others.find(other=>Number.isFinite(within(other.box,box,limit)));
    const type = detail.source?.sourceType;
    const kind = type==='structure' || detail.points.length===1 ? 'Dispositivo' :
      type==='pipe' ? 'Tubo' : detail.closed ? 'Contorno' : 'Traçado';
    result.push({detail,kind,distanceMeters:distance*scale,sharedWith:shared?.section.name || null});
  }
  return result.sort((a,b)=>a.distanceMeters-b.distanceMeters);
}
