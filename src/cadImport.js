import {uid} from './model.js';
import {geometryKey} from './roads.js';
import {ownValue} from './cadIntelligence.js';
export function parseCadFile(text,format,unit=''){
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./cad.worker.js',import.meta.url),{type:'module'});
  const timer=setTimeout(()=>{worker.terminate();reject(Error('O arquivo excedeu o tempo de leitura. Exporte somente a área da obra.'));},15000);
  const done=()=>{clearTimeout(timer);worker.terminate();};
  worker.onmessage=({data})=>{done();data.error?reject(Error(data.error)):resolve(data.parsed);};
  worker.onerror=()=>{done();reject(Error('Não foi possível ler o arquivo. Confira a exportação.'));};
  worker.postMessage({text,format,unit});
 });
}
const key=f=>{
 const pts=f.points;
 if(pts.length>3&&Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<1e-7){
  const encode=points=>{const values=points.map(p=>p.map(n=>n.toFixed(5)).join(','));const min=values.reduce((m,v,i)=>v<values[m]?i:m,0);return [...values.slice(min),...values.slice(0,min)].join(';');};
  const ring=pts.slice(0,-1);return 'closed|'+[encode(ring),encode(ring.slice().reverse())].sort()[0];
 }return geometryKey(pts);
};
export function prepareCadImport(data,parsed,{selected=[],layers={},roles,classification={},confirmedReference=false,source={}}={}){
 if(parsed.requiresUnit)throw Error('Selecione a unidade do DXF antes de continuar.');
 const selection=new Set(selected);
 const features=parsed.features.flatMap(f=>{
  const role=roles?(ownValue(roles,f.id)||'ignore'):(parsed.format==='landxml'?(selection.has(f.id)?f.kind==='alignment'?'roads':'lots':'ignore'):(ownValue(layers,f.layer)||'reference'));
  if(!['roads','lots','reference','ignore'].includes(role))throw Error('Classificação de elemento inválida.');
  if(role==='ignore')return [];
  if(role==='lots'&&!f.closed)throw Error(`A camada ${f.layer} tem contornos abertos. Use somente polilinhas fechadas como lotes.`);
  return [{...f,role}];
 });
 if(!features.length)throw Error('Selecione ao menos um elemento ou camada para importar.');
 const hasGeometry=!!(data.roads?.length||data.lots?.length||data.cadDetails?.length||data.sections.some(s=>s.points.length));
 if(hasGeometry&&!data.mapReference)throw Error('Esta planta não possui referência espacial de importação. Use um projeto vazio para esta base.');
 if(hasGeometry&&!confirmedReference)throw Error('Confirme que os arquivos usam a mesma origem e sistema de coordenadas.');
 if(data.mapReference?.coordinateMode&&data.mapReference.coordinateMode!=='meters')throw Error('A base atual não está em coordenadas projetadas métricas. Use um projeto vazio.');
 const crs=parsed.crs?.trim();if(crs&&data.mapReference?.crs&&crs!==data.mapReference.crs)throw Error('Os sistemas de coordenadas informados são diferentes. Reprojete no Civil 3D antes da importação.');
 if(source.sha256&&(data.cadSources||[]).some(s=>s.name?.toLowerCase()===source.name?.toLowerCase()&&s.sha256!==source.sha256))throw Error('Já existe outra revisão deste arquivo. Importe a revisão em um novo projeto para não alterar trechos com medições e custos.');
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const f of features)for(const [x,y] of f.points){if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Coordenadas inválidas.');minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
 const scale=Math.min(1080/(maxX-minX||1),680/(maxY-minY||1));
 const mapReference=data.mapReference||{coordinateMode:'meters',minX,minY,ratio:1,scale,metersPerUnit:1/scale,crs:crs||null};
 const transform=p=>[60+(p[0]-mapReference.minX)*mapReference.scale,740-(p[1]-mapReference.minY)*mapReference.scale];
 const roads=[],lots=[],details=[];let skipped=0;
 const seen={roads:new Set((data.roads||[]).map(key)),lots:new Set((data.lots||[]).map(key)),reference:new Set((data.cadDetails||[]).map(key))};
 for(const f of features){const points=f.points.map(transform);if(points.some(p=>p.some(n=>Math.abs(n)>1e5)))throw Error('Arquivo distante da base. Confira origem, unidade e projeção.');
  const signature=key({points});if(seen[f.role].has(signature)){skipped++;continue;}seen[f.role].add(signature);
  const decision=ownValue(classification,f.id);
  const item={id:uid(),name:f.name,points,semantic:decision?.semantic||'',source:{...source,format:parsed.format,objectId:f.id,layer:f.layer,sourceType:f.kind,sourceLengthMeters:f.length,classification:decision?{role:f.role,reason:decision.reason,review:decision.review}:undefined},geometryToleranceMeters:.01};
  if(f.role==='roads')roads.push({...item,level:0,chainageMeters:f.distances,stationStart:f.stationStart??null,stationEquations:f.stationEquations||[]});
  else if(f.role==='lots')lots.push({...item,label:f.name,area:null});
  else details.push({...item,layer:f.layer,closed:f.closed});
 }
 if((data.roads?.length||0)+roads.length>3000||(data.lots?.length||0)+lots.length>3000||(data.cadDetails?.length||0)+details.length>5000)throw Error('A importação excede o limite de elementos. Selecione uma área menor.');
 return {roads,lots,details,mapReference,skipped,sourceExtent:[minX,minY,maxX,maxY]};
}
export function applyCadImport(data,prepared,source){
 if(!prepared.roads.length&&!prepared.lots.length&&!prepared.details.length)throw Error('Todos os elementos selecionados já estão na planta.');
 const sources=data.cadSources||[];
 return {...data,mapReference:prepared.mapReference,sourceExtent:prepared.sourceExtent,roads:[...(data.roads||[]),...prepared.roads],lots:[...(data.lots||[]),...prepared.lots],cadDetails:[...(data.cadDetails||[]),...prepared.details],cadSources:sources.some(s=>s.sha256===source.sha256)?sources:[...sources,source]};
}
