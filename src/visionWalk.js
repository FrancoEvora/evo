import {navigationQuality} from './visionNavigation.js';

const distance=(a,b)=>Math.hypot(a.easting-b.easting,a.northing-b.northing);
const between=(a,b,t)=>({easting:a.easting+t*(b.easting-a.easting),
  northing:a.northing+t*(b.northing-a.northing)});

// Display coordinates only. Keep the receiver's time, reported accuracy and
// geographic sample for declination. Omit plan x/y so this smoothed observer
// cannot be used as a field record. Never constrain it to the road centre.
function observer(raw,point){
  const {source,accuracy,timestamp,latitude,longitude,crs}=raw;
  return {source,accuracy,timestamp,latitude,longitude,crs,
    easting:point.easting,northing:point.northing};
}
function start(raw,route){
  const fix=observer(raw,raw);
  return {route,raw,fix,mean:fix,trend:fix,startedAt:raw.timestamp,distance:0,moving:false};
}

// Pass trialLocation's validated fixes, or null after any loss of position.
// All thresholds below are visual damping rules in metres and seconds.
export function advanceWalk(previous,raw,route,now=Date.now()){
  if(!route||raw?.source!=='gps'||![raw.easting,raw.northing,raw.accuracy,now].every(Number.isFinite)||
    raw.timestamp<=0||navigationQuality(raw,null,{manual:true,now}))return null;
  if(!previous||previous.route!==route||previous.fix.crs!==raw.crs)return start(raw,route);
  const {fix,pending}=previous;
  const dt=(raw.timestamp-fix.timestamp)/1000;
  if(dt>10||now-fix.timestamp>10000)return start(raw,route);
  if(raw.timestamp<=(pending?.timestamp??fix.timestamp))return previous;

  // Ignore isolated jumps, including jumps along the road. A consistent
  // cluster at a new location restarts the track, without counting the gap.
  const uncertainty=Math.max(2,Math.min(8,Math.max(raw.accuracy,fix.accuracy)));
  const jump=distance(raw,previous.raw);
  const clustered=pending&&distance(raw,pending.origin)<=uncertainty;
  if(jump>uncertainty+3*dt||clustered&&jump>uncertainty){
    const next=clustered?{...pending,count:pending.count+1,timestamp:raw.timestamp}:
      {origin:raw,count:1,timestamp:raw.timestamp};
    if(next.count>=3&&next.timestamp-next.origin.timestamp>=1000)return start(raw,route);
    return {...previous,pending:next,moving:false};
  }

  // Use time, not the number of sensor callbacks. No extrapolation between
  // fixes. Enter motion only after two readings agree on a direction.
  const mean=between(previous.mean,raw,1-Math.exp(-dt/(.4+.15*raw.accuracy)));
  const trend=between(previous.trend,mean,1-Math.exp(-dt/1.5));
  const offset=distance(mean,fix);
  const startRadius=Math.max(.65,.65*raw.accuracy);
  const continuing=previous.moving&&dt<=5;
  const dot=(mean.easting-fix.easting)*(previous.raw.easting-fix.easting)+
    (mean.northing-fix.northing)*(previous.raw.northing-fix.northing);
  // Distinguish a walk from oscillation around a stationary receiver.
  // A lower threshold after movement starts avoids stop-and-go jumps.
  const moved=continuing?
    offset>=Math.min(1,startRadius*.32)&&distance(trend,previous.trend)>=.55*dt:
    distance(trend,fix)>=startRadius*.95&&offset>=startRadius&&dot>=offset*startRadius*.45;
  const step=moved?Math.min(offset,2.5*dt):0;
  const point=moved?between(fix,mean,step/offset):fix;
  return {route,raw,mean,trend,startedAt:previous.startedAt,fix:observer(raw,point),
    distance:previous.distance+step,moving:moved||continuing&&raw.timestamp-previous.lastMotion<2000,
    lastMotion:moved?raw.timestamp:previous.lastMotion};
}
