import {areaRows,validAreaDate} from './areaSchema.js';
import {validateDiaryAttachments} from './diaryFiles.js';
import {mapLocation,metricPlan,pointOnPlan,validateGeo} from './geoRecords.js';
import {metersToPlan,resolveCRS,planToMeters} from './geoReference.js';
import {today,csvCell} from './model.js';

export const recordTypes={decisions:'Decisão',quality:'Qualidade',survey:'As built'};
export const recordStates={pending:'Em análise',approved:'Aprovado',rejected:'Revisar'};
const num=n=>Number.isFinite(n)&&Math.abs(n)<1e9;
const text=(s,n,optional=false)=>typeof s==='string'&&s.length<=n&&(optional||!!s.trim());
const time=s=>text(s,24)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString()===s;
const validState=s=>Object.hasOwn(recordStates,s);
const val=s=>String(s??'').trim();
const check=(ok,msg)=>{if(!ok)throw Error(msg);};
const areaName=a=>a.code+' · '+a.name;
const isOpen=r=>r.status!=='approved';
const system=data=>resolveCRS(data.mapReference)?.code||null;
const localCode=data=>String(data.mapReference?.crs||data.mapReference?.fieldCrs||'').trim();

function number(s,required=false){
  let str=val(s);
  if(!str&&!required)return null;
  if(/^[+-]?\d{1,3}(?:\.\d{3})+,\d+$/.test(str))str=str.replaceAll('.','');
  const n=Number(str.replace(',','.'));
  check(/^[+-]?\d+(?:[.,]\d+)?$/.test(str)&&num(n),'Confira os valores numéricos. Use ponto ou vírgula decimal.');
  return n;
}

function location(data,p){
  check(metricPlan(data),'Abra uma planta em metros para cadastrar pontos executados.');
  const easting=number(p?.easting,true),northing=number(p?.northing,true);
  const geo=mapLocation(data,metersToPlan(data.mapReference,[easting,northing]));
  return {...geo,elevation:number(p.elevation),localCode:geo.crs?'':localCode(data)};
}

export function deviation(r){
  const a=r.planned,b=r.measured;
  const east=b.easting-a.easting,north=b.northing-a.northing;
  return {east,north,horizontal:Math.hypot(east,north),
    vertical:a.elevation==null||b.elevation==null?null:b.elevation-a.elevation};
}

export function acceptanceIssue(r){
  if(r.type==='quality'){
    if(r.low!==null||r.high!==null){
      if(r.value===null)return 'Falta o valor medido.';
      if(r.low!==null&&r.value<r.low||r.high!==null&&r.value>r.high)return 'Resultado fora da faixa informada.';
    }
    if(!r.result&&!num(r.value))return 'Registre o resultado da inspeção.';
  }
  if(r.type==='survey'){
    const d=deviation(r);
    if(r.limitXY!==null&&d.horizontal>r.limitXY+1e-8)return 'Desvio horizontal maior que a tolerância.';
    if(r.limitZ!==null&&d.vertical===null)return 'As duas cotas são necessárias para verificar a tolerância vertical.';
    if(r.limitZ!==null&&Math.abs(d.vertical)>r.limitZ+1e-8)return 'Desvio vertical maior que a tolerância.';
  }
  return '';
}

function validateReview(r){
  check(r&&validState(r.status)&&text(r.responsible,200)&&validAreaDate(r.due),'Confira o responsável, o prazo e a situação.');
  if(r.type==='quality'){
    check(['inspection','test'].includes(r.checkType)&&text(r.criteria,1200)&&text(r.result,1200,true),'Informe a modalidade e o critério de aceite.');
    const numbers=[r.low,r.high,r.value];
    check(numbers.every(n=>n===null||num(n))&&text(r.unit,32,numbers.every(n=>n===null)),'Confira os limites, o valor e a unidade do ensaio.');
    check(r.low===null||r.high===null||r.low<=r.high,'O mínimo não pode superar o máximo.');
  }else if(r.type==='survey'){
    const a=r.planned,b=r.measured;
    for(const p of [a,b]){
      check(p&&p.source==='map'&&(p.elevation===null||num(p.elevation))&&text(p.localCode,512,true),'Confira as coordenadas e a cota.');
      validateGeo(p);
    }
    check(a.crs===b.crs&&a.localCode===b.localCode&&JSON.stringify(a.frame)===JSON.stringify(b.frame),
      'Use o mesmo sistema de referência para os dois pontos.');
    check([r.limitXY,r.limitZ].every(v=>v===null||num(v)&&v>=0),'Confira as tolerâncias em metros.');
    check(text(r.method,240),'Informe a origem do levantamento.');
  }
  if(r.status==='approved'){
    const error=acceptanceIssue(r);
    check(!error,error);
  }
}

export function validateRecords(records){
  if(records===undefined)return records;
  check(Array.isArray(records)&&records.length<=5000,'Use até 5.000 registros VDC por obra.');
  const ids=new Set();
  for(const r of records){
    check(r&&text(r.id,200)&&!ids.has(r.id)&&Object.hasOwn(recordTypes,r.type),'Registro VDC inválido ou repetido.');
    ids.add(r.id);
    check(text(r.title,180)&&validAreaDate(r.date)&&text(r.notes,3000,true),'Confira o título, a data e a descrição do registro.');
    check(text(r.areaId,200,r.type==='decisions')&&text(r.areaLabel,300,true)&&text(r.sectionId,200,true)&&
      text(r.entryId,200,true)&&text(r.occurrenceId,200,true),'Vínculo de registro inválido.');
    check(Array.isArray(r.history)&&r.history.length>0&&r.history.length<=500,'Histórico VDC inválido.');
    for(const e of r.history){
      check(time(e.at)&&text(e.author,320)&&validState(e.status)&&text(e.note,2500,e.status==='pending')&&
        text(e.responsible,200)&&validAreaDate(e.due),'Confira o histórico do registro.');
      if(e.previous){
        check(e.previous.type===r.type,'Tipo de revisão inválido.');
        validateReview(e.previous);
      }
    }
    const latest=r.history.at(-1);
    check(latest.status===r.status&&latest.responsible===r.responsible&&latest.due===r.due,'O último parecer diverge do registro.');
    validateReview(r);
    validateDiaryAttachments(r.attachments);
    check(!r.archivedFiles||Array.isArray(r.archivedFiles)&&r.archivedFiles.every(s=>text(s,400)),'Confira a lista de documentos arquivados.');
  }
  return records;
}

// Archive the original CRS/frame with each survey. A manual change of UTM
// never moves an older local point to the new datum by implication.
export function currentSurvey(data,r){
  if(r?.type!=='survey'||!metricPlan(data))return null;
  const fresh=p=>{
    if(system(data)!==p.crs||(!p.crs&&localCode(data)!==p.localCode))return null;
    const xy=pointOnPlan(data,p);
    return xy?{...p,x:xy[0],y:xy[1]}:null;
  };
  const planned=fresh(r.planned),measured=fresh(r.measured);
  return planned&&measured?{...r,planned,measured}:null;
}
export function surveyRecords(data){
  return (data.vdc?.records||[]).map(r=>currentSurvey(data,r)).filter(Boolean);
}
export function recordSummary(data,day=today()){
  const rows=data.vdc?.records||[];
  return {total:rows.length,open:rows.filter(isOpen).length,overdue:rows.filter(r=>isOpen(r)&&r.due<day).length,
    approved:rows.filter(r=>!isOpen(r)).length,rejected:rows.filter(r=>r.status==='rejected').length,
    surveyed:rows.filter(r=>r.type==='survey').length,decisions:rows.filter(r=>r.type==='decisions').length,
    quality:rows.filter(r=>r.type==='quality').length};
}

export function resolvedArea(areas,r){
  return areas.find(a=>a.id===r.areaId)||areas.find(a=>a.anchorSectionId===r.areaId);
}

function fields(data,input){
  const f={type:input.type,status:input.status,responsible:val(input.responsible),due:input.due};
  if(f.type==='quality'){
    Object.assign(f,{checkType:input.checkType,criteria:val(input.criteria),result:val(input.result),unit:val(input.unit),
      value:number(input.value),low:number(input.low),high:number(input.high)});
  }
  if(f.type==='survey'){
    Object.assign(f,{planned:location(data,input.planned),measured:location(data,input.measured),
      method:val(input.method),limitXY:number(input.limitXY),limitZ:number(input.limitZ)});
  }
  validateReview(f);
  return f;
}

export function saveRecord(data,input,author,attachments=[],id=crypto.randomUUID(),at=new Date().toISOString()){
  const old=data.vdc?.records||[];
  const before=input.id?old.find(r=>r.id===input.id):null;
  if(input.id)check(before&&input.history?.length===before.history.length,'O histórico mudou. Reabra o registro.');
  if(before){
    check(before.type===input.type,'Abra o registro correto.');
    if(before.type==='survey')check(currentSurvey(data,before),'A referência da planta mudou. Registre um novo levantamento.');
    check(val(input.comment),'Descreva a alteração ou o parecer para a equipe.');
  }
  const next=fields(data,input);
  const area=resolvedArea(areaRows(data),before||input);
  const sectionId=before?.sectionId??val(input.sectionId);
  if(!before){
    check((!input.areaId&&input.type==='decisions')||area,'Selecione um trecho ativo da obra.');
    check(!sectionId||area?.services.some(s=>s.id===sectionId),'Confira o serviço vinculado ao trecho.');
    check(input.date<=today(),'A data de registro não pode ser futura.');
  }
  const links={};
  for(const [field,items] of [['occurrenceId',data.occurrences],['entryId',data.entries]]){
    const link=val(input[field]);
    if(before?.[field]&&before[field]!==link)throw Error('Preserve o vínculo original com o diário.');
    if(link&&link!==before?.[field])check(items?.some(r=>r.id===link),'O registro de origem está indisponível.');
    links[field]=link;
  }
  const event={at,author:val(author)||'Equipe',status:next.status,note:val(input.comment),responsible:next.responsible,due:next.due};
  if(before){
    const {history,attachments:files,archivedFiles,...previous}=before;
    event.previous=previous;
  }
  const row={...(before||{id,title:val(input.title),date:input.date,notes:val(input.notes),
      areaId:area?.id||'',areaLabel:area?areaName(area):'',sectionId}),
    ...next,...links,attachments:[...(before?.attachments||[]),...attachments],history:[...(before?.history||[]),event]};
  const records=[row,...old.filter(r=>r.id!==before?.id)];
  validateRecords(records);
  return {...data,vdc:{...data.vdc,records}};
}

export function detachRecordFiles(vdc){
  if(!Array.isArray(vdc?.records))return vdc;
  return {...vdc,records:vdc.records.map(r=>{
    if(!r.attachments?.length)return r;
    const {attachments,...row}=r;
    return {...row,archivedFiles:[...(row.archivedFiles||[]),...attachments.map(a=>a.kind+' · '+a.name)]};
  })};
}

export function recordsCSV(records){
  const headers=['Registro','Título','Data','Situação','Responsável','Prazo','Trecho de origem','Serviço ID','Detalhes','Critério','Resultado',
    'Mínimo','Máximo','Valor','Unidade','Levantamento','Referência','Projeto E','Projeto N','Projeto Z','Executado E','Executado N','Executado Z',
    'Desvio XY (m)','Diferença Z (m)','Tolerância XY','Tolerância Z','Ocorrência ID','Diário ID','Anexos','Pareceres'];
  const cell=v=>typeof v==='number'?'"'+String(Number(v.toFixed(6))).replace('.',',')+'"':csvCell(v);
  const rows=records.map(r=>{
    const a=r.planned,b=r.measured,d=r.type==='survey'?deviation(r):null;
    return [recordTypes[r.type],r.title,r.date,recordStates[r.status],r.responsible,r.due,r.areaLabel,r.sectionId,r.notes,r.criteria,r.result,
      r.low,r.high,r.value,r.unit,r.method,a?.crs||a?.localCode||(a?'Local':''),a?.easting,a?.northing,a?.elevation,b?.easting,b?.northing,b?.elevation,
      d?.horizontal,d?.vertical,r.limitXY,r.limitZ,r.occurrenceId,r.entryId,[...(r.attachments||[]).map(a=>a.name),...(r.archivedFiles||[])].join(' | '),
      r.history.map(e=>[e.at,e.author,recordStates[e.status],e.responsible,e.due,e.note].join(' · ')).join('\n')];
  });
  return '\uFEFF'+[headers,...rows].map(row=>row.map(cell).join(';')).join('\r\n');
}

export function demoRecords(data,day=today()){
  if(!data.demo)return [];
  const defaultFields={date:day,due:day,status:'pending',responsible:'Engenharia',notes:'Exemplo fictício da demonstração.'};
  let copy={...data,vdc:{records:[]}};
  const sample=(input,id)=>{
    const area=areaRows(copy).find(a=>a.services.some(s=>s.id===input.sectionId));
    if(area)copy=saveRecord(copy,{...defaultFields,...input,areaId:area.id},'Equipe demo',[],id);
  };
  sample({type:'decisions',title:'Sequência de liberação da pista norte',sectionId:'P01',
    notes:'Reunir drenagem e pavimentação para definir a liberação da pista após a inspeção da rede.'},'ice-sample');
  sample({type:'quality',title:'Conferência de juntas do coletor',sectionId:'D01',checkType:'inspection',
    criteria:'Conferir todas as juntas do trecho e registrar a inspeção em campo.',result:'Vistoria iniciada.'},'quality-sample');
  if(metricPlan(data)&&data.coordinationSample&&!system(data)){
    const [easting,northing]=planToMeters(data.mapReference,[450,220]);
    sample({type:'survey',title:'Fundo do coletor junto ao ramal',sectionId:'D01',method:'Levantamento fictício',
      planned:{easting,northing,elevation:100.242},measured:{easting:easting+.03,northing:northing-.04,elevation:100.251}},'survey-sample');
  }
  return copy.vdc.records;
}
