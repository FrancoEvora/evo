// No product or stock quantity is inferred from the drawing. The initial
// useful length is a simulation until the user confirms it for this project.
export const simulatedMeters=1;
const positive=n=>Number.isFinite(n)&&n>0;
const validLength=n=>positive(n)&&Number.isSafeInteger(Math.round(n*1000))&&Number(n.toFixed(3))===n;
const validDiameter=key=>positive(Number(key))&&String(Number(key))===key;

export function validateManilhas(settings){
 if(settings===undefined)return;
 const sizes=settings?.byDiameter;
 if(!validLength(settings?.usefulMeters)||!sizes||typeof sizes!=='object'||Array.isArray(sizes)||
   Object.entries(sizes).some(([key,n])=>!validDiameter(key)||!validLength(n))){
  throw Error('Confira os comprimentos úteis das manilhas e os diâmetros da obra.');
 }
}

export function manilhaSettings(value,overrides={}){
 const parse=(v,label)=>{
  const digits=String(v).trim().replace(',','.');
  const n=Number(digits);
  if(!/^(?:\d+(?:\.\d{1,3})?|\.\d{1,3})$/.test(digits)||!validLength(n)){
   throw Error(label+' precisa ser maior que zero, em metros, com até três casas decimais.');
  }
  return n;
 };
 const usefulMeters=parse(value,'O comprimento padrão');
 const byDiameter={};
 for(const [key,input] of Object.entries(overrides)){
  if(!validDiameter(key))throw Error('Confira o diâmetro da manilha.');
  if(String(input).trim())byDiameter[key]=parse(input,'O comprimento de DN '+key);
 }
 return {usefulMeters,byDiameter};
}

export function otherPipeMaterial(d,item){
 if(!d&&!item)return false;
 const text=[d?.material,d?.label,d?.description,item?.name,item?.layer,item?.source?.layer,
  item?.material,item?.properties?.material,item?.properties?.desc]
  .filter(Boolean).join(' ').normalize('NFD').replace(/\p{M}/gu,'').toUpperCase().replaceAll('_',' ');
 return /\b(?:TUNN?EL[ -]*LINER|ARMCO|ACO|STEEL|METALIC[OA]S?|FERRO FUNDIDO|PVC|PBA|PEAD|HDPE|POLIETILENO|PRFV|POLIPROPILENO|FIBROCIMENTO)\b/.test(text);
}

// Remove only round-off at exact multiples (e.g. 2.1 / .3). Never pool
// remainders across physical links, even if they have the same diameter.
export function estimateManilha(d,settings,xy,item){
 if(d?.kind!=='TUBO'||d.duplicateOf||otherPipeMaterial(d,item))return null;
 if(d.conflict)return {warning:'Confira as bordas antes de contar as manilhas.'};
 const diameterMm=positive(d.diameterMm)?d.diameterMm:null;
 const usefulMeters=settings?.byDiameter?.[diameterMm]??settings?.usefulMeters??simulatedMeters;
 const lengthMeters=d.lengthMeters??xy;
 if(!positive(lengthMeters)||!validLength(usefulMeters)){
  return {diameterMm,warning:'Confira a extensão e o comprimento útil da manilha.'};
 }
 const ratio=lengthMeters/usefulMeters;
 const count=Math.max(1,Math.ceil(ratio-Number.EPSILON*ratio*4));
 if(!Number.isSafeInteger(count))return {diameterMm,warning:'Confira as medidas da manilha.'};
 return {count,diameterMm,usefulMeters,lengthMeters,simulated:!settings,basis:d.lengthMeters==null?'Planta (XY)':'Projeto'};
}

export function recordManilha(record,data){
 const {d,points,indices}=record;
 if(d?.kind!=='TUBO')return null;
 const {item}=record.entry;
 const source=item.source;
 if(source?.fileId){
  const drawing=data?.cadSources?.find(s=>s.fileId===source.fileId);
  const doc=data?.files?.find(f=>f.id===source.fileId)?.cadImport;
  if([drawing,doc].some(s=>s&&(s.supersededBy||
     (s.revision!=null&&source.revision!=null&&s.revision!==source.revision)||
     (s.sha256&&source.sha256&&s.sha256!==source.sha256))))return null;
 }
 const ref=data?.mapReference;
 let xy;
 if(d.lengthMeters==null&&ref?.coordinateMode==='meters'&&positive(ref.metersPerUnit)&&
    (!d.pairId||indices.length===2)){
  xy=points.reduce((sum,[x,y],i)=>i?sum+Math.hypot(x-points[i-1][0],y-points[i-1][1]):0,0)*ref.metersPerUnit;
 }
 return estimateManilha(d,data?.manilhas,xy,item);
}

export function manilhaTotals(lines){
 const sizes=new Map();
 let count=0,pending=0,plan=0;
 for(const line of lines){
  if(!line||line.duplicate)continue;
  if(!line.count){pending++;continue;}
  const {diameterMm,usefulMeters}=line;
  if(!sizes.has(diameterMm))sizes.set(diameterMm,{diameterMm,usefulMeters,count:0});
  sizes.get(diameterMm).count+=line.count;
  count+=line.count;
  if(line.basis==='Planta (XY)')plan++;
 }
 const groups=[...sizes.values()].sort((a,b)=>(a.diameterMm??Infinity)-(b.diameterMm??Infinity));
 return {count,pending,plan,groups};
}
