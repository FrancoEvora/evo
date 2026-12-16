// Physical locations are independent of section IDs used by the service ledger.
export function areaCount(data){
  return (data.workAreas?.length||0)+data.sections.filter(s=>!s.areaId).length;
}

const text=value=>typeof value==='string'&&value.trim().length>0&&value.length<=200;
const norm=value=>String(value||'').trim().normalize('NFD').replace(/\p{M}/gu,'').replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
const positive=n=>Number.isFinite(n)&&n>0;
export function validateWorkAreas(data){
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
