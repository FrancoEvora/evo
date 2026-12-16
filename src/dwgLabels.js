// Only typed labels are considered. Nearby annotations and stated areas are not imported as quantities.
export function collectLabel(labels,e,id,key,xy){
 if(!/\b(LOTES?|QUADRAS?|RUAS?|VIAS?|NOMES?)\b/.test(key)||labels.length>=5000)return;
 const text=String(e.value||'').slice(0,512)
  .replace(/\\U\+([0-9A-F]{4})/gi,(_,hex)=>String.fromCharCode(parseInt(hex,16)))
  .replace(/\\P/g,' ').replace(/\\[A-Za-z][^;]{0,120};/g,'').replace(/[{}]/g,'').replace(/\s+/g,' ').trim();
 const lot=text.match(/^LOTE\s*[:#-]?\s*(\d+[A-Z]?)\b/i);
 let name,kind,landUse;
 if(lot){
  kind='lot';
  if(/INSTITUCIONA[IL]/i.test(text))landUse='institucional';
  else if(/[AÁ]REAS? VERDES?/i.test(text))landUse='area_verde';
  name='Lote '+lot[1]+(landUse==='institucional'?' · Institucional':landUse==='area_verde'?' · Área verde':'');
 }else if(/^(AVENIDA|RUA|AV\.|RODOVIA|TRAVESSA|ALAMEDA)\s/i.test(text)){
  kind='road';
  name=text.replace(/\s+(?:-\s*)?\d[\d.,]*\s*m(?:[²2])?\s*$/i,'').slice(0,150);
 }else if(/\bQUADRAS?\b/.test(key)&&/^[A-Z0-9]{1,5}$/i.test(text)){
  kind='block';name='Quadra '+text;
 }else return;
 const anchor=e.objectName==='TEXT'&&(e.horizontalAlignment||e.verticalAlignment)?e.alignmentPoint:e.insertPoint;
 const p=xy(anchor);
 const q=xy({x:anchor.x+Math.cos(e.rotation),y:anchor.y+Math.sin(e.rotation)});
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

export function matchLabels(features,labels){
 let count=0,budget=10000000;
 const groups={lot:[],road:[],block:[]};
 for(const label of labels)groups[label.kind].push(label);
 for(const feature of features){
  const key=feature.layer.toUpperCase().replace(/[^A-Z0-9]+/g,' ');
  const axis=!feature.closed&&/\b(A?EIXOS?|CENTERLINE)\b/.test(key);
  const kind=axis?'road':!feature.closed?'':/\bLOTES?\b/.test(key)?'lot':
   /\bQUADRAS?\b/.test(key)?'block':/\b(RUAS?|VIAS?)\b/.test(key)?'road':'';
  if(!kind)continue;
  budget-=feature.points.length*groups[kind].length;
  if(budget<0)break;
  const candidates=groups[kind].filter(t=>axis?nearAxis(t,feature.points):inside(t.p,feature.points));
  if(candidates.length!==1)continue;
  const label=candidates[0];
  feature.name=label.name;
  feature.properties={labelHandle:label.id};
  if(label.landUse)feature.properties.landUse=label.landUse;
  count++;
 }
 return count;
}
