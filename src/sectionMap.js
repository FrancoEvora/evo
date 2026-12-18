import {drawingAreas} from './drawingSources.js';
import {visibleBounds} from './planCad.js';
import {sectionLabels} from './sectionLabels.js';
import {streetMatches} from './streetMatch.js';
import {takeoffInventory,takeoffChanged} from './takeoff.js';
import {areaRows,activeSections} from './areaSchema.js';

// Display one outline per physical location. Never insert the view into the
// ledger. A saved perimeter can be located before any service has a goal.
export function mapView(source,discipline='Todas',selected,fileId=''){
  const sections=[];
  for(const a of drawingAreas(areaRows(source),fileId)){
    const eligible=a.services.filter(s=>discipline==='Todas'||s.discipline===discipline);
    const current=eligible.find(s=>s.id===selected)||eligible[0];
    if(current){
      const anchor=a.services.find(s=>s.id===a.anchorSectionId);
      const shape=a.selection?{points:[],lengthMeters:null}:{points:anchor?.points||current.points};
      const projection=fileId&&current.takeoff?.fileId===fileId?current.takeoff:a.selection;
      sections.push({...current,displayCode:a.code,...shape,...(fileId&&projection?{displaySelection:projection}:{})});
    }else if(!a.services.length&&discipline==='Todas'){
      sections.push({id:a.id,areaId:a.id,displayCode:a.code,name:a.name,street:a.street,
        definitionOnly:true,points:[],discipline:'Sem serviço',customName:true});
    }
  }
  return {...source,sections};
}

export function mapLabels(data){
  const codes=new Map();
  if(!data.sections[0]?.displayCode)
    for(const a of areaRows(data))for(const s of a.services)codes.set(s.id,a.code);
  const labels=sectionLabels(data.sections);
  const missing=data.sections.filter(s=>!s.takeoff&&s.points.length>=2&&!labels.get(s.id).street&&s.origin!=='takeoff');
  const matches=missing.length?streetMatches(missing,data.cadDetails):new Map();
  for(const s of data.sections){
    const label=labels.get(s.id);
    label.code=s.displayCode||codes.get(s.id)||label.code;
    const match=matches.get(s.id);
    if(match){
      label.suggestion=match;
      if(!s.customName && /^Trecho \d+$/.test(label.name))label.name=match.name;
    }
    if(s.customName||s.takeoff||s.origin==='takeoff')label.name=s.name;
    if(s.areaId&&!s.definitionOnly){
      label.subtitle=[s.discipline,s.service!==s.discipline&&s.service,formatTarget(s)].filter(Boolean).join(' · ');
    }else if(s.takeoff)label.subtitle=[s.discipline,formatTarget(s)].filter(Boolean).join(' · ');
  }
  return labels;
}
export const formatTarget=s=>s.needsQuantityReview?'A conferir':s.target.toLocaleString('pt-BR',{maximumFractionDigits:3})+' '+s.unit;

// One independent path per selected CAD object. Never use a connecting line
// between disjoint polygons or interpret the perimeter as a length target.
export function sectionShapes(data){
  const shapes=new Map();
  const areas=new Map((data.workAreas||[]).map(a=>[a.id,a]));
  const services=new Map(data.sections.map(s=>[s.id,s]));
  const fromCAD=[];
  for(const s of activeSections(data)){
    const area=areas.get(s.areaId);
    const anchor=services.get(area?.anchorSectionId);
    const points=anchor?.points||s.points;
    const selection=s.displaySelection||(area?area.selection:s.takeoff);
    if(selection)fromCAD.push(area?{id:s.id,takeoff:selection,unit:selection.unit,target:selection.target}:s);
    else if(points.length)shapes.set(s.id,[{points}]);
  }
  if(!fromCAD.length)return shapes;
  const {rows}=takeoffInventory(data);
  const byId=new Map(rows.map(r=>[r.id,r]));
  for(const section of fromCAD){
    if(takeoffChanged(section,rows))continue;
    const lines=section.takeoff.items.map(ref=>byId.get(ref.id)).filter(Boolean);
    if(lines.length)shapes.set(section.id,lines.map(r=>({points:r.points,area:r.unit==='m²'})));
  }
  return shapes;
}

export function frameShapes(items,viewport,focus=false){
  const bounds=visibleBounds(items);
  if(!bounds)return null;
  const [x0,y0,x1,y1]=bounds;
  const {width,height}=viewport;
  const ratio=Math.min(width/1200,height/800)||1;
  const w=Math.max(80,width-(focus?150:84)),h=Math.max(74,height-(focus?155:124));
  const zoom=Math.min(w/(x1-x0||1)/ratio,h/(y1-y0||1)/ratio,focus?64:8);
  return {zoom,pan:{x:600-(x0+x1)*zoom/2,y:400-(y0+y1)*zoom/2}};
}

export function zoomAt(zoom,pan,next,x=600,y=400){
  return {x:x-(x-pan.x)*next/zoom,y:y-(y-pan.y)*next/zoom};
}

// Along-path midpoint, even when vertices are unevenly spaced.
export function anchorOf(shapes){
  let best;
  for(const {points} of shapes){
    if(!points.length)continue;
    let length=0;
    const edges=[];
    for(let i=1;i<points.length;i++){
      const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y,len=Math.hypot(dx,dy);
      if(len){edges.push({x,y,dx,dy,len});length+=len;}
    }
    if(best&&best.length>=length)continue;
    best={x:points[0][0],y:points[0][1],length};
    let left=length/2;
    for(const {x,y,dx,dy,len} of edges){
      if(left<=len){
        best={x:x+dx*left/len,y:y+dy*left/len,length,vertical:Math.abs(dy)>Math.abs(dx)};
        break;
      }
      left-=len;
    }
  }
  return best;
}

const overlap=(a,b)=>Math.abs(a.x-b.x)<(a.w+b.w)/2+5&&Math.abs(a.y-b.y)<(a.h+b.h)/2+4;
export function placeCodes(items,selected,{width,height},zoom,pan,showOthers=true){
  const ratio=Math.min(width/1200,height/800);
  if(!ratio)return [];
  const labels=[];
  const sorted=items.slice().sort((a,b)=>Number(b.id===selected)-Number(a.id===selected)||b.anchor.length-a.anchor.length);
  for(const {id,anchor:a,code,caption} of sorted){
    const active=id===selected;
    if(!active&&(!showOthers||a.length*zoom*ratio<53))continue;
    const x=width/2+ratio*(pan.x+a.x*zoom-600),y=height/2+ratio*(pan.y+a.y*zoom-400);
    if(x<0||x>width||y<0||y>height)continue;
    const text=active&&caption&&ratio*zoom>=1.15&&width>=450?code+' · '+caption:code;
    const w=14+text.length*7,h=active?23:19;
    const side=w/2+(width<500?5:11);
    const above=[0,-22],below=[0,22],right=[side,0],left=[-side,0];
    const offsets=a.vertical?[right,left,above,below]:[above,below,right,left];
    for(const [dx,dy] of offsets){
      const box={id,x:x+dx,y:y+dy,w,h,dx,dy,text,active,anchor:a};
      if(box.x-w/2<3||box.x+w/2>width-3||box.y-h/2<6||box.y+h/2>height-6)continue;
      if(box.y<65&&(box.x-w/2<145||box.x+w/2>width-160))continue;
      if(box.y>height-70&&Math.abs(box.x-width/2)<155+w/2)continue;
      if(box.x-w/2<67&&box.y>height-250)continue;
      if(labels.some(previous=>overlap(previous,box)))continue;
      labels.push(box);
      break;
    }
    if(labels.length>=80)break;
  }
  return labels;
}

// Calculate distance to the actual stroke. A transparent hit area on a nearby
// short section must not swallow clicks intended for a parallel road.
export function nearestSections(items,[x,y],pixelsPerUnit,tolerance){
  const hits=[];
  for(const item of items){
    let best=Infinity;
    for(const {points,area} of item.shapes){
      if(points.length===1)best=Math.min(best,Math.hypot(x-points[0][0],y-points[0][1]));
      for(let i=1;i<points.length+(area?1:0);i++){
        const [u,v]=points[i-1],p=points[i%points.length],dx=p[0]-u,dy=p[1]-v;
        const t=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)));
        best=Math.min(best,Math.hypot(x-u-t*dx,y-v-t*dy));
      }
    }
    const distance=best*pixelsPerUnit;
    if(distance<=tolerance)hits.push({id:item.id,distance});
  }
  hits.sort((a,b)=>a.distance-b.distance);
  return hits.filter(h=>h.distance<=hits[0].distance+1.25).map(h=>h.id);
}
