import {resolveCRS,unprojectGPS} from './geoReference.js';
import {metricPlan} from './geoRecords.js';

const maxPoints=1000;
const validName=name=>typeof name==='string'&&name.length<=80&&name.trim()===name&&!!name&&!/[\u0000-\u001f\u007f\ufffd]/.test(name);
const inRange=n=>Number.isFinite(n)&&Math.abs(n)<1e9;
const fold=value=>value.toLocaleLowerCase('pt-BR').normalize('NFC');
const limitError='O cadastro comporta até 1.000 marcos por empreendimento.';

// Never bind a local survey to a new base simply because the same project is open.
// Projected points in the same UTM system remain valid if the viewport is rescaled.
function reference(data) {
  if(!metricPlan(data))return null;
  const ref=data.mapReference;
  const crs=resolveCRS(ref)?.code;
  if(crs)return {crs};
  return {crs:null,frame:[ref.minX,ref.minY,ref.scale],localCode:String(ref.crs||ref.fieldCrs||'').trim()};
}
function codeOf(ref){
  return ref.crs||'LOCAL/'+ref.frame.join('/')+'/'+encodeURIComponent(ref.localCode||'');
}
export function availableControls(data){
  const ref=reference(data);
  if(!ref)return [];
  const key=codeOf(ref);
  return (data.visionControls||[]).filter(p=>codeOf(p)===key);
}
function checkPoint(point){
  if(!validName(point?.id))throw Error('Identificador de marco inválido.');
  if(!validName(point.name))throw Error('Informe o nome do marco com até 80 caracteres.');
  if(!inRange(point.easting)||!inRange(point.northing)||(point.elevation!==null&&!inRange(point.elevation)))
    throw Error('Confira as coordenadas e a cota em metros.');
  if(point.crs===null){
    const frame=point.frame;
    if(!Array.isArray(frame)||frame.length!==3||!frame.every(Number.isFinite)||frame[2]<=0||
      typeof point.localCode!=='string'||point.localCode.length>512)
      throw Error('Referência local do marco inválida.');
  }else{
    if(typeof point.crs!=='string'||resolveCRS(point.crs)?.code!==point.crs)
      throw Error('Sistema de coordenadas do marco inválido.');
    unprojectGPS(point.crs,[point.easting,point.northing]);
  }
}

function createIndex(){
  const ids=new Set(),names=new Set(),places=new Set();
  return point=>{
    checkPoint(point);
    const key=codeOf(point);
    const name=key+'|'+fold(point.name);
    const xy=key+'|'+point.easting+'|'+point.northing;
    if(ids.has(point.id))throw Error('Identificador de marco repetido.');
    if(names.has(name))throw Error('Já existe um marco chamado '+point.name+'. Edite o cadastro existente.');
    if(places.has(xy))throw Error('As coordenadas de '+point.name+' já pertencem a outro marco.');
    ids.add(point.id); names.add(name); places.add(xy);
  };
}

// Validate each point against its original reference, independently of the
// active drawing. A new projection hides, but never rewrites, old controls.
export function validateVisionControls(data){
  if(data.visionControls===undefined)return data;
  if(!Array.isArray(data.visionControls))throw Error('Lista de marcos inválida.');
  if(data.visionControls.length>maxPoints)throw Error(limitError);
  const add=createIndex();
  for(const point of data.visionControls)add(point);
  return data;
}

function decimal(input,label){
  const text=String(input??'').trim();
  // A lone dot is decimal. Only consume grouping dots if a decimal comma follows.
  const normalized=/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(text)?text.replaceAll('.',''):text;
  const value=Number(normalized.replace(',','.'));
  if(!/^[+-]?\d+(?:[,.]\d+)?$/.test(normalized)||!inRange(value))
    throw Error('Confira o campo '+label+'. Use metros e uma vírgula ou ponto decimal.');
  return value;
}
function makePoint(ref,input,id=crypto.randomUUID()){
  if(!ref)throw Error('Abra uma planta em metros para cadastrar os marcos.');
  if(input.reference){
    const code=resolveCRS(input.reference)?.code||input.reference;
    if(code!==codeOf(ref))throw Error('O sistema de coordenadas do arquivo difere do sistema da planta.');
  }
  return {...ref,id,name:String(input.name??'').trim(),easting:decimal(input.easting,'Leste'),
    northing:decimal(input.northing,'Norte'),
    elevation:String(input.elevation??'').trim()?decimal(input.elevation,'Cota'):null};
}

export function saveControl(data,input,id){
  const prev=data.visionControls||[];
  if(id&&!availableControls(data).some(p=>p.id===id))throw Error('O marco mudou. Reabra o cadastro.');
  const point=makePoint(reference(data),input,id);
  return validateVisionControls({...data,visionControls:id?prev.map(p=>p.id===id?point:p):[...prev,point]});
}

export function removeControl(data,id){
  if(!data.visionControls?.some(p=>p.id===id))throw Error('O marco já foi removido.');
  return {...data,visionControls:data.visionControls.filter(p=>p.id!==id)};
}

const headers={nome:'name',name:'name',leste:'easting',e:'easting',easting:'easting',norte:'northing',
  n:'northing',northing:'northing',cota:'elevation',elevacao:'elevation',elevation:'elevation',z:'elevation',
  referencia:'reference',crs:'reference'};
function splitRow(line,sep){
  const fields=[];
  let value='',quoted=false,closed=false;
  for(let i=0;i<line.length;i++){
    const c=line[i];
    if(quoted){
      if(c!=='"')value+=c;
      else if(line[i+1]==='"'){value+='"';i++;}
      else{quoted=false;closed=true;}
    }else if(c===sep){fields.push(value.trim());value='';closed=false;}
    else if(c==='"'&&!value.trim()&&!closed)quoted=true;
    else if(c==='"'||(closed&&c.trim()))throw Error('Aspas inválidas no CSV.');
    else value+=c;
  }
  if(quoted)throw Error('Feche as aspas da linha do CSV.');
  return [...fields,value.trim()];
}

export function importControls(data,text){
  const ref=reference(data);
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/);
  const start=lines.findIndex(line=>line.trim());
  if(start<0)throw Error('O arquivo está vazio.');
  const header=lines[start];
  const sep=header.includes(';')?';':header.includes('\t')?'\t':',';
  const keys=splitRow(header,sep).map(h=>{
    const key=fold(h).normalize('NFD').replace(/\p{M}/gu,'').replace(/\s*\(m\)$/,'');
    return Object.hasOwn(headers,key)?headers[key]:null;
  });
  if(keys.includes(null)||new Set(keys).size!==keys.length||['name','easting','northing'].some(k=>!keys.includes(k)))
    throw Error('Use as colunas nome, leste e norte. Cota e referência são opcionais.');
  const points=[...(data.visionControls||[])];
  const add=createIndex();
  points.forEach(add);
  const previous=points.length;
  for(let i=start+1;i<lines.length;i++){
    if(!lines[i].trim())continue;
    if(points.length>=maxPoints)throw Error(limitError);
    try{
      const values=splitRow(lines[i],sep);
      if(values.length!==keys.length)throw Error('O número de colunas difere do cabeçalho.');
      const item=Object.fromEntries(keys.map((k,j)=>[k,values[j]]));
      const point=makePoint(ref,item);
      add(point);points.push(point);
    }catch(error){throw Error('Linha '+(i+1)+' · '+error.message);}
  }
  if(points.length===previous)throw Error('O arquivo não contém pontos.');
  return {...data,visionControls:points};
}

// BOM + semicolon for Brazilian spreadsheets. Keep numeric cells numeric,
// including negative elevations. Escape formula prefixes on the free text only.
const csvNumber=n=>n===null?'':n.toLocaleString('pt-BR',{useGrouping:false,maximumSignificantDigits:17});
const csvName=s=>'"'+(/^[=@+\-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
export function controlsCSV(points){
  const rows=points.map(p=>[csvName(p.name),csvNumber(p.easting),csvNumber(p.northing),
    csvNumber(p.elevation),codeOf(p)].join(';'));
  return ['\uFEFFnome;leste;norte;cota;referencia',...rows,''].join('\r\n');
}
