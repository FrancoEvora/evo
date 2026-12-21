// One physical pipe is drawn with two CAD edges. Labels are attached to the
// explicit pair in the same source, never inferred from stroke width or zoom.
const typeNames={CP:'Caixa de passagem',PV:'Poço de visita',TUBO:'Manilha',GRELHA:'Boca de lobo',RAMAL:'Ramal',BOLSAO:'Bolsão'};
export const drainName=kind=>typeNames[kind]||'Drenagem';
export const isPipe=d=>d.kind==='TUBO'||d.kind==='RAMAL';
export const drainNumber=(n,digits=2)=>Number.isFinite(n)?n.toLocaleString('pt-BR',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'—';
export const drainSize=d=>d.diameterMm>0?'Ø '+d.diameterMm+' mm':'Diâmetro a confirmar';
export const drainTitle=d=>d.label||drainName(d.kind);
export const drainKey=(s='')=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[\sØ\-]/g,'').replace(/^BL0+(?=\d)/,'BL');
const distance=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1]);
function midline(a,b){
 if(a.length!==2||b?.length!==2)return a;
 if(distance(a[0],b[1])<distance(a[0],b[0])) b=[b[1],b[0]];
 return a.map(([x,y],i)=>[(x+b[i][0])/2,(y+b[i][1])/2]);
}
// Both the map and the takeoff must use the same design callout. A missing
// value on one edge is harmless, a disagreement needs a project review.
export function combineDrainage(a,b){
 if(!a||!b)return a||b||null;
 const fields=['kind','pairId','label','diameterMm','from','to','fromObjectId','toObjectId','lengthMeters','slope'];
 if(a.conflict||b.conflict||fields.some(k=>a[k]!=null&&b[k]!=null&&a[k]!==b[k])){
  return {kind:'TUBO',conflict:true,review:'As duas bordas apresentam anotações diferentes. Confira a prancha.'};
 }
 const d={...a};
 for(const key of fields)if(d[key]==null&&b[key]!=null)d[key]=b[key];
 return d;
}
export function drainRecords(entries){
 const groups=new Map();
 for(const [index,entry] of entries.entries()){
  const {item}=entry,d=item.drainage;
  if(!d||!Object.hasOwn(typeNames,d.kind)||!item.points.length||d.duplicateOf||item.source?.supersededBy)continue;
  const file=item.source?.fileId;
  const key=JSON.stringify([file,d.kind,d.pairId||item.id]);
  const prev=groups.get(key);
  if(prev&&d.kind==='TUBO'){
   prev.d=combineDrainage(prev.d,d);
   prev.points=midline(prev.points,item.points);prev.indices.push(index);continue;
  }
  groups.set(key,{key,file,entry,d,index,indices:[index],points:item.points});
 }
 const records=[...groups.values()];
 const devices=new Map();
 for(const r of records){
  r.links=[];
  if(!isPipe(r.d))devices.set(JSON.stringify([r.file,r.entry.item.source?.objectId]),r);
 }
 for(const r of records.filter(r=>isPipe(r.d))){
  for(const handle of [r.d.fromObjectId,r.d.toObjectId]){
   if(!handle)continue;
   const other=devices.get(JSON.stringify([r.file,handle]));
   if(!other||r.links.includes(other))continue;
   r.links.push(other);other.links.push(r);
  }
 }
 return records;
}
// A drawing revision has its own target. Never turn a CAD edge into a
// second physical link or silently reuse a destination from an older file.
export function pipeGuideId(record){
 const src=record.entry.item.source;
 return 'pipe:'+JSON.stringify([record.key,src?.revision,src?.sha256]);
}
export function drainSearch(records,q,filter=''){
 const size=String(q).trim().match(/^(?:DN|Ø)\s*(\d+)(?:\s*mm)?$|^(\d+)\s*mm$/i);
 const needle=drainKey(q).replace(/^(?:DN)?(\d+)(?:MM)?$/,'$1');
 return records.filter(({d,entry})=>{
  if(filter&&d.kind!==filter&&String(d.diameterMm)!==filter)return false;
  if(size)return d.diameterMm===Number(size[1]||size[2]);
  if(needle==='CP'||needle==='PV')return d.kind===needle;
  if(/^(BL|CP|PV)\d+[A-Z]?$/.test(needle))return drainKey(d.label)===needle;
  if(['BL','BLD','BOCASDELOBO','GRELHAS'].includes(needle))return d.kind==='GRELHA';
  return !needle||[d.label,d.profileCode,drainName(d.kind),d.kind==='GRELHA'?'Grelha BLD dupla':null,d.from,d.to,d.diameterMm,entry.item.source?.objectId]
   .some(x=>x!=null&&drainKey(x).includes(needle));
 }).sort((a,b)=>rank(a)-rank(b)||drainTitle(a.d).localeCompare(drainTitle(b.d),'pt-BR',{numeric:true}));
 function rank({d}){
  return needle&&drainKey(d.label)===needle?-2:needle&&String(d.diameterMm)===needle?-1:
    ['CP','PV','TUBO','BOLSAO','GRELHA','RAMAL'].indexOf(d.kind);
 }
}
export function drainFacts(d){
 const facts=[];
 const add=(key,value)=>{if(value)facts.push([key,value]);};
 const m=n=>Number.isFinite(n)?drainNumber(n)+' m':null;
 const values=(arr,value)=>arr?.length?arr.map(v=>drainNumber(v)).join(' / ')+' m':m(value);
 if(isPipe(d)){
  add('Diâmetro',d.diameterMm>0?'Ø '+d.diameterMm+' mm':'Sem indicação confirmada');
  add('Ligação',[d.from,d.to].filter(Boolean).join(' → '));
  if(d.lastDevice&&d.lastDevice!==d.to)add('Destino final',d.lastDevice);
  add('Extensão de projeto',m(d.lengthMeters));
  add('Declividade',Number.isFinite(d.slope)?drainNumber(100*d.slope,2)+'% · '+drainNumber(d.slope,4)+' m/m':null);
  add('Vazão',Number.isFinite(d.flowLps)?drainNumber(d.flowLps)+' L/s':null);
 }else{
  if(d.kind==='GRELHA'&&d.typical){
   add('Tipo provável','BLD · Boca de lobo dupla');
   add('Bloco do DWG','GRELHA-D');
  }
  add('Profundidade',values(d.depths,d.depth));
  add('Cota de topo (CT)',m(d.ct));
  add('Geratriz inferior (GI)',values(d.gis,d.gi));
  if(d.kind==='CP'&&d.size?.length===2)add('Contorno em planta',d.size.map(x=>drainNumber(x)).join(' × ')+' m');
 }
 return facts;
}
// Work in screen pixels, reserving space around labels so a wide view remains readable.
export function drainLabels(records,viewport,pan,zoom,selected,highlight=''){
 const {width:w,height:h}=viewport;
 const scale=Math.min(w/1200,h/800);
 const used=[],output=[];
 const items=records.filter(r=>r.d.label&&r.d.kind!=='RAMAL'&&(!highlight||highlight===r.d.kind||r===selected)&&(r.d.kind!=='GRELHA'||highlight==='GRELHA'||r===selected||zoom*scale>2.3)).sort((a,b)=>priority(a)-priority(b));
 function priority(r){return r===selected?-1:r.d.kind==='CP'?0:r.d.kind==='PV'?1:2;}
 for(const r of items){
  const line=isPipe(r.d);
  const a=r.points[0],b=r.points.at(-1),p=[(a[0]+b[0])/2,(a[1]+b[1])/2];
  const x=w/2+(p[0]*zoom+pan.x-600)*scale,y=h/2+(p[1]*zoom+pan.y-400)*scale;
  if(x<0||y<0||x>w||y>h)continue;
  const text=line?r.d.label+' · Ø'+(r.d.diameterMm||'?'):r.d.label;
  const width=Math.max(33,text.length*7.1+13);
  if(line&&!highlight&&r!==selected&&distance(a,b)*zoom*scale<width*.85)continue;
  const offsets=line?[[0,-14],[0,15]]:[[0,-19],[0,19],[width/2+9,0],[-width/2-9,0]];
  for(const [dx,dy] of offsets){
   const u=x+dx,v=y+dy;
   if(u<width/2+4||u>w-width/2-4||v<69||v>h-24)continue;
   if(used.some(k=>Math.abs(k.u-u)<(width+k.width)/2+4&&Math.abs(k.v-v)<23))continue;
   used.push({u,v,width});output.push({r,x:p[0],y:p[1],dx,dy,width,text});break;
  }
 }
 return output;
}
