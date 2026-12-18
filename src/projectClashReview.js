import {sourceLabel,serviceDiscipline} from './drawingSources.js';
import {mapLocation} from './geoRecords.js';
import {planToMeters,resolveCRS} from './geoReference.js';
import {csvCell} from './model.js';
import {serviceLabel} from './serviceLabel.js';

const fmt=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:3,useGrouping:false});
export const decimal=n=>Number.isFinite(n)?fmt.format(n):'';
export const meters=n=>Number.isFinite(n)?decimal(n)+' m':'Sem escala';
export const kinds={cross:'Cruzamento',overlap:'Sobreposição',inside:'Dentro do contorno',near:'Proximidade',touch:'Contato'};
export const status=hit=>!hit.vertical?'plan':hit.vertical.conflict?'risk':'gap';
export const labels={plan:'Conferir em planta',risk:'Possível conflito vertical',gap:'Folga vertical estimada'};
export const objectLabel=item=>{
  const name=String(item.name||''),id=String(item.objectId||'');
  return name===id||name.endsWith(' '+id)?name:[name,id].filter(Boolean).join(' · ')||item.layer;
};
export const areaLabel=area=>[area.code,area.name].filter(Boolean).join(' · ');

export function surveyPoint(data,hit){
  let point,geo;
  try{point=planToMeters(data.mapReference,hit.point);}catch{/* No metric frame. */}
  if(point)try{geo=mapLocation(data,hit.point);}catch{/* UTM outside its domain, do not manufacture a location. */}
  return {point,geo,crs:point?(resolveCRS(data.mapReference)?.code||'Local'):'Sem escala'};
}

export function serviceOptions(item,source){
  const options=[],seen=new Set(),discipline=serviceDiscipline(source.discipline);
  for(const area of item.areas)for(const service of area.services){
    if(seen.has(service.id)||service.takeoff?.fileId&&service.takeoff.fileId!==source.fileId)continue;
    seen.add(service.id);
    options.push({id:service.id,label:area.code+' · '+serviceLabel(service),discipline:service.discipline});
  }
  // On a shared area put services in the selected discipline first.
  return options.sort((a,b)=>(b.discipline===discipline)-(a.discipline===discipline));
}

export function occurrenceFor(data,hit,sources,tolerance){
  const {geo}=surveyPoint(data,hit);
  if(!geo)return null;
  const {a,b,vertical:v,kind}=hit;
  const title=(kinds[kind]+' · '+a.layer+' × '+b.layer).slice(0,200);
  const description=[
    'Interferências · '+labels[status(hit)],
    ...[a,b].map((item,i)=>[i?'B':'A',sourceLabel(sources[i]),item.layer,objectLabel(item),item.areas.map(areaLabel).join(', ')].filter(Boolean).join(' · ')),
    kind==='near'&&'Ponto médio entre traçados. Distância em planta de '+meters(hit.distance)+'.',
    'Tolerância horizontal de '+meters(tolerance)+'.',
    v?'Fundo A '+meters(v.zA)+' · Fundo B '+meters(v.zB)+' · Folga vertical estimada '+meters(v.clearance)+'.':
      'Sem dados suficientes para avaliar a separação vertical.',
    'Conferir a posição, as cotas e as dimensões externas com a equipe de engenharia.'
  ].filter(Boolean).join('\n').slice(0,2000);
  return {type:'occurrence',geo,areaId:a.areas[0]?.id||b.areas[0]?.id||'',vision:{title,description}};
}

export function reviewCSV(data,hits,sources,tolerance,truncated){
  const headings=['Obra','Análise','Tipo','Situação','Tolerância horizontal (m)','Distância em planta (m)','Referência','Leste (m)','Norte (m)',
    ...['A','B'].flatMap(letter=>['Projeto','Camada','Objeto','Identificador','Trechos','Cota de fundo (m)'].map(title=>title+' '+letter)),
    'Folga vertical estimada (m)'];
  const rows=hits.map(hit=>{
    const {point,crs}=surveyPoint(data,hit);
    return [data.name,truncated?'Parcial · limite de processamento':'Seleção atual',kinds[hit.kind],labels[status(hit)],
      decimal(tolerance),decimal(hit.distance),crs,decimal(point?.[0]),decimal(point?.[1]),
      ...[hit.a,hit.b].flatMap((item,i)=>[sourceLabel(sources[i]),item.layer,item.name,item.objectId||item.id,
        item.areas.map(areaLabel).join(' | '),decimal(i?hit.vertical?.zB:hit.vertical?.zA)]),
      decimal(hit.vertical?.clearance)];
  });
  // Keep signed measurements numeric. Untrusted CAD labels still pass through csvCell.
  const numeric=new Set([4,5,7,8,14,20,21]);
  const line=row=>row.map((v,i)=>numeric.has(i)?v:csvCell(typeof v==='string'?v.trim():v)).join(';');
  return '\uFEFF'+[headings.map(csvCell).join(';'),...rows.map(line)].join('\r\n');
}
