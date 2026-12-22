import {atDistance,locateRoute} from './visionNavigation.js';
import {azimuth} from './visionGuide.js';
import {headingOf} from './visionPose.js';

const rad=Math.PI/180;
const turn=(a,b)=>((a-b+540)%360)-180;
const invalid='Use um trecho reto e marque o mesmo meio-fio de perto para longe.';
const badTilt='Incline a câmera para mostrar mais chão e refaça a foto.';

// Intersect two image rays with the horizontal plane, retaining measured
// gravity (pitch and roll). Only the relative yaw is needed from the IMU.
function ray(point,{width,height,fov,anchor},eyeHeight){
  if(!Array.isArray(point)||point.length!==2||!point.every(Number.isFinite)||
    point[0]<0||point[0]>width||point[1]<0||point[1]>height)throw Error(invalid);
  const f=width/(2*Math.tan(fov*rad/2));
  const dx=(point[0]-width/2)/f,dy=(height/2-point[1])/f;
  const r=anchor.forward.map((v,i)=>v+dx*anchor.right[i]+dy*anchor.up[i]);
  if(!r.every(Number.isFinite)||r[2]>=-.01)throw Error(badTilt);
  const t=-eyeHeight/r[2],x=t*r[0],y=t*r[1],d=Math.hypot(x,y);
  if(!(d>.6&&d<40))throw Error('Escolha pontos no chão, mais próximos da câmera.');
  return [x,y,d];
}

// Correct lateral displacement and yaw only. The longitudinal coordinate
// remains the estimate from GPS. This is never a georeferenced survey.
export function fitKerb(frame,points,side,roadWidth,eyeHeight){
  const {route,fix,sign,anchor,width,height,fov,angle,session}=frame;
  const heading=headingOf(anchor);
  if(heading===null||!anchor.right||!anchor.up||!(width>0&&height>0&&fov>10&&fov<150)||
    ![1,-1].includes(sign)||![1,-1].includes(side)||points?.length!==2)throw Error(invalid);
  if(!Number.isFinite(roadWidth)||roadWidth<2||roadWidth>30)throw Error('Informe uma largura de pista entre 2 e 30 m.');
  if(!Number.isFinite(eyeHeight)||eyeHeight<.6||eyeHeight>2.5)throw Error('Confira a altura da câmera em relação ao chão.');
  const pos=locateRoute(route,fix);
  if(!pos||pos.offset>35)throw Error('A posição está longe do eixo selecionado.');
  const a=ray(points[0],frame,eyeHeight),b=ray(points[1],frame,eyeHeight);
  const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy);
  if(b[2]<a[2]+1||len<2||Math.hypot(points[1][0]-points[0][0],points[1][1]-points[0][1])<.045*Math.min(width,height))
    throw Error('Marque primeiro o ponto próximo e depois outro mais distante no mesmo meio-fio.');
  const run=(b[0]*dx+b[1]*dy)/len;
  if(run<2||Math.abs(turn(azimuth(dx,dy),heading))>85)throw Error(invalid);
  if((sign>0?pos.remaining:pos.progress)<run-1)throw Error('O ponto distante passa do fim da via. Confira o sentido.');
  const start=atDistance(route,pos.progress+sign*.05).heading;
  const tip=atDistance(route,pos.progress+sign*run);
  const target=azimuth(tip.point[0]-pos.nearest[0],tip.point[1]-pos.nearest[1]);
  if(Math.abs(turn(start+(sign<0?180:0),target))>10||
    Math.abs(turn(tip.heading+(sign<0?180:0),target))>10)throw Error(invalid);
  const yaw=turn(target,azimuth(dx,dy));
  const lateral=side*roadWidth/2-(a[0]*dy-a[1]*dx)/len;
  const easting=pos.nearest[0]+Math.cos(target*rad)*lateral;
  const northing=pos.nearest[1]-Math.sin(target*rad)*lateral;
  const shift=Math.hypot(easting-fix.easting,northing-fix.northing);
  if(!Number.isFinite(shift)||shift>Math.max(8,(fix.accuracy||0)*1.5))
    throw Error('O ajuste ficou longe do GPS. Confira o lado e os dois pontos.');
  const c=Math.cos(yaw*rad),s=Math.sin(yaw*rad);
  const rotate=([x,y,z])=>[c*x+s*y,c*y-s*x,z];
  const basis={right:rotate(anchor.right),up:rotate(anchor.up),forward:rotate(anchor.forward)};
  return {easting,northing,basis,heading:headingOf(basis),pitch:Math.asin(Math.max(-1,Math.min(1,basis.forward[2])))/rad,
    distance:run,angle,session,anchor,kerb:true,shift,eyeHeight};
}
