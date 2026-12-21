import {canLocate} from './geoRecords.js';
import {classifyVisionPosition} from './visionLocation.js';
import {nearestPath} from './visionGuide.js';

// Only suggest an existing object. A stale service link must not move the
// person to a different service just because its geometry is closer.
export function firstGuideObject(items,initial={},fix){
  if(initial.navTarget)return items.find(i=>i.id===initial.navTarget);
  const list=initial.sectionId?items.filter(i=>i.serviceId===initial.sectionId):
    initial.areaId?items.filter(i=>i.areaId===initial.areaId):items;
  if(!fix||list.length<2)return list[0];
  let closest,limit=Infinity;
  for(const item of list){
    const d=nearestPath([item],fix)?.distance;
    if(d<limit){limit=d;closest=item;}
  }
  return closest||list[0];
}

const unavailable='Sem GPS. Simulação disponível.';
const permission='Localização não autorizada. Simulação disponível.';
const waiting='Verificando sua posição…';

// A single foreground watch owns automatic decisions, independent from video.
// Session tokens also discard late permission callbacks and stale timers.
export function monitorVision(data,send,env=window){
  const doc=env.document, sensor=env.navigator?.geolocation;
  let epoch=0, running=false, watch, expiry, timeout, prior='', lastTime=0, stopped=false;
  function stop(){
    ++epoch;running=false;
    if(watch!=null){sensor?.clearWatch(watch);watch=null;}
    env.clearTimeout(expiry);env.clearTimeout(timeout);
  }
  function pause(){
    if(stopped||!running)return;
    stop();
    send({mode:prior||'waiting',paused:true,reason:'Localização em pausa.'});
  }
  function fallback(reason){
    // Never put a virtual drawing on a live field image after losing a fix.
    if(prior==='field')send({mode:'field',reason,paused:true});
    else send({mode:'remote',reason,unverified:true});
  }
  function start(){
    if(running||doc.hidden||stopped)return;
    if(!canLocate(data)){fallback('Planta sem GPS configurado. Simulação disponível.');return;}
    if(!sensor?.watchPosition){fallback(unavailable);return;}
    const token=++epoch;
    lastTime=0;running=true;
    const valid=()=>!stopped&&running&&token===epoch&&!doc.hidden;
    send({mode:prior||'waiting',reason:waiting,paused:true});
    const noSignal=()=>{
      if(valid())fallback(prior==='field'?'GPS sem atualização. Projeção pausada.':unavailable);
    };
    timeout=env.setTimeout(noSignal,12000);
    const onPosition=position=>{
      if(!valid()||position?.timestamp<lastTime)return;
      const result=classifyVisionPosition(data,position,{prior});
      if(result.mode==='uncertain'){
        env.clearTimeout(timeout);
        fallback(result.reason);
        return;
      }
      lastTime=position.timestamp;
      env.clearTimeout(expiry);env.clearTimeout(timeout);
      prior=result.mode;
      if(result.mode==='field')expiry=env.setTimeout(noSignal,Math.max(0,position.timestamp+10001-Date.now()));
      send(result);
    };
    const fail=e=>{
      if(!valid())return;
      env.clearTimeout(timeout);
      if(e?.code===1)stop();
      fallback(e?.code===1?permission:prior==='field'?'GPS indisponível. Projeção pausada.':unavailable);
    };
    try{
      const id=sensor.watchPosition(onPosition,fail,{enableHighAccuracy:true,maximumAge:0,timeout:12000});
      if(valid())watch=id;else sensor.clearWatch(id);
    }catch{stop();fallback(unavailable);}
  }
  const visibility=()=>doc.hidden?pause():start();
  const events=[[env,'manny-background',pause],[env,'pagehide',pause],[env,'manny-foreground',start],[env,'pageshow',start],[doc,'visibilitychange',visibility]];
  for(const [target,name,handler] of events)target.addEventListener(name,handler);
  start();
  return ()=>{stopped=true;stop();for(const [target,name,handler] of events)target.removeEventListener(name,handler);};
}
