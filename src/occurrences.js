import {areaRows,validAreaDate} from './areaSchema.js';
import {validateDiaryAttachments} from './diaryFiles.js';
import {comparePoint,validateGeo} from './geoRecords.js';

const localDay=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'});
const text=(value,max)=>typeof value==='string'&&value.length<=max;
const required=value=>text(value,200)&&!!value.trim();
const isoDate=value=>text(value,24)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;

export function validateOccurrences(data){
  const records=data.occurrences;
  if(records===undefined)return data;
  if(!Array.isArray(records)||records.length>10000)throw Error('Lista de ocorrências inválida ou acima de 10.000 registros.');
  if(!records.length)return data;
  const ids=new Set(), areas=new Set(areaRows(data).map(row=>row.id));
  const today=localDay.format(new Date());
  for(const item of records){
    if(!required(item?.id)||ids.has(item.id))throw Error('Ocorrência sem identificação ou repetida.');
    ids.add(item.id);
    if(!required(item.title))throw Error('Informe um título de até 200 caracteres.');
    if(!validAreaDate(item.date)||item.date>today)throw Error('Informe uma data de ocorrência válida, até hoje.');
    if(!text(item.responsible,200)||!text(item.note,2000))throw Error('Confira o responsável e a descrição da ocorrência.');
    if(item.areaId!==null&&!areas.has(item.areaId))throw Error('Selecione um trecho desta obra ou deixe sem trecho.');
    if(!['open','resolved'].includes(item.status)||!isoDate(item.createdAt)||
       (item.status==='resolved'?!isoDate(item.resolvedAt):item.resolvedAt!=null))
      throw Error('Situação ou horário da ocorrência inválido.');
    if(!item.geo)throw Error('Informe a posição da ocorrência na planta ou pelo GPS.');
    validateGeo(item.geo);
    if(item.comparison!=null){
      validateGeo(item.comparison);
      if(!comparePoint(item.geo,item.comparison))
        throw Error('Compare o GPS com um ponto da planta no mesmo sistema de coordenadas em metros.');
    }
    validateDiaryAttachments(item.attachments);
    if(item.archivedFiles!==undefined&&(!Array.isArray(item.archivedFiles)||item.archivedFiles.some(name=>!text(name,4000))))
      throw Error('Confira a lista de anexos da obra de origem.');
  }
  return data;
}

// Occurrences are observations, kept separate from quantities, approvals and costs.
export function addOccurrence(data,input,id=crypto.randomUUID()){
  const record={
    id,status:'open',createdAt:new Date().toISOString(),date:input.date,
    geo:input.geo,areaId:input.areaId===''?null:input.areaId??null,
    title:input.title?.trim(),responsible:input.responsible?.trim()??'',note:input.note?.trim()??'',
    attachments:input.attachments??[],...(input.comparison?{comparison:input.comparison}:{})
  };
  return validateOccurrences({...data,occurrences:[record,...(data.occurrences||[])]});
}

export function changeOccurrenceStatus(data,id,status){
  const current=data.occurrences?.find(record=>record.id===id);
  if(!current)throw Error('Ocorrência indisponível. Atualize a obra.');
  if(current.status===status)return data;
  const changed={...current,status,resolvedAt:status==='resolved'?new Date().toISOString():null};
  return validateOccurrences({...data,occurrences:data.occurrences.map(item=>item===current?changed:item)});
}
