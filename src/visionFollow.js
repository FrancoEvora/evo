import {useLayoutEffect,useState} from 'react';
import {advanceWalk} from './visionWalk.js';
import {navigationQuality} from './visionNavigation.js';

// Update once per external fix. Never feed corrected display coordinates back
// into location watches, field records, target measurements or control points.
export function useWalk(fix,route){
  const [walk,update]=useState(null);
  useLayoutEffect(()=>update(previous=>advanceWalk(previous,fix,route)),[fix,route]);
  return fix&&walk&&!navigationQuality(walk.fix,null,{manual:true})?walk:null;
}
function validWalk(walk){
  const fix=walk?.fix;
  return fix?.source==='gps'&&[walk.startedAt,fix.easting,fix.northing,fix.accuracy].every(Number.isFinite)&&
    !navigationQuality(fix,null,{manual:true});
}
export function canFollow(station,walk){
  const fix=walk?.fix;
  return !!station?.anchor&&validWalk(walk)&&Math.hypot(station.easting-fix.easting,station.northing-fix.northing)<=Math.max(15,fix.accuracy*2);
}
export function startFollowing(station,walk){
  return canFollow(station,walk)?{...station,origin:{x:walk.fix.easting,y:walk.fix.northing,startedAt:walk.startedAt}}:station;
}
export function followedStation(station,walk){
  if(!station?.origin)return station;
  if(!validWalk(walk)||walk.startedAt!==station.origin.startedAt)return null;
  return {...station,easting:station.easting+(walk.fix.easting-station.origin.x),
    northing:station.northing+(walk.fix.northing-station.origin.y),sample:walk.fix};
}
export function freezeStation(station){
  if(!station)return null;
  const {origin,sample,...pose}=station;
  return pose;
}
