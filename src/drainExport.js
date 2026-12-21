import {csvCell} from './model.js';
import {resolveCRS,unprojectGPS} from './geoReference.js';
import {drainName} from './drainage.js';

const text=value=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').trim();
const ascii=value=>text(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'')
  .replace(/[^A-Za-z0-9.-]+/g,'_').replace(/^[._-]+|[._-]+$/g,'');
const br=(n,places)=>n.toFixed(places).replace('.',',');
const suffix={insert:'INS',center:'CENTRO',start:'INICIO',end:'FIM',point:'PT'};
const isGrate=p=>p.kind==='GRELHA';

// A single card exports exactly its selected point. In a batch the two
// alternatives for one grate are never treated as two different grates.
export function drainExportOptions(points){
  const grates=new Map();
  for(const p of points.filter(isGrate)){
    const key=JSON.stringify([p.fileId,p.objectId||p.label]);
    if(!grates.has(key))grates.set(key,new Set());
    grates.get(key).add(p.slot);
  }
  const slots=[...grates.values()];
  if(!slots.some(s=>s.has('center')&&s.has('insert')))return [];
  return ['insert','center','all'].filter(k=>k==='all'||slots.every(s=>s.has(k)));
}
export function selectDrainPoints(points,mode){
  if(!mode||mode==='all')return points;
  if(!drainExportOptions(points).includes(mode))throw Error('Confira a referência de cada boca de lobo.');
  return points.filter(p=>!isGrate(p)||p.slot===mode);
}

function projected(p){
  const crs=resolveCRS(p.crsCode||String(p.crs||'').replace(/^SIRGAS\s*\/\s*UTM\s*/i,'SA-SIR-'));
  if(!crs)return null;
  try{unprojectGPS(crs.code,p.xy);return crs;}
  catch{return null;}
}
function description(p){
  const code=ascii(p.label).slice(0,34)||'PONTO';
  const id=ascii(p.objectId).slice(0,16);
  return [code,suffix[p.slot]||'PT',id].filter(Boolean).join('_');
}
const headers=['Ponto','Obra','Tipo','Código','Referência do ponto','X / Este (m)','Y / Norte (m)',
  'Latitude aproximada (°)','Longitude aproximada (°)','Sistema da planta','Código do sistema','ID CAD','Desenho'];
function row(p,i,projectName,crs){
  const gps=crs&&Number.isFinite(p.latitude)&&Number.isFinite(p.longitude)&&Math.abs(p.latitude)<=90&&Math.abs(p.longitude)<=180;
  const cell=v=>csvCell(text(v));
  return [i,cell(projectName),cell(drainName(p.kind)),cell(p.label),cell(p.title),
    br(p.xy[0],3),br(p.xy[1],3),gps?br(p.latitude,8):'',gps?br(p.longitude,8):'',
    cell(crs?.label||'Referência UTM não validada'),cell(crs?.code||p.crsCode),cell(p.objectId),cell(p.sourceName)].join(';');
}

export function drainExportFile(points,{projectName,format='csv',first=1}={}){
  if(!points.length)throw Error('Escolha pelo menos um ponto.');
  if(!['csv','pend','pned'].includes(format))throw Error('Escolha o formato de exportação.');
  if(!Number.isSafeInteger(first)||first<1||first+points.length-1>2147483647)
    throw Error('Informe um número inicial inteiro e positivo. A sequência deve terminar até 2.147.483.647.');
  if(points.some(p=>!Array.isArray(p?.xy)||p.xy.length!==2||p.xy.some(n=>!Number.isFinite(n)||Math.abs(n)>=1e9)))
    throw Error('Há coordenadas inválidas. Confira o desenho antes de exportar.');
  const refs=points.map(projected);
  const crs=refs.every(ref=>ref&&ref.code===refs[0]?.code)?refs[0]:null;
  const csv=format==='csv';
  if(!csv&&!crs)throw Error('O TXT exige coordenadas válidas em um único sistema UTM. Confira a referência da planta.');
  const lines=points.map((p,i)=>{
    if(csv)return row(p,first+i,projectName,refs[i]);
    const [east,north]=p.xy.map(n=>n.toFixed(3));
    return [first+i,...(format==='pend'?[east,north]:[north,east]),description(p)].join(',');
  });
  const stem=ascii(projectName).slice(0,56)||'Obra';
  const target=points.length===1?description(points[0]):points.length+'-pontos';
  const name=['Manny',stem,target,ascii(crs?.code),format.toUpperCase()].filter(Boolean).join('-');
  return {
    name:name+(csv?'.csv':'.txt'),
    mime:(csv?'text/csv':'text/plain')+';charset=utf-8',
    content:(csv?'\uFEFF'+headers.map(csvCell).join(';')+'\r\n':'')+lines.join('\r\n')+'\r\n',
    crs,preview:lines[0]
  };
}
