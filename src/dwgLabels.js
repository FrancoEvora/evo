import {CAD_TOLERANCE} from './cadGeometry.js';

// Only typed labels are considered. Nearby annotations and stated areas are not imported as quantities.
export function collectLabel(labels,e,id,key,xy){
 if(!/\b(LOTES?|QUADRAS?|RUAS?|VIAS?|NOMES?)\b/.test(key)||labels.length>=5000)return;
 let value=e.value;
 let anchor=e.objectName==='TEXT'&&(e.horizontalAlignment||e.verticalAlignment)?e.alignmentPoint:e.insertPoint;
 if(e.objectName==='MULTILEADER'){
  // Only one arrow with an explicit target. Never attach the text by proximity.
  const c=e.contextData,roots=c?.leaderRoots;
  if(!c?.hasTextContents||roots?.length!==1||roots[0].lines?.length!==1)return;
  anchor=roots[0].lines[0].points?.[0];
  if(!anchor)return;
  value=c.textLabel;
 }
 const text=String(value||'').slice(0,512)
  .replace(/\\U\+([0-9A-F]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
  .replace(/\\P/g,' ').replace(/\\[A-Za-z][^;]{0,120};/g,'').replace(/[{}]/g,'').replace(/\s+/g,' ').trim();
 const lot=text.match(/^LOTE\s*[:#-]?\s*(\d+[A-Z]?)\b/i);
 let name,kind,landUse;
 if(lot){
  kind='lot';
  if(/INSTITUCIONA[IL]/i.test(text))landUse='institucional';
  else if(/[AÁ]REAS? VERDES?/i.test(text))landUse='area_verde';
  name='Lote '+lot[1]+(landUse==='institucional'?' · Institucional':landUse==='area_verde'?' · Área verde':'');
 }else if(e.objectName==='MULTILEADER')return;
 else if(/^(AVENIDA|RUA|AV\.|RODOVIA|TRAVESSA|ALAMEDA)\s/i.test(text)){
  kind='road';
  name=text.replace(/\s+(?:-\s*)?\d[\d.,]*\s*m(?:[²2])?\s*$/i,'').slice(0,150);
 }else if(/\bQUADRAS?\b/.test(key)&&/^(?:(?:QUADRA|QD)\.?\s+)?[A-Z0-9]{1,5}$/i.test(text)){
  kind='block';name='Quadra '+text.split(' ').at(-1);
 }else return;
 const p=xy(anchor);
 const q=kind==='road'?xy({x:anchor.x+Math.cos(e.rotation),y:anchor.y+Math.sin(e.rotation)}):p;
 labels.push({id,name,kind,landUse,p,angle:Math.atan2(q[1]-p[1],q[0]-p[0])});
}

function inside([x,y],ring){
 let hit=false;
 for(let i=1;i<ring.length;i++){
  const [a,b]=ring[i-1],[c,d]=ring[i];
  if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))hit=!hit;
 }
 return hit;
}

// An axis name needs a nearby anchor aligned with the segment. Ambiguity leaves the handle visible.
function nearAxis({p:[x,y],angle},points){
 for(let i=1;i<points.length;i++){
  const [a,b]=points[i-1],dx=points[i][0]-a,dy=points[i][1]-b;
  if(Math.abs(Math.sin(Math.atan2(dy,dx)-angle))>.17)continue;
  const t=((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy);
  if(t>=0&&t<=1&&Math.hypot(x-a-t*dx,y-b-t*dy)<=4)return true;
 }
 return false;
}

function polygonType(feature){
 if(!feature.closed||feature.entityType==='CIRCLE'||feature.points.length<4)return '';
 const key=feature.layer.toUpperCase().replace(/[^A-Z0-9]+/g,' ');
 if(/\b(TEXTOS?|COTAS?|ANGULOS?|DADOS|LABELS?|SIMBOLOS?|LEGENDA|CARIMBO|DETALHES?)\b/.test(key))return '';
 return /\bLOTES?\b/.test(key)?'lot':/\bQUADRAS?\b/.test(key)?'block':/\b(RUAS?|VIAS?)\b/.test(key)?'road':'';
}

export function matchLabels(features,labels){
 let count=0,budget=10000000;
 const groups={lot:[],road:[],block:[]};
 for(const label of labels)groups[label.kind].push(label);
 for(const feature of features){
  const key=feature.layer.toUpperCase().replace(/[^A-Z0-9]+/g,' ');
  const axis=!feature.closed&&/\b(A?EIXOS?|CENTERLINE)\b/.test(key);
  const kind=axis?'road':polygonType(feature);
  if(!kind)continue;
  budget-=feature.points.length*groups[kind].length;
  if(budget<0)break;
  const candidates=groups[kind].filter(t=>axis?nearAxis(t,feature.points):inside(t.p,feature.points)&&!nearBoundary(t.p,feature.points,1e-7));
  if(candidates.length!==1)continue;
  const label=candidates[0];
  feature.name=label.name;
  feature.properties={labelHandle:label.id};
  if(label.landUse)feature.properties.landUse=label.landUse;
  count++;
 }
 return count;
}

function bounds(points){
 let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
 for(const [a,b] of points){
  x=Math.min(x,a);y=Math.min(y,b);
  X=Math.max(X,a);Y=Math.max(Y,b);
 }
 return [x,y,X,Y];
}

function nearBoundary([x,y],ring,tolerance){
 for(let j=1;j<ring.length;j++){
  const [a,b]=ring[j-1],dx=ring[j][0]-a,dy=ring[j][1]-b;
  const t=Math.min(1,Math.max(0,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
  if((x-a-t*dx)**2+(y-b-t*dy)**2<=tolerance*tolerance)return true;
 }
 return false;
}

// A chord can leave a concave block even if both endpoints are inside. Split
// it wherever it crosses the tolerance band around the perimeter (parallel
// segments plus circular caps). Each interval has a constant coverage state.
function cuts([x,y],[u,v],ring){
 const dx=u-x,dy=v-y,len2=dx*dx+dy*dy;
 const result=[0,1];
 function add(t){if(t>0&&t<1)result.push(t);}
 for(let j=1;j<ring.length;j++){
  const [a,b]=ring[j-1],ex=ring[j][0]-a,ey=ring[j][1]-b;
  const rx=a-x,ry=b-y;
  const det=len2*CAD_TOLERANCE**2-(rx*dy-ry*dx)**2;
  if(det>0){
   const mid=rx*dx+ry*dy,span=Math.sqrt(det);
   add((mid-span)/len2);
   add((mid+span)/len2);
  }
  const cross=dx*ey-dy*ex;
  if(!cross)continue;
  const offset=rx*ey-ry*ex,width=CAD_TOLERANCE*Math.hypot(ex,ey);
  for(const t of [(offset-width)/cross,(offset+width)/cross]){
   if(t<=0||t>=1)continue;
   const dot=(dx*t-rx)*ex+(dy*t-ry)*ey;
   if(dot>=0&&dot<=ex*ex+ey*ey)add(t);
  }
 }
 return result.sort((a,b)=>a-b);
}

// Only actual boundary layers participate. A circle framing the letter of a
// block, an isolated annotation or two overlapping blocks cannot name a lot.
export function linkBlocks(features){
 const blocks=features.filter(f=>polygonType(f)==='block').map(f=>({f,box:bounds(f.points)}));
 let linked=0,budget=10_000_000;
 if(!blocks.some(({f})=>f.properties?.labelHandle))return {linked};
 function covers(points,ring){
  for(let i=1;i<points.length;i++){
   const [x,y]=points[i-1],[u,v]=points[i];
   budget-=ring.length;
   if(budget<0)return false;
   const ts=cuts(points[i-1],points[i],ring);
   for(let j=1;j<ts.length;j++){
    budget-=ring.length;
    if(budget<0)return false;
    const t=(ts[j-1]+ts[j])/2,p=[x+(u-x)*t,y+(v-y)*t];
    if(!inside(p,ring)&&!nearBoundary(p,ring,CAD_TOLERANCE))return false;
   }
  }
  return true;
 }
 for(const lot of features){
  if(polygonType(lot)!=='lot')continue;
  const [x,y,X,Y]=bounds(lot.points),eps=CAD_TOLERANCE;
  let block;
  for(const {f,box:[a,b,A,B]} of blocks){
   if(--budget<0)return {linked,limited:true};
   if(x<a-eps||y<b-eps||X>A+eps||Y>B+eps)continue;
   const contained=covers(lot.points,f.points);
   if(budget<0)return {linked,limited:true};
   if(!contained)continue;
   if(block){block=null;break;}
   block=f;
  }
  if(!block?.properties?.labelHandle)continue;
  if(lot.properties?.labelHandle)lot.name=block.name+' · '+lot.name;
  lot.properties={...lot.properties,blockName:block.name,blockHandle:block.id,blockLabelHandle:block.properties.labelHandle};
  linked++;
 }
 return {linked};
}
