import {azimuth,hasNorth} from './visionGuide.js';
import {headingOf} from './visionPose.js';
import {clipLine} from './visionFrame.js';

const rad=Math.PI/180;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const turn=(a,b)=>((b-a+540)%360+360)%360-180;
const pointAt=(s,d)=>[s.a[0]+s.dx*d,s.a[1]+s.dy*d];

// Only walk the edges of the chosen geometry. Never join disconnected objects,
// invent a centreline through an area, or infer a safe path to a utility.
export function routeLine(item,reverse=false){
  if(!item?.points?.length||item.points.some(p=>!Number.isFinite(p[0])||!Number.isFinite(p[1])))return null;
  const points=item.points.filter((p,i,a)=>!i||Math.hypot(p[0]-a[i-1][0],p[1]-a[i-1][1])>1e-6);
  const first=points[0],last=points.at(-1);
  if(item.closed&&Math.hypot(first[0]-last[0],first[1]-last[1])>1e-6)points.push(first);
  if(reverse)points.reverse();
  const segments=[];
  let length=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],x=b[0]-a[0],y=b[1]-a[1],len=Math.hypot(x,y);
    segments.push({a,b,len,dx:x/len,dy:y/len,start:length,end:length+len,heading:azimuth(x,y)});
    length+=len;
  }
  return {item,reverse,points,length,segments};
}

export function atDistance(route,d){
  if(!route.segments.length)return {point:route.points[0],heading:0};
  const distance=clamp(d,0,route.length);
  let lo=0,hi=route.segments.length-1;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(route.segments[mid].end<=distance)lo=mid+1;else hi=mid;
  }
  const s=route.segments[lo];
  return {point:pointAt(s,distance-s.start),heading:s.heading};
}

export function locateRoute(route,fix,knownProgress,lastGPSProgress){
  if(!route||!Number.isFinite(fix?.easting)||!Number.isFinite(fix?.northing))return null;
  const {easting:x,northing:y}=fix;
  let nearest=route.points[0],offset=Math.hypot(x-nearest[0],y-nearest[1]),progress=0;
  // Simulation knows the station explicitly, even at a crossing or when
  // start and finish coincide. A real GPS always uses the measured fix.
  if(fix.source!=='gps'&&Number.isFinite(knownProgress)){
    progress=clamp(knownProgress,0,route.length);
    nearest=atDistance(route,progress).point;
    offset=Math.hypot(x-nearest[0],y-nearest[1]);
  }else for(const s of route.segments){
    const d=clamp((x-s.a[0])*s.dx+(y-s.a[1])*s.dy,0,s.len);
    const p=pointAt(s,d),dist=Math.hypot(x-p[0],y-p[1]);
    if(dist<offset){
      offset=dist;progress=s.start+d;nearest=p;
    }
  }
  const uncertainty=Math.max(0,fix.accuracy||0);
  // A closed route starts and ends at one coordinate. Round-off or GPS
  // noise at that point must not show "Fim" when opening the guide.
  if(fix.source==='gps'&&route.item.closed&&route.length>0){
    const threshold=Math.min(route.length/8,Math.max(1,uncertainty));
    const origin=route.points[0];
    if(Math.hypot(x-origin[0],y-origin[1])<=threshold){
      if(lastGPSProgress>route.length*.75&&progress<=threshold)progress=route.length;
      else if(!(lastGPSProgress>route.length*.75)&&route.length-progress<=threshold)progress=0;
    }
  }
  const remaining=Math.max(0,route.length-progress);
  const off=offset>Math.max(5,uncertainty);
  const near=offset<=Math.max(2,uncertainty)&&remaining<=Math.max(2,uncertainty);
  const destination=route.points.at(-1);
  // The next waypoint lies ON the measured polyline. Look ahead up to 15 m,
  // stopping at a pronounced change of heading instead of cutting the corner.
  const step=clamp(8+uncertainty,8,15);
  let ahead=Math.min(progress+step,route.length);
  let bend=null;
  for(let i=1;i<route.segments.length;i++){
    const s=route.segments[i];
    if(s.start<=progress+1)continue;
    if(s.start>progress+40)break;
    const delta=turn(route.segments[i-1].heading,s.heading);
    if(Math.abs(delta)<25)continue;
    bend={distance:s.start-progress,turn:delta};
    ahead=Math.min(ahead,s.start);break;
  }
  const target=off?nearest:atDistance(route,ahead).point;
  const distance=Math.hypot(target[0]-x,target[1]-y);
  return {offset,progress,remaining,nearest,off,near,target,destination,distance,bend,
    bearing:distance>1e-6?azimuth(target[0]-x,target[1]-y):null};
}

export function routeTurn(position,heading){
  return position?.bearing!=null&&Number.isFinite(heading)?turn(heading,position.bearing):null;
}

// Navigation thresholds are display rules. Position uncertainty is not a
// measure of survey quality. Do not keep drawing an old fix while walking.
export function navigationQuality(fix,pose,{manual=false,now=Date.now()}={}){
  if(!fix)return 'Sem posição';
  if(fix.source==='gps'){
    if(!Number.isFinite(fix.timestamp)||now-fix.timestamp>10000||fix.timestamp>now+2000)return 'Posição antiga';
    if(!(fix.accuracy>0&&fix.accuracy<=15))return 'GPS impreciso';
  }
  if(!manual&&(!hasNorth(pose)||headingOf(pose)===null||pose.headingAccuracy>35))return 'Sem rumo confiável';
  return '';
}

// Perspective polygons are clipped in the same metric ground plane as the CAD.
// Radius clipping uses an inscribed polygon, not screen-space chevrons that
// could float over the horizon or leak outside the calibrated control hull.
function clipPolygon(poly,planes){
  let list=poly;
  for(const [a,b,c] of planes){
    if(list.length<3)return [];
    let q=list.at(-1),pq=a*q[0]+b*q[1]+c;
    const result=[];
    for(const p of list){
      const pp=a*p[0]+b*p[1]+c;
      if((pp>=0)!==(pq>=0)){
        const k=pq/(pq-pp);
        result.push([q[0]+(p[0]-q[0])*k,q[1]+(p[1]-q[1])*k]);
      }
      if(pp>=0)result.push(p);
      q=p;pq=pp;
    }
    list=result;
  }
  return list;
}
export function routeRibbon(route,frame){
  const {planes,h,objects}=frame;
  if(!h||!route||!objects.some(o=>o.item.id===route.item.id&&o.lines?.length))return [];
  const limits=[...planes];
  if(planes.disk){
    const {easting:x,northing:y,radius}=planes.disk;
    for(let i=0;i<24;i++){
      const a=Math.cos(i*Math.PI/12),b=Math.sin(i*Math.PI/12);
      limits.push([a,b,radius*Math.cos(Math.PI/24)-a*x-b*y]);
    }
  }
  function project([x,y]){
    const z=h[6]*x+h[7]*y+h[8];
    return [(h[0]*x+h[1]*y+h[2])/z,(h[3]*x+h[4]*y+h[5])/z];
  }
  const shapes=[];
  function add(pts,arrow){
    const poly=clipPolygon(pts,limits);
    if(poly.length<3)return;
    const projected=poly.map(project);
    if(!projected.every(p=>p.every(Number.isFinite)))return;
    shapes.push({arrow,poly:projected});
  }
  let count=0;
  for(const s of route.segments){
    const clipped=clipLine(s.a,s.b,planes);
    if(!clipped)continue;
    const along=p=>(p[0]-s.a[0])*s.dx+(p[1]-s.a[1])*s.dy;
    const start=along(clipped[0]),end=along(clipped[1]);
    const at=(d,w)=>[s.a[0]+s.dx*d+w*s.dy,s.a[1]+s.dy*d-w*s.dx];
    add([at(start,-.75),at(end,-.75),at(end,.75),at(start,.75)],false);
    // A fixed interval in metres keeps markers locked to the ground.
    for(let d=Math.ceil((s.start+start-2)/5)*5+2-s.start;d<=end&&count<100;d+=5){
      const tip=at(d,0),tail=at(d-1,0);
      if(Math.hypot(...project(tip).map((v,k)=>v-project(tail)[k]))<2)continue;
      add([tip,at(d-1,-.58),at(d-.55,0),at(d-1,.58)],true);count++;
    }
  }
  return shapes;
}
export function paintRibbon(ctx,route,frame,opacity=1){
  // The road guidance ribbon does not represent pipe width.
  if(route?.item.pipe||route?.item.hydraulic)return;
  const shapes=routeRibbon(route,frame);
  if(!shapes.length)return;
  ctx.save();ctx.lineJoin='round';
  for(const arrows of [false,true])for(const {poly,arrow} of shapes){
    if(arrow!==arrows)continue;
    ctx.beginPath();for(const p of poly)ctx.lineTo(...p);ctx.closePath();
    ctx.globalAlpha=opacity;
    ctx.fillStyle=arrow?'#ffffff':'rgba(0,151,143,.56)';
    ctx.strokeStyle=arrow?'rgba(0,39,50,.75)':'rgba(106,255,213,.85)';
    ctx.lineWidth=arrow?1.45:1;ctx.fill();ctx.stroke();
  }
  ctx.restore();
}

// Keep test movement completely separate from geolocation and field records.
export function walkRoute(sample,route,progress){
  const {point,heading}=atDistance(route,progress);
  const a=heading*rad,shift=.85;
  const station={easting:point[0]-shift*Math.cos(a),northing:point[1]+shift*Math.sin(a)};
  return {...sample,station,heading,shift,point,bearing:heading+4,pitch:-12,walk:progress};
}
