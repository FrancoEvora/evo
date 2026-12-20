// PDF coordinates are fractions of the full, unrotated reader page (Y down).
// Surveys use easting and northing in metres (Y up). Fit one scale, a rotation
// and a translation. Extra points should reveal distortion, not absorb it.
import {drawingSources} from './drawingSources.js';
import {resolveCRS,unprojectGPS} from './geoReference.js';
import {metricPlan} from './geoRecords.js';

const dot=(a,b)=>a[0]*b[0]+a[1]*b[1];
const cross=(a,b)=>a[0]*b[1]-a[1]*b[0];
const minus=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const norm=v=>Math.hypot(v[0],v[1]);
const center=pts=>pts.reduce((p,q)=>[p[0]+q[0]/pts.length,p[1]+q[1]/pts.length],[0,0]);
const metric=n=>Number.isFinite(n)&&Math.abs(n)<1e9;
const fraction=n=>Number.isFinite(n)&&n>=0&&n<=1;
const text=(s,n)=>typeof s==='string'&&s.length>0&&s.length<=n;
export const sheetLimit=20;

export function sheetDecimal(raw){
  const value=String(raw??'').trim();
  const num=/^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(value)?value.replaceAll('.',''):value;
  if(!/^[+-]?\d+(?:[.,]\d+)?$/.test(num)||!metric(Number(num.replace(',','.'))))
    throw Error('Informe as coordenadas em metros, com ponto ou vírgula decimal.');
  return Number(num.replace(',','.'));
}

export function sheetReference(data){
  if(!metricPlan(data))return '';
  const r=data.mapReference;
  const sources=drawingSources(data).map(s=>[String(s.fileId),s.revision]).sort((a,b)=>a[0].localeCompare(b[0],'pt-BR'));
  return JSON.stringify([resolveCRS(r)?.code||r.crs||r.fieldCrs||null,r.minX,r.minY,r.scale,sources]);
}

export function checkSheetPair(p,others,crs){
  if(!p||!fraction(p.x)||!fraction(p.y)||!metric(p.easting)||!metric(p.northing)||
    (p.check!==undefined&&typeof p.check!=='boolean'))throw Error('Ponto de referência da prancha inválido.');
  if(crs)unprojectGPS(crs,[p.easting,p.northing]);
  if(others.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<.000001||Math.hypot(q.easting-p.easting,q.northing-p.northing)<.01))
    throw Error('Ponto repetido. Selecione outra referência, afastada das anteriores.');
}

// Never reuse the residual of a point included in the fit as independent evidence.
// Two exact points always have zero residual, even if one was misidentified.
export function fitSheet(pairs,aspect,crs=''){
  if(!Array.isArray(pairs)||pairs.length>sheetLimit||!Number.isFinite(aspect)||aspect<.001||aspect>1000)
    throw Error('Dimensões ou quantidade de pontos inválidas.');
  pairs.forEach((p,i)=>checkSheetPair(p,pairs.slice(0,i),crs));
  const anchors=pairs.filter(p=>!p.check);
  if(anchors.length<2)throw Error('Associe dois pontos diferentes entre a prancha e o terreno.');
  const paper=anchors.map(p=>[p.x,-p.y*aspect]);
  const survey=anchors.map(p=>[p.easting,p.northing]);
  const from=center(paper),to=center(survey);
  let sum=0,c=0,s=0;
  for(let i=0;i<anchors.length;i++){
    const a=minus(paper[i],from),b=minus(survey[i],to);
    sum+=dot(a,a);
    c+=dot(a,b);
    s+=cross(a,b);
  }
  c/=sum;s/=sum;
  const scale=Math.hypot(c,s);
  if(!Number.isFinite(scale)||scale<.01||scale>1e8)throw Error('Escala inconsistente. Confira a correspondência entre os pontos.');
  const toMeters=({x,y})=>{
    const [u,v]=minus([x,-y*aspect],from);
    return [to[0]+u*c-v*s,to[1]+u*s+v*c];
  };
  const toSheet=coord=>{
    const [u,v]=minus(coord,to);
    return {x:from[0]+(u*c+v*s)/(scale*scale),y:-(from[1]+(v*c-u*s)/(scale*scale))/aspect};
  };
  const errors=pairs.map(p=>norm(minus(toMeters(p),[p.easting,p.northing])));
  const checks=errors.filter((_,i)=>pairs[i].check),fit=errors.filter((_,i)=>!pairs[i].check);
  const rms=anchors.length>2?Math.sqrt(fit.reduce((a,b)=>a+b*b,0)/fit.length):null;
  const checkError=checks.length?Math.max(...checks):null;
  const radius=Math.max(...survey.map(q=>norm(minus(q,to))));
  const inconsistent=Math.max(...errors)>radius*.15;
  return {toSheet,toMeters,scale,aspect,errors,rms,checkError,anchors:anchors.length,
    estimated:anchors.length===2,shortBase:Math.sqrt(sum/paper.length)<Math.min(1,aspect)*.05,
    inconsistent};
}

export function validateSheetCalibration(value){
  if(value==null)return;
  if(value.version!==1||!Number.isSafeInteger(value.page)||value.page<1||!text(value.fileKey,2048)
    ||typeof value.frame!=='string'||value.frame.length>200000||typeof value.crs!=='string'
    ||(value.crs&&resolveCRS(value.crs)?.code!==value.crs)||(!value.crs&&!value.frame))
    throw Error('Referência de prancha inválida.');
  const fit=fitSheet(value.pairs,value.aspect,value.crs);
  if(fit.inconsistent)throw Error('Os pontos divergem da escala local. Confira a folha, a ordem dos pontos e a unidade em metros.');
  return value;
}

export function makeSheetCalibration(data,{fileKey,page,aspect,pairs,standaloneCrs}){
  const frame=sheetReference(data);
  const crs=frame?resolveCRS(data.mapReference)?.code||'':resolveCRS(standaloneCrs)?.code;
  if(!frame&&!crs)throw Error('Informe uma referência UTM válida para esta prancha.');
  return validateSheetCalibration({version:1,fileKey,page,aspect,frame,crs,
    pairs:pairs.map(({x,y,easting,northing,check})=>({x,y,easting,northing,check:!!check}))});
}

// Changing the PDF revision, CAD revision or reference frame invalidates the overlay.
// Independent PDF surveys remain stand-alone; no implicit assignment to a later CAD.
export function resolveSheetFit(data,calibration,{fileKey,page,aspect}){
  if(!calibration)return null;
  validateSheetCalibration(calibration);
  if(fileKey!==calibration.fileKey||page!==calibration.page||
    (aspect&&Math.abs(aspect/calibration.aspect-1)>.0001))
    throw Error('Esta calibração pertence a outra folha ou revisão. Calibre a página atual.');
  if(calibration.frame&&(calibration.frame!==sheetReference(data)||calibration.crs!==(resolveCRS(data.mapReference)?.code||'')))
    throw Error('A revisão da planta ou a projeção mudou. Calibre novamente antes de sobrepor.');
  return fitSheet(calibration.pairs,calibration.aspect,calibration.crs);
}

export function sheetGpsContext(data,calibration,fit){
  if(calibration.frame)return data;
  const all=[[0,0],[1,0],[1,1],[0,1]].map(([x,y])=>fit.toMeters({x,y}));
  const east=all.map(p=>p[0]),north=all.map(p=>p[1]);
  const p=calibration.pairs[0];
  return {mapReference:{coordinateMode:'meters',crs:calibration.crs,minX:p.easting,minY:p.northing,
    scale:1,metersPerUnit:1,ratio:1},sourceExtent:[Math.min(...east),Math.min(...north),Math.max(...east),Math.max(...north)]};
}

export function sheetFocus(paths,fit){
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const path of paths)for(const p of path.points){
    const {x,y}=fit.toSheet(p);
    x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);
  }
  if(x0>1||y0>1||x1<0||y1<0)return null;
  x0=Math.max(0,x0);x1=Math.min(1,x1);y0=Math.max(0,y0);y1=Math.min(1,y1);
  return {x:(x0+x1)/2,y:(y0+y1)/2,zoom:Math.min(8,Math.max(1,.68/Math.max(.01,x1-x0,y1-y0)))};
}

export function sheetFix(fit,fix){
  const {x,y}=fit.toSheet([fix.easting,fix.northing]);
  const rx=fix.accuracy/fit.scale;
  return {x,y,rx,ry:rx/fit.aspect,visible:fraction(x)&&fraction(y)};
}
