import {headingOf} from './visionPose.js';

export const hasNorth=pose=>!!pose?.absolute&&!(pose.source==='native'&&pose.accuracy===0);
export const sensorRank=pose=>hasNorth(pose)?(pose.source==='native'?4:3):pose?.source==='native'?2:1;
export const azimuth=(dx,dy)=>(Math.atan2(dx,dy)*180/Math.PI+360)%360;
export function sightLine(station,target,eyeHeight) {
  if(!station||!target||![...station,...target,eyeHeight].every(Number.isFinite)||eyeHeight<=0)return null;
  const [easting,northing]=station,dx=target[0]-easting,dy=target[1]-northing;
  const distance=Math.hypot(dx,dy);
  if(distance<1)return null;
  return {easting,northing,distance,heading:azimuth(dx,dy),pitch:-Math.atan2(eyeHeight,distance)*180/Math.PI};
}

// Nearest actual point on the selected drawing, not its bounding box or centroid.
// Executed once per location or layer change, never once per video frame.
export function nearestPath(paths,fix) {
  if(!fix)return null;
  const {easting:x,northing:y}=fix;
  let best=null,limit=Infinity;
  function consider(u,v){
    const d=(x-u)**2+(y-v)**2;
    if(d<limit){limit=d;best={point:[u,v],distance:Math.sqrt(d),heading:azimuth(u-x,v-y)};}
  }
  for(const {points,closed,bounds} of paths){
    if(!points.length)continue;
    if(bounds){
      const [a,b,c,d]=bounds;
      if(Math.max(0,a-x,x-c)**2+Math.max(0,b-y,y-d)**2>limit)continue;
    }
    if(points.length===1){consider(...points[0]);continue;}
    for(let i=closed?0:1;i<points.length;i++){
      const [a,b]=points[i?i-1:points.length-1],[c,d]=points[i],dx=c-a,dy=d-b;
      const t=Math.min(1,Math.max(0,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
      consider(a+t*dx,b+t*dy);
    }
  }
  return best;
}

export function guideText(nearest,pose,correction,radius){
  if(!nearest)return 'Sem traçados nesta seleção. Confira as camadas.';
  const distance=Math.round(nearest.distance);
  if(nearest.distance>radius)return 'Traçado mais próximo a '+distance+' m. Alcance atual de '+radius+' m.';
  const heading=headingOf(pose);
  if(pose?.forward?.[2]>.12)return 'Incline a câmera para baixo, em direção ao terreno.';
  if(heading===null||nearest.distance<1)return 'Mire o terreno à frente ou confira a posição na planta.';
  const turn=Math.round(((nearest.heading-heading-correction+540)%360+360)%360-180);
  if(Math.abs(turn)>20)return 'Traçado a '+distance+' m. Gire cerca de '+Math.abs(turn)+'° à '+(turn>0?'direita.':'esquerda.');
  const pitch=Math.asin(Math.min(1,Math.max(-1,pose.forward[2])))*180/Math.PI;
  return 'Traçado a '+distance+' m. '+(pitch<-30?'Levante um pouco a câmera.':'Ajuste a inclinação e confira a posição.');
}
