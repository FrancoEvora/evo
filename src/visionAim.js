import {manualPose} from './visionPose.js';
import {freshFix} from './geoRecords.js';

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];

// Align the centre of the view to a known line of sight. A relative gyro is
// enough for subsequent turns at the same station. Never invent a GPS fix.
export function alignSight(sight,pose,angle,session,now){
  if(!pose||now-pose.time>1000||!pose.right||!pose.up||!pose.forward)return {...sight};
  const roll=Math.atan2(-pose.right[2],pose.up[2])*180/Math.PI;
  return {...sight,anchor:pose,angle,session,basis:manualPose(sight.heading,sight.pitch,roll)};
}

export function alignedPose(station,pose,angle,session){
  const {anchor,basis}=station;
  if(!anchor)return manualPose(station.heading,station.pitch);
  if(!pose||session!==station.session||angle!==station.angle||
     pose.source!==anchor.source||pose.absolute!==anchor.absolute)return null;
  function rotate(v){
    const r=dot(v,anchor.right),u=dot(v,anchor.up),f=dot(v,anchor.forward);
    return basis.right.map((x,i)=>x*r+basis.up[i]*u+basis.forward[i]*f);
  }
  return {right:rotate(pose.right),up:rotate(pose.up),forward:rotate(pose.forward),
    absolute:true,source:'sight',time:pose.time};
}

// A single BL has no extent. Keep enough surrounding drawing to place the
// observer and see both ends of a short pipe. Include a nearby fresh GPS fix.
export function stationExtent(paths,fix){
  if(!paths.length)return [];
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const {bounds:[a,b,c,d]} of paths){
    x0=Math.min(x0,a);y0=Math.min(y0,b);x1=Math.max(x1,c);y1=Math.max(y1,d);
  }
  if(freshFix(fix)){
    const {easting:x,northing:y}=fix;
    if(Math.hypot(Math.max(0,x0-x,x-x1),Math.max(0,y0-y,y-y1))<=180){
      x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
    }
  }
  const mx=Math.max(6,(55-x1+x0)/2),my=Math.max(6,(55-y1+y0)/2);
  return [{bounds:[x0-mx,y0-my,x1+mx,y1+my]}];
}
