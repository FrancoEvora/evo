import {freshFix} from './geoRecords.js';
import {azimuth} from './visionGuide.js';
import {gridOffset} from './visionPose.js';

// Match the live Vision guidance limits. The GPS accuracy radius is a device
// estimate, never a confirmation that an item has been reached or staked out.
export const GUIDE_AGE_MS=10000;
const directions=['norte','nordeste','leste','sudeste','sul','sudoeste','oeste','noroeste'];

export function pointGuidance(point,fix,now=Date.now()){
  if(!point?.crsCode||point.crsCode!==fix?.crs||!freshFix(fix,now)||now-fix.timestamp>=GUIDE_AGE_MS)return null;
  const [e,n]=point.xy||[];
  if(![e,n,fix.easting,fix.northing,fix.accuracy].every(Number.isFinite)||fix.accuracy<=0)return null;
  const east=e-fix.easting,north=n-fix.northing,distance=Math.hypot(east,north);
  const accuracy=fix.accuracy,uncertain=distance<=accuracy,imprecise=accuracy>15;
  const bearing=uncertain||imprecise?null:azimuth(east,north);
  const direction=bearing===null?'':directions[Math.round(bearing/45)%8];
  return {distance,east,north,accuracy,bearing,direction,uncertain,imprecise};
}

// Android delivers the upper edge of the screen in magnetic ENU, with the
// screen rotation already applied. When upright the edge has no stable
// horizontal bearing. Fall back to the fixed north-up plan in that case.
export function screenBearing(pose,correction){
  if(pose?.absolute!==true||!(pose.accuracy>0)||!Number.isFinite(correction))return null;
  if(pose.headingAccuracy!=null&&!(pose.headingAccuracy>=0&&pose.headingAccuracy<=35))return null;
  const [east,north]=pose.up||[];
  if(![east,north].every(Number.isFinite)||Math.hypot(east,north)<.6)return null;
  return (azimuth(east,north)+correction+360)%360;
}

export function compassCorrection(data,fix,bridge){
  if(!fix||!bridge?.visionDeclination)return null;
  try{
    const declination=bridge.visionDeclination(fix.latitude,fix.longitude);
    if(declination==null||String(declination).trim()===''||!(Math.abs(Number(declination))<=180))return null;
    return Number(declination)+gridOffset(data,fix);
  }catch{return null;}
}

export function pointTurn(bearing,heading){
  if(![bearing,heading].every(Number.isFinite))return null;
  const turn=(bearing-heading+540)%360-180;
  return {turn,instruction:Math.abs(turn)<15?'À frente':Math.abs(turn)>165?'Atrás':
    Math.round(Math.abs(turn))+'° à '+(turn>0?'direita':'esquerda')};
}

export function pointFailure(error){
  const reason=error?.message||'GPS indisponível. Confira a localização do dispositivo.';
  if(reason.includes('fora do fuso')||reason.includes('fora do intervalo UTM'))
    return 'GPS fora do fuso da planta ou posição inválida. Confira a obra e a referência. Para testar longe da obra, use a simulação do Manny Vision.';
  if(reason.includes('250 m'))return reason+' Para testar longe da obra, use a simulação do Manny Vision.';
  return reason;
}
