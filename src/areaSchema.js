// Earlier previews populated the project with unconfirmed axis suggestions.
// Preserve the original ledger. Hide only untouched suggestions, not established
// stretches, adjusted geometry, assigned work or a project's financial history.
export function activeSections(data){
  if(!data.sections.some(s=>s.origin==='automatic'))return data.sections;
  const inUse=new Set();
  for(const key of ['entries','resources','expenses','schedule']){
    for(const item of data[key]||[]){
      inUse.add(item.sectionId);
      if(item.predecessorId)inUse.add(item.predecessorId);
    }
  }
  return data.sections.filter(s=>s.origin!=='automatic'||!s.needsQuantityReview||
    s.areaId||s.takeoff||s.customName||s.geometryEdited||s.blocked||s.deadline||
    (s.responsible&&s.responsible!=='A definir')||s.target!==1||s.unit!=='un'||
    (s.notes&&!String(s.notes).startsWith('Gerado a partir do sistema viário.'))||
    inUse.has(s.id)||Object.hasOwn(data.areaPlan||{},s.id));
}

export function areaCount(data){
  return (data.workAreas?.length||0)+activeSections(data).filter(s=>!s.areaId).length;
}

const code=n=>'T'+String(n).padStart(2,'0');
export function areaRows(data){
  const rows=(data.workAreas||[]).map(a=>({...a,code:code(a.number),services:[],legacy:false}));
  const byId=new Map(rows.map(a=>[a.id,a])),used=new Set(rows.map(a=>a.number));
  let next=1;
  for(const s of activeSections(data)){
    if(s.areaId){byId.get(s.areaId)?.services.push(s);continue;}
    while(used.has(next))next++;
    rows.push({id:s.id,number:next,code:code(next),name:s.name,street:s.street||'',
      anchorSectionId:s.id,selection:s.takeoff||null,services:[s],legacy:true});
    next++;
  }
  const ranks=new Map((data.areaOrder||[]).map((id,i)=>[id,i]));
  const rank=id=>ranks.get(id)??ranks.size;
  rows.sort((a,b)=>rank(a.id)-rank(b.id)||a.number-b.number);
  return rows.map((a,i)=>({...a,position:i+1,date:data.areaPlan?.[a.id]?.date||''}));
}

export function validAreaDate(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value.startsWith('0000'))return false;
  const day=new Date(value+'T12:00:00Z');
  return Number.isFinite(day.getTime())&&day.toISOString().slice(0,10)===value;
}

function validateAreaPlan(data){
  if(data.areaOrder===undefined&&data.areaPlan===undefined)return;
  const ids=new Set([...(Array.isArray(data.workAreas)?data.workAreas:[]).map(a=>a?.id),
    ...data.sections.filter(s=>!s.areaId).map(s=>s.id)]);
  if(data.areaOrder!==undefined&&(!Array.isArray(data.areaOrder)||
    new Set(data.areaOrder).size!==data.areaOrder.length||data.areaOrder.some(id=>!ids.has(id))))
    throw Error('Ordem de execução com trecho repetido ou ausente.');
  if(data.areaPlan===undefined)return;
  if(!data.areaPlan||typeof data.areaPlan!=='object'||Array.isArray(data.areaPlan))
    throw Error('Cronograma de trechos inválido.');
  for(const [id,line] of Object.entries(data.areaPlan)){
    if(!ids.has(id)||!line||typeof line!=='object'||Array.isArray(line))
      throw Error('O cronograma ou o orçamento aponta para um trecho ausente.');
    if(line.date!==undefined&&!validAreaDate(line.date))throw Error('Data inválida no cronograma de trechos.');
  }
}

// A legacy service can become the anchor of an explicit area. Its service ID
// must not change and its position, price and date must travel with the area.
export function moveAreaReferences(data,prior,id){
  let next=data;
  if(data.occurrences?.some(item=>item.areaId===prior))
    next={...next,occurrences:data.occurrences.map(item=>item.areaId===prior?{...item,areaId:id}:item)};
  if(data.areaOrder?.includes(prior))
    next={...next,areaOrder:data.areaOrder.map(value=>value===prior?id:value)};
  if(Object.hasOwn(data.areaPlan||{},prior)){
    const {[prior]:plan,...rest}=data.areaPlan;
    next={...next,areaPlan:{...rest,[id]:plan}};
  }
  return next;
}

export function baseSelection(t){
  const base={...t,unit:t.baseUnit,target:Number(t.base.toFixed(3)),width:null,thickness:null,factor:null};
  if(!(base.target>0))throw Error('A quantidade do trecho é muito pequena para a unidade escolhida.');
  return base;
}

const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=200;
const norm=value=>String(value||'').trim().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
const positive=n=>Number.isFinite(n)&&n>0;
export function validateWorkAreas(data){
  validateAreaPlan(data);
  if(data.workAreas===undefined&&!data.sections.some(s=>s.areaId))return;
  if(!Array.isArray(data.workAreas)||data.workAreas.length>1000)throw Error('Cadastro de trechos inválido.');
  const areas=new Map(),codes=new Set(),owners=new Map(),serviceKeys=new Set();
  const services=new Map(data.sections.map(s=>[s.id,s]));
  for(const a of data.workAreas){
    if(!a||!text(a.id)||areas.has(a.id)||services.has(a.id)||!text(a.name)||typeof a.street!=='string'||a.street.length>200)
      throw Error('Trecho sem identificação ou com cadastro inválido.');
    if(!Number.isInteger(a.number)||a.number<1||codes.has(a.number))throw Error('Código de trecho inválido ou repetido.');
    areas.set(a.id,a);codes.add(a.number);
    if(a.anchorSectionId&&services.get(a.anchorSectionId)?.areaId!==a.id)throw Error('O traçado original do trecho está ausente.');
    const t=a.selection;
    if(!t&&!a.anchorSectionId)throw Error('Defina o trecho pela seleção na planta.');
    if(!t)continue;
    if(!Array.isArray(t.items)||!t.items.length||!positive(t.base)||!['m','m²','un'].includes(t.baseUnit)||
       !positive(t.target)||t.unit!==t.baseUnit||Number(t.base.toFixed(3))!==t.target||!Number.isInteger(t.count)||t.count<1)
      throw Error('A seleção do trecho está incompleta.');
    for(const ref of t.items){
      if(!text(ref?.id)||owners.has(ref.id)||typeof ref.geometry!=='string')throw Error('Objeto do projeto ausente ou atribuído a mais de um trecho.');
      owners.set(ref.id,a.id);
    }
  }
  for(const s of data.sections){
    if(!s.areaId)continue;
    const area=areas.get(s.areaId);
    if(!area||area.name!==s.name||area.street!==s.street)throw Error('O cadastro do serviço diverge do trecho. Renomeie o trecho no cadastro central.');
    if(!text(s.discipline)||typeof s.service!=='string'||s.service.length>200)throw Error('Confira o nome e a disciplina do serviço.');
    const key=JSON.stringify([s.areaId,norm(s.discipline),norm(s.service)||norm(s.discipline)]);
    if(serviceKeys.has(key))throw Error('Este serviço já existe no trecho. Informe uma etapa diferente para distingui-lo.');
    serviceKeys.add(key);
  }
  for(const s of data.sections)for(const item of s.takeoff?.items||[]){
    if(owners.has(item.id)&&owners.get(item.id)!==s.areaId)
      throw Error('O objeto da meta já pertence a outro trecho.');
  }
}
