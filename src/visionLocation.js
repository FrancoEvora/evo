import {canLocate,distanceFromPlan,gpsLocation,planBounds,PLAN_MARGIN_METERS} from './geoRecords.js';
import {projectGPS,resolveCRS,unprojectGPS,metersToPlan} from './geoReference.js';

const uncertain=reason=>({mode:'uncertain',reason});
const invalidPlan=()=>uncertain('Confira a referência e os limites da planta em Configurar GPS.');
const weak=()=>uncertain('GPS impreciso. Aguarde uma leitura melhor ou escolha Simular.');

// A point in a different zone can be just across a meridian. Compare it to
// a circle enclosing the site without ever reassigning either CRS. Use a
// deliberately low Earth radius and round the UTM radius up for a lower
// bound. Inconclusive results cannot enable either field AR or GPS records.
function lowerBound(ref,[west,south,east,north],{latitude,longitude}){
  const center=unprojectGPS(ref,[(west+east)/2,(south+north)/2]);
  const rad=Math.PI/180;
  const a=Math.sin((latitude-center.latitude)*rad/2)**2+
    Math.cos(latitude*rad)*Math.cos(center.latitude*rad)*Math.sin((longitude-center.longitude)*rad/2)**2;
  const angle=2*Math.asin(Math.min(1,Math.sqrt(a)));
  return Math.max(0,6300000*angle-1.01*Math.hypot(east-west,north-south)/2);
}

// Separate imported drawings can leave kilometres of blank space inside
// the combined sheet. Use the nearest object's envelope in that case.
// Cache only bounds, never a device position.
const footprints=new WeakMap();
function nearDrawing(data,point){
  const overall=distanceFromPlan(data,point);
  if(overall>PLAN_MARGIN_METERS+5010)return overall;
  let boxes=footprints.get(data);
  if(!boxes){
    boxes=[];
    for(const series of [data.roads,data.lots,data.cadDetails,data.sections]){
      for(const item of series||[]){
        if(!item.points?.length||item.source?.supersededBy||item.source?.classification?.role==='ignore')continue;
        let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
        for(const [x,y] of item.points){
          x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
        }
        if([x0,x1,y0,y1].every(Number.isFinite))boxes.push([x0,y0,x1,y1]);
      }
    }
    footprints.set(data,boxes);
  }
  if(!boxes.length)return overall;
  const [x,y]=metersToPlan(data.mapReference,point);
  let square=Infinity;
  for(const [x0,y0,x1,y1] of boxes){
    const dx=Math.max(x0-x,x-x1,0),dy=Math.max(y0-y,y-y1,0);
    square=Math.min(square,dx*dx+dy*dy);
    if(square===0)break;
  }
  return Math.max(overall,Math.sqrt(square)/data.mapReference.scale);
}

export function classifyVisionPosition(data,position,{now=Date.now(),prior=''}={}){
  const {latitude,longitude,accuracy}=position?.coords||{};
  const timestamp=position?.timestamp;
  if(!Number.isFinite(now)||!Number.isFinite(timestamp)||timestamp<=0||timestamp>8640000000000000||
     now-timestamp>10000||timestamp-now>2000)
    return uncertain('Aguardando uma posição atual do GPS.');
  if(!Number.isFinite(latitude)||latitude< -80||latitude>84||!Number.isFinite(longitude)||
     Math.abs(longitude)>180||(latitude===0&&longitude===0))
    return uncertain('Posição inválida. Aguarde o GPS ou escolha Simular.');
  if(!Number.isFinite(accuracy)||accuracy<=0||accuracy>5000)return weak();
  if(!canLocate(data))return invalidPlan();
  const ref=data.mapReference,crs=resolveCRS(ref);
  const extent=data.sourceExtent??ref.sourceExtent;
  if(extent!=null&&(!Array.isArray(extent)||extent.length!==4||!extent.every(Number.isFinite)||
     extent[0]>extent[2]||extent[1]>extent[3]))return invalidPlan();
  try{
    const box=planBounds(data);
    const [w,s,e,n]=box;
    for(const point of [[w,s],[e,n],[w,n],[e,s]])unprojectGPS(ref,point);
    const different=Math.abs(longitude-(crs.zone*6-183))>3+1e-8||
      (crs.hemisphere==='S'?latitude>0:latitude<0);
    const zone=different?Math.min(60,Math.floor((longitude+180)/6)+1)+(latitude<0?'S':'N'):
      crs.zone+crs.hemisphere;
    const distance=different?lowerBound(ref,box,position.coords):
      nearDrawing(data,projectGPS(ref,position.coords));
    // Leave a dead band on either side of the perimeter when switching.
    // Never keep the last fix when the uncertainty reaches across the limit.
    if(distance-accuracy>PLAN_MARGIN_METERS+(prior==='field'?10:0))
      return {mode:'remote',reason:'Você está fora da obra. Simulação do projeto.',zone,
        ...(!different&&{distance})};
    if(accuracy>15)return weak();
    if(different||distance+accuracy>PLAN_MARGIN_METERS-(prior==='remote'?10:0))
      return uncertain('Perto do limite da planta. Confirme a posição ou escolha Simular.');
    return {mode:'field',reason:distance>0?'GPS próximo da obra.':'GPS na área da planta.',zone,distance,fix:gpsLocation(data,position,now)};
  }catch{return invalidPlan();}
}
