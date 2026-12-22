import {networkStyles} from './networks.js';
import {canLocate} from './geoRecords.js';
import {visionLayers} from './visionLayers.js';
import {preparePaths} from './visionFrame.js';
import {sightLine} from './visionGuide.js';
import {atDistance,locateRoute,navigationQuality,routeLine} from './visionNavigation.js';
import {headingOf,gridOffset} from './visionPose.js';

export const trialEnabled=data=>!data?.demo&&data?.visionTrial?.version===1&&
  typeof data.visionTrial.roadId==='string'&&typeof data.visionTrial.street==='string'&&
  Array.isArray(data.cadDetails)&&Array.isArray(data.roads)&&data.roads.some(r=>r.id===data.visionTrial.roadId)&&canLocate(data);

const radians=Math.PI/180;
const roadLimit=35;
export const trialPalette={street:'#89ffdc',pipe:networkStyles.drenagem.bright,pit:'#ffac4a',inlet:'#ffea59'};

// Offset the two imaginary kerbs in metres. Keep the original centreline as
// the only reference for chainage, alignment, and the distance to the street.
export function kerb(route,offset){
  return route.points.map(([x,y],i)=>{
    const a=route.segments[Math.max(0,i-1)],b=route.segments[Math.min(route.segments.length-1,i)];
    const k=offset/Math.max(.5,1+a.dx*b.dx+a.dy*b.dy);
    return [x+k*(a.dy+b.dy),y-k*(a.dx+b.dx)];
  });
}

export function trialScene(data){
  if(!trialEnabled(data))return null;
  const guide=visionLayers(data,'guide');
  const axis=guide.find(item=>item.id==='cad:'+data.visionTrial.roadId);
  const route=routeLine(axis);
  if(!(route?.length>=20))return null;
  const width=data.visionTrial.width;
  if(!Number.isFinite(width)||width<2||width>30)return null;
  const edges=[-1,1].map(side=>({id:'edge:'+side,points:kerb(route,side*width/2),
    label:'Limite fictício da pista',color:trialPalette.street,trialKind:'edge'}));
  const nodes=new Map(data.cadDetails.map(item=>['cad:'+item.id,item.drainage]));
  const network=[];
  for(const item of guide){
    if(item.id.startsWith('cad:trial-utility-')&&Object.hasOwn(networkStyles,item.kind)){
      const marker=item.points.length===1;
      network.push({...item,trialKind:marker?'node':'utility',marker});
      continue;
    }
    const d=nodes.get(item.id);
    const kind=item.pipe?'pipe':d?.kind==='GRELHA'?'inlet':d?.kind==='PV'?'pit':d?.kind==='RAMAL'?'branch':null;
    if(!kind)continue;
    const marker=kind==='inlet'||kind==='pit';
    network.push({...item,label:d?.label||item.label,trialKind:kind,
      color:trialPalette[kind]||trialPalette.pipe,dash:kind==='branch',marker});
  }
  return {route,paths:preparePaths([...edges,...network.filter(p=>!p.marker),...network.filter(p=>p.marker)])};
}

export function trialLocation(route,reading,now=Date.now()){
  const fix=reading?.fix;
  if(reading?.mode!=='field'||!fix||fix.source!=='gps'||navigationQuality(fix,null,{manual:true,now}))return null;
  const position=locateRoute(route,fix);
  if(!position||position.offset>roadLimit)return null;
  return {fix,position};
}

// A camera-only test is deliberately independent of the GPS. The synthetic
// observer stays on a virtual sidewalk, looking at a point on the same road.
export function virtualObserver(route){
  const sample=atDistance(route,route.length/2),angle=sample.heading*radians;
  return {easting:sample.point[0]-4.5*Math.cos(angle),northing:sample.point[1]+4.5*Math.sin(angle)};
}

export function trialHeading(data,fix,pose,declination=0){
  if(!fix||!pose||navigationQuality(fix,pose))return null;
  try{return headingOf(pose)+gridOffset(data,fix)+(Number.isFinite(declination)?declination:0);}
  catch{return null;}
}

// Two possible directions of sight. Select the one closest to the device
// heading or, absent a compass, the direction with more street ahead.
export function trialAim(route,fix,heading,reverse=false,eyeHeight=1.6){
  const pos=locateRoute(route,fix);
  if(!pos||pos.offset>roadLimit)return null;
  const choices=[1,-1].flatMap(sign=>{
    const available=sign>0?pos.remaining:pos.progress;
    if(available<4)return [];
    const target=atDistance(route,pos.progress+sign*Math.min(12,available)).point;
    const sight=sightLine([fix.easting,fix.northing],target,eyeHeight);
    if(!sight)return [];
    const rank=Number.isFinite(heading)?Math.cos((sight.heading-heading)*radians):available;
    return [{sign,sight,rank,target}];
  }).sort((a,b)=>b.rank-a.rank);
  const selected=choices[reverse?1:0]||choices[0];
  return selected?{...selected,canReverse:choices.length>1}:null;
}
