import {networkKinds} from './networks.js';
import {drawingGeometry} from './drawingSources.js';
import {visionLayers} from './visionLayers.js';
import {preparePaths} from './visionFrame.js';
import {atDistance} from './visionNavigation.js';
import {azimuth,sightLine} from './visionGuide.js';

const valid=p=>p.points.length&&p.points.every(([x,y])=>Number.isFinite(x)&&Number.isFinite(y));
const eyeHeight=1.6;

// The same IDs and revision filters as the field guide, without manufacturing
// a centreline from a polygon or joining separate parts of a service.
export function remoteProject(data,fileId=''){
  const guide=visionLayers(data,'guide',{fileId}).filter(valid);
  const cad=visionLayers(drawingGeometry(data,fileId,true),'project',{pipeAxes:true}).filter(valid);
  const ids=new Set(guide.map(p=>p.id));
  const others=cad.filter(p=>(!fileId||p.fileId===fileId)&&!ids.has(p.id));
  const paths=preparePaths((guide.length?guide:others).map(p=>({...p,color:networkKinds.has(p.kind)?p.color:'#59ffda',cadOnly:!guide.length})));
  return {paths,context:preparePaths(cad)};
}

export function remoteSelection(paths,initial={}){
  // A requested service or revision that no longer exists is an explicit
  // empty state. Never show the first unrelated service under that name.
  if(initial.navTarget)return paths.find(p=>p.id===initial.navTarget);
  if(initial.sectionId)return paths.find(p=>p.serviceId===initial.sectionId);
  if(initial.areaId)return paths.find(p=>p.areaId===initial.areaId);
  return paths.find(p=>p.points.length>1&&p.serviceId)||
    paths.find(p=>p.points.length>1&&!p.closed)||paths.find(p=>p.points.length>1)||paths[0];
}

export function remoteDestination(item,fileId=''){
  if(item?.pointTarget)return {fileId:item.fileId,pointTarget:item.pointTarget,navTarget:item.id};
  return {fileId:fileId||item?.fileId||'',navTarget:item?.cadOnly?undefined:item?.id,areaId:item?.areaId,sectionId:item?.serviceId};
}

// Coordinates never reach watchLocation(), a diary entry or a survey mark.
// The station lies on the chosen alignment. Look ahead a few metres so the
// view follows bends naturally, without cutting across the route itself.
export function remoteStation(path,progress=0,free=null){
  if(!path)return null;
  const item=path.item;
  if(free){
    const {station:{easting,northing},target}=free;
    const sight=sightLine([easting,northing],target,eyeHeight);
    if(!sight||sight.distance>180)return null;
    return {station:{easting,northing},item,point:target,heading:sight.heading,bearing:sight.heading,pitch:sight.pitch,
      free:true,eyeHeight,walk:0,shift:0};
  }
  if(!path.length){
    const [easting,northing]=path.points[0];
    return {item,station:{easting,northing:northing-8},point:[easting,northing],eyeHeight,
      walk:0,bearing:0,heading:0,pitch:-11.3,shift:0};
  }
  const walk=Math.min(path.length,Math.max(0,progress));
  const {point,heading}=atDistance(path,walk);
  const [easting,northing]=point;
  const [x,y]=atDistance(path,walk+4).point;
  const ahead=Math.hypot(x-easting,y-northing);
  const bearing=ahead>.02?azimuth(x-easting,y-northing):heading;
  const pitch=-Math.max(7.5,Math.atan2(eyeHeight,Math.max(.8,Math.min(path.length-walk,12)))*180/Math.PI);
  return {station:{easting,northing},item,point,eyeHeight,walk,heading,bearing,pitch,shift:0};
}

export function remoteContext(context,paths,active){
  const ids=new Set([active?.id]);
  const layers=[];
  for(const p of [...context,...paths]){
    if(ids.has(p.id)||p.pointTarget)continue;
    ids.add(p.id);
    layers.push({...p,color:p.kind==='lots'?'#e2dfb8':p.kind==='trecho'?'#a9b5bd':p.color});
  }
  return layers;
}
