import {distinctDisciplines,drawingSources} from './drawingSources.js';
import {conflictingCRS} from './geoReference.js';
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
 if(pts.length===1)return 'point|'+pts[0].map(n=>n.toFixed(5)).join(',');
 if(pts.length>3&&Math.hypot(pts[0][0]-pts.at(-1)[0],pts[0][1]-pts.at(-1)[1])<1e-7){
  const encode=points=>{const values=points.map(p=>p.map(n=>n.toFixed(5)).join(','));const min=values.reduce((m,v,i)=>v<values[m]?i:m,0);return [...values.slice(min),...values.slice(0,min)].join(';');};
  const ring=pts.slice(0,-1);return 'closed|'+[encode(ring),encode(ring.slice().reverse())].sort()[0];
 }return geometryKey(pts);
};
export function prepareCadImport(data,parsed,{selected=[],layers={},roles,classification={},confirmedReference=false,source={}}={}){
 if(parsed.requiresUnit)throw Error('Selecione a unidade do desenho antes de continuar.');
 const selection=new Set(selected);
 const features=parsed.features.flatMap(f=>{
  const role=roles?(ownValue(roles,f.id)||'ignore'):(parsed.format==='landxml'?(selection.has(f.id)?f.kind==='alignment'?'roads':f.kind==='parcel'?'lots':'reference':'ignore'):(ownValue(layers,f.layer)||'reference'));
  if(!['roads','lots','reference','ignore'].includes(role))throw Error('Classificação de elemento inválida.');
  if(role==='ignore')return [];
  if(['pipe','structure'].includes(f.kind)&&role!=='reference')throw Error('Dispositivos e tubulações devem ser referências de rede. Não podem definir lotes ou eixos.');
  if(!Array.isArray(f.points)||f.points.length<(f.kind==='structure'?1:2)||f.points.length>5000)throw Error('Quantidade de vértices inválida.');
  if(role==='lots'&&!f.closed)throw Error(`A camada ${f.layer} tem contornos abertos. Use somente polilinhas fechadas como lotes.`);
  return [{...f,role}];
 });
 if(!features.length)throw Error('Selecione ao menos um elemento ou camada para importar.');
 const hasGeometry=!!(data.roads?.length||data.lots?.length||data.cadDetails?.length||data.sections.some(s=>s.points.length));
 if(hasGeometry&&!data.mapReference)throw Error('Esta planta não possui referência espacial de importação. Use um projeto vazio para esta base.');
 if(hasGeometry&&!confirmedReference)throw Error('Confirme que os arquivos usam a mesma origem e sistema de coordenadas.');
 if(data.mapReference?.coordinateMode&&data.mapReference.coordinateMode!=='meters')throw Error('A base atual não está em coordenadas projetadas métricas. Use um projeto vazio.');
 const crs=parsed.crs?.trim(),baseCrs=data.mapReference?.crs||data.mapReference?.fieldCrs;
 if(conflictingCRS(crs,baseCrs))throw Error('Os sistemas de coordenadas informados são diferentes. Reprojete no Civil 3D antes da importação.');
 if(source.sha256&&(data.cadSources||[]).some(s=>!s.supersededBy&&s.name?.toLowerCase()===source.name?.toLowerCase()&&s.sha256!==source.sha256))throw Error('Já existe outra revisão deste arquivo. Indique o arquivo anterior na opção de revisão.');
 let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
 for(const f of features)for(const [x,y] of f.points){if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('Coordenadas inválidas.');minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
 const scale=Math.min(1080/(maxX-minX||1),680/(maxY-minY||1));
 const mapReference=(data.mapReference&&!data.mapReference.crs&&crs?{...data.mapReference,crs}:data.mapReference)||{coordinateMode:'meters',minX,minY,ratio:1,scale,metersPerUnit:1/scale,crs:crs||null};
 const transform=p=>[60+(p[0]-mapReference.minX)*mapReference.scale,740-(p[1]-mapReference.minY)*mapReference.scale];
 const roads=[],lots=[],details=[];let skipped=0;
 const detailKey=item=>[item.semantic||'',item.source?.sourceType||'',item.layer||'', ['structure','pipe'].includes(item.source?.sourceType)?item.name:'',key(item)].join('|');
 const disciplineById=new Map(drawingSources(data).map(s=>[s.fileId,s.discipline]));
 const comparable=items=>(items||[]).filter(item=>item.source?.fileId===source.fileId||
    !distinctDisciplines(disciplineById.get(item.source?.fileId)||item.source?.discipline,source.discipline));
 const seen={roads:new Set(comparable(data.roads).map(key)),lots:new Set(comparable(data.lots).map(key)),reference:new Set(comparable(data.cadDetails).map(detailKey))};
 for(const f of features){const points=f.points.map(transform);if(points.some(p=>p.some(n=>Math.abs(n)>1e5)))throw Error('Arquivo distante da base. Confira origem, unidade e projeção.');

  const decision=ownValue(classification,f.id);
  const semantic=decision?.semantic||f.semantic||'';
  const signature=f.role==='reference'?detailKey({points,semantic,name:f.name,layer:f.layer,source:{sourceType:f.kind}}):key({points});
  if(seen[f.role].has(signature)){skipped++;continue;}seen[f.role].add(signature);
  // Keep the full report once per source, not thousands of copies in the project JSON.
  const {smartImport,warnings,sourceExtent,...origin}=source;
  const item={id:uid(),name:f.name,points,semantic,properties:f.properties,source:{...origin,entityType:f.entityType,format:parsed.format,objectId:f.id,layer:f.layer,sourceType:f.kind,sourceLengthMeters:f.length,classification:decision?{role:f.role,reason:decision.reason,review:decision.review}:undefined},geometryToleranceMeters:.01};
  if(f.role==='roads')roads.push({...item,level:0,chainageMeters:f.distances,stationStart:f.stationStart??null,stationEquations:f.stationEquations||[]});
  else if(f.role==='lots'){
   const [x0,y0]=f.points[0];
   const area=Math.abs(f.points.slice(1).reduce((sum,[x,y],i)=>sum+(f.points[i][0]-x0)*(y-y0)-(f.points[i][1]-y0)*(x-x0),0))/2;
   if(f.points.length<4||!Number.isFinite(area)||area<1e-6)throw Error('Lote sem área válida. Confira o contorno de '+f.name+'.');
   lots.push({...item,label:f.name,area,areaApproximate:true});
  }
  else details.push({...item,layer:f.layer,closed:f.closed});
 }
 if((data.roads?.length||0)+roads.length>3000||(data.lots?.length||0)+lots.length>3000||(data.cadDetails?.length||0)+details.length>12000)throw Error('A importação excede o limite de elementos. Selecione uma área menor.');
 const sourceExtent=[minX,minY,maxX,maxY];
 const extent=data.sourceExtent;
 const gap=extent?Math.hypot(Math.max(extent[0]-maxX,minX-extent[2],0),Math.max(extent[1]-maxY,minY-extent[3],0)):0;
 if(gap>0.01)throw Error('O desenho fica a '+Math.round(gap)+' m da base, sem sobreposição. Confira a unidade, as camadas e a origem no CAD.');
 return {roads,lots,details,mapReference,skipped,sourceExtent};
}
export function applyCadImport(data,prepared,source){
 if(!prepared.roads.length&&!prepared.lots.length&&!prepared.details.length)throw Error('Todos os elementos selecionados já estão na planta.');
 const sources=data.cadSources||[];
 const sourceExtent=prepared.sourceExtent.map((v,i)=>data.sourceExtent?(i<2?Math.min:Math.max)(data.sourceExtent[i],v):v);
 return {...data,mapReference:prepared.mapReference,sourceExtent,roads:[...(data.roads||[]),...prepared.roads],lots:[...(data.lots||[]),...prepared.lots],cadDetails:[...(data.cadDetails||[]),...prepared.details],cadSources:sources.some(s=>s.sha256===source.sha256)?sources:[...sources,source]};
}
