import {preparePaths} from './visionFrame.js';
import {validDrainPoint} from './drainPoints.js';
import {pointTurn} from './pointNavigation.js';
import {navigationQuality,routeTurn} from './visionNavigation.js';
import {headingOf} from './visionPose.js';

// A drainage destination is a point in the project frame. Never snap it to
// a nearby object, substitute the CAD insertion, or persist it as a service.
export function pointRequest(initial={},pointTarget=initial.pointTarget){
  if(!pointTarget)return initial;
  return {pointTarget,fileId:pointTarget.fileId,navTarget:'point:'+pointTarget.key};
}

export function pointPath(data,initial,fileId,selected){
  const point=initial.pointTarget;
  if(!point||point.fileId!==fileId||(selected??initial.navTarget)!=='point:'+point.key||
      !validDrainPoint(data,point))return null;
  return preparePaths([{
    id:'point:'+point.key,pointTarget:point,fileId:point.fileId,
    kind:'destination',kindLabel:'Destino',label:[point.label,point.title].filter(Boolean).join(' · '),
    points:[[...point.xy]],color:'#ffe774'
  }])[0];
}

export function inGPSMargin(route,fix,distance){
  return !!route?.item.pointTarget&&fix?.source==='gps'&&distance<=fix.accuracy;
}

// Without a compass a valid GPS fix still gives the distance and grid
// azimuth. Do not give a turn instruction or simulate a reliable heading.
export function pointHUD(route,position,fix,pose,{manual,heading,correction=0,now}={}){
  const unavailable=navigationQuality(fix,pose,{manual:true,now});
  if(unavailable||!position)return null;
  const margin=inGPSMargin(route,fix,position.distance);
  const noYaw=!!navigationQuality(fix,pose,{manual,now});
  const yaw=noYaw?null:manual?heading:headingOf(pose)+correction;
  const bearing=margin?null:position.bearing;
  const direction=pointTurn(bearing,yaw);
  const title=margin?'Dentro da margem do GPS':bearing==null?'No ponto da planta':
    direction?.instruction||'Sem rumo confiável';
  return {margin,yaw,bearing,turn:direction?.turn,title};
}

// Only give pitch advice once the destination is in front of the camera.
export function pointHint(nearest,pose,options,correction){
  if(!nearest)return 'Consulte a posição do destino na planta.';
  if(nearest.distance>options.radius)return 'Destino além do alcance de '+options.radius+' m. Consulte a planta.';
  if(options.manual)return 'Ponto fora do quadro. Alinhe a câmera com uma referência visível na planta.';
  const turn=routeTurn({bearing:nearest.heading},headingOf(pose)+correction);
  if(Math.abs(turn)>12)return 'Gire o tablet na direção da seta.';
  const pitch=Math.asin(Math.max(-1,Math.min(1,pose.forward[2])));
  const target=-Math.atan2(options.eyeHeight,nearest.distance);
  return pitch>target?'Incline a câmera para baixo.':'Levante um pouco a câmera.';
}
