import {drawingAreas,drawingGeometry} from './drawingSources.js';
import {areaRows} from './areaSchema.js';
import {mapView,sectionShapes} from './sectionMap.js';
import {visibleBounds} from './planCad.js';

export const MAX_ACCURACY_M=10;
const EPSILON_M=1e-7;
const validPoint=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]);

// Build once per project revision. The same one-shape-per-object rules as the
// plan apply here, including rejection of stale CAD and hidden axis proposals.
export function createFieldIndex(project,fileId=''){
  const data=drawingGeometry(project,fileId);
  const reference=data.mapReference;
  const metersPerUnit=['meters','geographic'].includes(reference?.coordinateMode)&&
    Number.isFinite(reference.metersPerUnit)&&reference.metersPerUnit>0?reference.metersPerUnit:null;
  const rows=drawingAreas(areaRows(data),fileId),areas=[];
  const obsolete=new Set((data.cadSources||[]).filter(s=>s.supersededBy).map(s=>s.fileId));
  const drawings=[...(data.roads||[]),...(data.lots||[]),...(data.cadDetails||[])]
    .filter(item=>item.points?.length&&!item.source?.supersededBy&&!obsolete.has(item.source?.fileId));
  if(metersPerUnit&&rows.length){
    const paths=sectionShapes(mapView(data,'Todas',null,fileId));
    for(const area of rows){
      const items=paths.get(area.services[0]?.id??area.id);
      if(!items?.length||items.some(s=>!s.points.length||!s.points.every(validPoint)))continue;
      const shapes=items.map(s=>({...s,bounds:visibleBounds([s]),
        kind:s.points.length===1?'point':s.area?'polygon':'line'}));
      areas.push({area,shapes});
      for(const shape of shapes)drawings.push(shape);
    }
  }
  return {areas,metersPerUnit,bounds:visibleBounds(drawings),unavailable:rows.length-areas.length};
}

function boxDistance([x,y],[left,top,right,bottom]){
  return Math.hypot(Math.max(0,left-x,x-right),Math.max(0,top-y,y-bottom));
}

// Return the projection on the actual segment, not the nearest vertex.
// Polygon interiors have distance zero but retain a vector to the boundary.
function measure({points,kind},[x,y],scale){
  const polygon=kind==='polygon';
  let nearestPoint=points[0].slice(0,2),best=Math.hypot(x-nearestPoint[0],y-nearestPoint[1]);
  let interior=false;
  for(let i=polygon?0:1;i<points.length;i++){
    const [ax,ay]=points[i?i-1:points.length-1],[bx,by]=points[i];
    const dx=bx-ax,dy=by-ay,lengthSquared=dx*dx+dy*dy;
    if(!lengthSquared)continue;
    const fraction=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/lengthSquared));
    const px=ax+fraction*dx,py=ay+fraction*dy,d=Math.hypot(x-px,y-py);
    if(d<best){best=d;nearestPoint=[px,py];}
    if(polygon&&(ay>y)!==(by>y)&&x<ax+(y-ay)*dx/dy)interior=!interior;
  }
  const meters=best*scale;
  const inside=interior&&meters>EPSILON_M;
  return {kind,nearestPoint,inside,distance:inside?0:meters,boundaryDistance:polygon?meters:null};
}

function nearestInArea({area,shapes},point,scale,limit){
  let best=null;
  for(const shape of shapes){
    if(boxDistance(point,shape.bounds)*scale>(best?.distance??limit)+EPSILON_M)continue;
    const next=measure(shape,point,scale);
    if(!best||next.distance<best.distance||
      (next.inside&&(!best.inside||next.boundaryDistance>best.boundaryDistance)))best=next;
  }
  return best&&{...best,area};
}

// Coordinates use the SVG plan frame. Only distances and accuracy use metres.
// A zero radius requests an exact manual hit. The closest object remains
// available for display even when no area can be suggested safely.
export function matchField(index,point,accuracyM=0){
  const result={matches:[],nearest:null,suggested:null,outside:false,reason:'none'};
  if(!validPoint(point)||!Number.isFinite(accuracyM)||accuracyM<0)return {...result,reason:'invalid'};
  if(!index?.metersPerUnit||!index.areas.length)return {...result,reason:'unavailable'};
  const {areas,bounds,metersPerUnit}=index;
  // A single line or point does not define a two-dimensional site envelope.
  if(bounds&&bounds[0]<bounds[2]&&bounds[1]<bounds[3])
    result.outside=boxDistance(point,bounds)*metersPerUnit>EPSILON_M;
  for(const item of areas){
    // On a large drawing only inspect paths that could make the shortlist
    // or improve on the nearest known result.
    const limit=Math.max(accuracyM,result.nearest?.distance??Infinity);
    const hit=nearestInArea(item,point,metersPerUnit,limit);
    if(!hit)continue;
    if(!result.nearest||hit.distance<result.nearest.distance)result.nearest=hit;
    if(hit.distance<=accuracyM+EPSILON_M)result.matches.push(hit);
  }
  result.matches.sort((a,b)=>a.distance-b.distance);
  const [first]=result.matches;
  if(result.outside)result.reason='outside';
  else if(accuracyM>MAX_ACCURACY_M)result.reason='accuracy';
  else if(result.matches.length>1)result.reason='ambiguous';
  else if(first?.kind==='polygon'&&(!first.inside||first.boundaryDistance<=accuracyM+EPSILON_M))
    result.reason='boundary';
  else if(first){
    result.suggested=first.area;
    result.reason='match';
  }
  return result;
}
