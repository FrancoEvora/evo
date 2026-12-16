import {visibleBounds} from './planCad.js';
import {readableStreet} from './sectionLabels.js';

function lengthMeters(road, units){
  // Source distances preserve curved lengths. Use display vertices only
  // when their scale is known and the source has no metric length.
  const source=road.source?.sourceLengthMeters;
  if(Number.isFinite(source)&&source>0)return source;
  const distances=road.chainageMeters;
  if(distances?.length>1){
    const length=distances.at(-1)-distances[0];
    if(Number.isFinite(length)&&length>0)return length;
  }
  if(!(Number.isFinite(units)&&units>0))return null;
  let length=0;
  const points=road.points||[];
  for(let i=1;i<points.length;i++){
    length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]);
  }
  return length*units;
}

function urbanPolygon(item){
  const discipline=item.source?.discipline;
  return (!discipline||discipline==='urbanismo'||discipline==='outros') &&
    item.closed!==false && item.points?.length>=3;
}

// A conservative framing check, not a measure of street network completeness.
// Use urban blocks (or lots) rather than the drawing sheet, streams, title
// block or other disciplines. One distant shape alone must not trigger it.
function framingWarning(data, axes){
  const blocks=(data.cadDetails||[]).filter(item=>item.semantic==='quadra'&&urbanPolygon(item));
  const byBlock=blocks.length>=3;
  const shapes=byBlock?blocks:(data.lots||[]).filter(urbanPolygon);
  if(!byBlock&&shapes.length<5)return '';
  const bounds=visibleBounds(axes.filter(road=>road.points?.length>=2));
  if(!bounds)return '';
  const [x0,y0,x1,y1]=bounds;
  const [a,b,c,d]=visibleBounds(shapes);
  const width=Math.max(0,Math.min(c,x1)-Math.max(a,x0));
  const height=Math.max(0,Math.min(d,y1)-Math.max(b,y0));
  if(width*height>=0.5*(c-a)*(d-b))return '';
  const outside=shapes.filter(shape=>{
    const [left,top,right,bottom]=visibleBounds([shape]);
    return right<x0||left>x1||bottom<y0||top>y1;
  }).length;
  if(outside<2||outside<shapes.length*.2)return '';
  return `${outside} de ${shapes.length} ${byBlock?'quadras':'lotes'} ficam fora do enquadramento dos eixos. Confira o setor e as camadas de vias.`;
}

export function axisReview(data, axes=data.roads||[]){
  const warnings=[];
  let short=0,unnamed=0;
  for(const road of axes){
    const meters=lengthMeters(road,data.mapReference?.metersPerUnit);
    if(meters>0&&meters<1)short++;
    if(!readableStreet(road))unnamed++;
  }
  const framing=axes.length&&!data.demo&&framingWarning(data,axes);
  if(framing)warnings.push(framing);
  if(short)warnings.push(`${short} ${short===1?'eixo':'eixos'} com menos de 1 m. Verifique se há sobras do desenho na seleção.`);
  if(unnamed)warnings.push(`${axes.length===1?'Eixo':unnamed+' de '+axes.length+' eixos'} sem nome de via confirmado. Confira “Rua ou setor” após gerar os trechos.`);
  return {warnings,short,unnamed};
}
