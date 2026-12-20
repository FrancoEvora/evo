import {detachRecordFiles} from './vdcRecords.js';
import {validateDiaryAttachments} from './diaryFiles.js';

export function checkExecutionDate(date,latest){
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>latest||
      !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)
    throw Error('Informe uma data de execução válida, até hoje.');
}

function field(value,label,max,required=false){
  if(value==null)value='';
  if(typeof value!=='string'||value.trim().length>max||required&&!value.trim())
    throw Error('Confira o campo '+label+' (até '+max+' caracteres).');
  return value.trim();
}
function number(value,label,positive=false,required=false){
  if(value==null||value===''){
    if(required)throw Error('Informe '+label+'.');
    return null;
  }
  if(typeof value==='string'&&/^\d+([.,]\d+)?$/.test(value.trim()))value=Number(value.trim().replace(',','.'));
  if(!Number.isFinite(value)||value>1e12||value<0||positive&&value===0)
    throw Error('Confira '+label+'. Informe um número '+(positive?'maior que zero.':'não negativo.'));
  return value;
}

export function standaloneRecord(input,latest){
  checkExecutionDate(input.date,latest);
  if(input.sectionId!=null&&input.sectionId!=='')throw Error('Uma execução avulsa não tem trecho.');
  const quantity=number(input.quantity,'a quantidade executada',true);
  const unit=field(input.unit,'Unidade',20);
  if((quantity!=null)!==!!unit)throw Error('Informe a quantidade e a unidade juntas ou deixe ambas em branco.');
  const items=input.resources??[];
  if(!Array.isArray(items)||items.length>40)throw Error('Use até 40 recursos por execução.');
  const resources=items.map(item=>({
    name:field(item?.name,'Recurso',200,true),
    unit:field(item.unit,'Unidade do recurso',20,true),
    quantity:number(item.quantity,'o consumo do recurso',true,true),
    price:number(item.price,'o preço unitário do recurso')
  }));
  return {kind:'standalone',sectionId:null,activity:field(input.activity,'Atividade',240,true),
    location:field(input.location,'Local',300),date:input.date,team:field(input.team,'Equipe',200),
    note:field(input.note,'Observações',10000),quantity,unit,amount:number(input.amount,'o gasto total'),resources};
}

export function validateStandalone(entry,latest){
  const record=standaloneRecord(entry,latest);
  if(['activity','location','team','note','unit'].some(key=>typeof entry[key]!=='string')||
     entry.sectionId!==null||entry.quantity!==record.quantity||entry.amount!==record.amount||
     !Array.isArray(entry.resources)||entry.resources.some((r,i)=>
       r.price!==record.resources[i].price||r.quantity!==record.resources[i].quantity))
    throw Error('Quantidades e valores inválidos na execução avulsa.');
}

export function attachToEntry(data,id,files){
  const entry=data.entries.find(e=>e.id===id);
  if(!entry)throw Error('O lançamento não está mais no diário. Atualize a obra.');
  if(!files?.length)throw Error('Escolha pelo menos um anexo.');
  const attachments=validateDiaryAttachments([...(entry.attachments||[]),...files]);
  return {...data,entries:data.entries.map(e=>e===entry?{...e,attachments}:e)};
}

// Older web releases reject entries with no matching section. Keep the two
// ledgers together in the same project revision, separating them only on disk.
export function serializeDiary(data){
  const standaloneEntries=data.entries.filter(e=>e.kind==='standalone');
  if(!standaloneEntries.length)return data;
  return {...data,entries:data.entries.filter(e=>e.kind!=='standalone'),standaloneEntries};
}
export function openDiary(data){
  if(!data||!Object.hasOwn(data,'standaloneEntries'))return data;
  const {standaloneEntries,entries,...rest}=data;
  if(!Array.isArray(standaloneEntries)||!Array.isArray(entries)||standaloneEntries.some(e=>e?.kind!=='standalone'))
    throw Error('O diário de obra está inválido.');
  const combined=[...entries,...standaloneEntries];
  combined.sort((a,b)=>String(b?.createdAt||'').localeCompare(String(a?.createdAt||'')));
  return {...rest,entries:combined};
}

// A management backup is portable. It cannot grant access to private files
// from the original project or silently link a copy to another owner.
export function detachDiaryFiles(data){
  const {orthophoto,sheets,...portable}=data;
  if(portable.vdc)portable.vdc=detachRecordFiles(portable.vdc);
  if(data.occurrences)portable.occurrences=data.occurrences.map(item=>{
    const {attachments,...rest}=item;
    if(!attachments?.length)return item;
    return {...rest,archivedFiles:[...(rest.archivedFiles||[]),...attachments.map(a=>a.kind+' · '+a.name)]};
  });
  return {...portable,entries:data.entries.map(entry=>{
    if(!entry.attachments?.length)return entry;
    const {attachments,...rest}=entry;
    const names=attachments.map(a=>a.kind+' · '+a.name).join(', ');
    return {...rest,archivedFiles:[...(rest.archivedFiles||[]),names]};
  })};
}

// Reapply just an additive diary change on top of a concurrent web/tablet save.
// Never replace a more recent approval, change the work scope or exceed a goal.
export function mergeDiaryAddition(current,previous,entry,files,appendFiles){
  const same=current.entries.find(e=>e.id===entry.id);
  if(appendFiles){
    if(!same)throw Error('Esta execução não está mais disponível. Reabra a obra.');
    const pending=files.filter(f=>!same.attachments?.some(a=>a.id===f.id&&a.sha256===f.sha256));
    return pending.length?attachToEntry(current,entry.id,pending):current;
  }
  if(same)throw Error('Este lançamento já foi salvo. Reabra a versão salva antes de conferir os dados.');
  if(entry.kind!=='standalone'){
    const before=previous.sections.find(s=>s.id===entry.sectionId);
    const after=current.sections.find(s=>s.id===entry.sectionId);
    if(!before||!after||after.needsQuantityReview||
       ['name','unit','target','areaId','service','discipline'].some(key=>before[key]!==after[key]))
      throw Error('O serviço mudou em outro dispositivo. Atualize a obra e confira a meta antes de lançar.');
  }
  return {...current,entries:[entry,...current.entries]};
}
