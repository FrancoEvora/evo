import {metersToPlan, planToMeters, projectGPS, resolveCRS, unprojectGPS} from './geoReference.js';

export const MAX_AGE_MS = 30000;
const message = 'Posição inválida. Confira o ponto e a referência da planta.';
const format = value => value.toLocaleString('pt-BR',{maximumFractionDigits:2});
export function metricPlan(data) {
  try { planToMeters(data?.mapReference,[0,0]); return true; }
  catch { return false; }
}

export function canLocate(data) {
  const ref=data?.mapReference;
  if (!metricPlan(data)||!resolveCRS(ref)) return false;
  try { unprojectGPS(ref,[ref.minX,ref.minY]); return true; }
  catch { return false; }
}

export function confirmFieldCRS(data,code,confirmed) {
  const ref=data.mapReference;
  if (!metricPlan(data)||ref.crs) throw Error('A referência original do arquivo deve ser preservada.');
  const {fieldCrs,...source}=ref;
  if (data.orthophoto) throw Error('Desvincule a ortofoto antes de mudar a projeção.');
  if (code===null) return {...data,mapReference:source};
  const crs=typeof code==='string'&&resolveCRS(code);
  if (!confirmed||!crs) throw Error('Confira e confirme a projeção UTM com o levantamento.');
  const mapReference={...source,fieldCrs:crs.code};
  const [west,south,east,north]=limits(data);
  for (const p of [[ref.minX,ref.minY],[west,south],[east,north],[east,south],[west,north]])
    unprojectGPS(mapReference,p);
  return {...data,mapReference};
}

export function validateGeo(geo) {
  if (geo==null) return;
  const {source,x,y,easting,northing,latitude,longitude,accuracy,timestamp,crs,frame}=geo;
  if (!['gps','map'].includes(source)||![x,y,easting,northing].every(n=>Number.isFinite(n)&&Math.abs(n)<1e12)
    || !Number.isSafeInteger(timestamp)||timestamp<=0||timestamp>8640000000000000
    || (source==='gps' ? (!Number.isFinite(accuracy)||accuracy<=0||accuracy>100000||!crs) : accuracy!==null))
    throw Error(message);
  if (crs===null) {
    if (latitude!==null||longitude!==null||!Array.isArray(frame)||frame.length!==3||
      !frame.every(Number.isFinite)||frame[2]<=0) throw Error(message);
    const [east,north]=planToMeters({coordinateMode:'meters',minX:frame[0],minY:frame[1],scale:frame[2]},[x,y]);
    if (Math.hypot(easting-east,northing-north)>.01) throw Error(message);
  } else {
    if (typeof crs!=='string'||resolveCRS(crs)?.code!==crs) throw Error(message);
    const [east,north]=projectGPS(crs,{latitude,longitude});
    if (Math.hypot(easting-east,northing-north)>.01) throw Error(message);
  }
  return geo;
}

export function mapLocation(data,point) {
  const ref=data.mapReference;
  const [easting,northing]=planToMeters(ref,point);
  const crs=resolveCRS(ref)?.code??null;
  const details=crs?unprojectGPS(ref,[easting,northing]):
    {latitude:null,longitude:null,frame:[ref.minX,ref.minY,ref.scale]};
  return validateGeo({source:'map',x:point[0],y:point[1],easting,northing,crs,...details,
    accuracy:null,timestamp:Date.now()});
}

export function freshFix(geo,now=Date.now()) {
  const age=now-geo?.timestamp;
  return geo?.source==='gps'&&age>=-2000&&age<MAX_AGE_MS;
}

// A legacy import can have an origin but no stored bounding box. Rebuild
// the bounds once from the drawing, falling back to the CAD import frame.
const cachedBounds=new WeakMap();
function limits(data) {
  const ref=data.mapReference;
  const extent=data.sourceExtent??ref.sourceExtent;
  if (Array.isArray(extent)&&extent.length===4&&extent.every(Number.isFinite)
    &&extent[0]<=extent[2]&&extent[1]<=extent[3]) return extent;
  if (cachedBounds.has(data)) return cachedBounds.get(data);
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const list of [data.roads,data.lots,data.cadDetails,data.sections]) {
    for(const item of list||[]) for(const [x,y] of item.points||[]) {
      x0=Math.min(x,x0); y0=Math.min(y,y0); x1=Math.max(x,x1); y1=Math.max(y,y1);
    }
  }
  if (!Number.isFinite(x0)) [x0,y0,x1,y1]=[0,0,1200,800];
  const result=[...planToMeters(ref,[x0,y1]),...planToMeters(ref,[x1,y0])];
  cachedBounds.set(data,result);
  return result;
}

export function planBounds(data) {return [...limits(data)];}

export function distanceFromPlan(data,[easting,northing]) {
  const [west,south,east,north]=limits(data);
  return Math.hypot(Math.max(0,west-easting,easting-east),Math.max(0,south-northing,northing-north));
}

export const PLAN_MARGIN_METERS=250;

export function gpsLocation(data,position,now=Date.now()) {
  const ref=data.mapReference;
  if (!canLocate(data)) throw Error('Confira o sistema de coordenadas e a origem da planta.');
  const {latitude,longitude,accuracy}=position.coords;
  const [easting,northing]=projectGPS(ref,{latitude,longitude});
  const [x,y]=metersToPlan(ref,[easting,northing]);
  const geo=validateGeo({source:'gps',x,y,easting,northing,latitude,longitude,accuracy,
    crs:resolveCRS(ref).code,timestamp:Math.round(position.timestamp)});
  if (!freshFix(geo,now)) throw Error('Leitura antiga. Aguarde uma nova posição.');
  if (distanceFromPlan(data,[easting,northing])>PLAN_MARGIN_METERS) throw Error('GPS a mais de 250 m dos limites da planta. Confira a obra e a projeção.');
  return geo;
}

// Recreate plan coordinates from the recorded metric point. Never plot an
// archived fix on a different projection, or a local point on a new origin.
export function pointOnPlan(data,geo) {
  const ref=data.mapReference;
  const manualLocal=geo?.crs===null&&!ref?.crs&&ref?.fieldCrs;
  if (!geo||(!manualLocal&&geo.crs!==(resolveCRS(ref)?.code??null))) return null;
  if (!geo.crs&&(!ref||[ref.minX,ref.minY,ref.scale].some((n,i)=>n!==geo.frame?.[i]))) return null;
  try { return metersToPlan(ref,[geo.easting,geo.northing]); }
  catch { return null; }
}

export function geoLabel(geo) {
  if (!geo) return '';
  const source=geo.source==='gps'?'GPS ± '+format(geo.accuracy)+' m':'Ponto na planta';
  const date=new Date(geo.timestamp).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'medium',timeZone:'America/Sao_Paulo'});
  return [source,geo.crs||'Referência local','E '+format(geo.easting)+' m','N '+format(geo.northing)+' m',date].join(' · ');
}

export function comparePoint(fix,target) {
  if (!fix||!target||!fix.crs||fix.crs!==target.crs||fix.source!=='gps'||target.source!=='map') return null;
  const east=target.easting-fix.easting,north=target.northing-fix.northing;
  const distance=Math.hypot(east,north);
  return {east,north,distance,uncertain:distance<=fix.accuracy};
}

export function watchLocation(data,receive,fail) {
  const sensor=globalThis.navigator?.geolocation;
  if (!sensor||!canLocate(data)) throw Error('GPS indisponível. Use o aplicativo ou abra a obra em HTTPS com localização habilitada.');
  let active=true,timer,watch;
  const stop=()=>{
    if (!active) return;
    active=false;
    clearTimeout(timer);
    if (watch!=null) sensor.clearWatch(watch);
    globalThis.window?.removeEventListener('pagehide',pause);
    globalThis.window?.removeEventListener('manny-background',pause);
    globalThis.document?.removeEventListener('visibilitychange',hide);
  };
  function end(reason) {
    if (!active) return;
    stop();
    fail(Error(reason));
  }
  function pause(){end('GPS pausado ao sair da tela. Toque para ativar novamente.');}
  function hide(){if(globalThis.document.hidden)pause();}
  watch=sensor.watchPosition(position=>{
    if (!active) return;
    let geo;
    try { geo=gpsLocation(data,position); }
    catch(error) { end(error.message); return; }
    clearTimeout(timer);
    timer=setTimeout(()=>end('GPS sem atualização. Solicite uma nova posição.'),MAX_AGE_MS+geo.timestamp-Date.now());
    receive(geo);
  },error=>end(({1:'Localização negada. Autorize a localização precisa nas configurações do dispositivo.',
    2:'Posição indisponível. Confira o GPS e tente novamente.',3:'Sem sinal do GPS. Vá a céu aberto e tente novamente.'})[error.code]
    ||'Não foi possível ler a localização.'),{enableHighAccuracy:true,maximumAge:0,timeout:20000});
  if (!active) { sensor.clearWatch(watch); return stop; }
  globalThis.window?.addEventListener('pagehide',pause);
  globalThis.window?.addEventListener('manny-background',pause);
  globalThis.document?.addEventListener('visibilitychange',hide);
  return stop;
}

export function locateOnce(data,signal) {
  return new Promise((resolve,reject)=>{
    let stop;
    const finish=(callback,value)=>{
      stop?.();
      signal?.removeEventListener('abort',abort);
      callback(value);
    };
    function abort(){finish(reject,Error('Leitura cancelada.'));}
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort',abort,{once:true});
    try {
      stop=watchLocation(data,geo=>queueMicrotask(()=>finish(resolve,geo)),err=>finish(reject,err));
    } catch (error) { finish(reject,error); }
  });
}
