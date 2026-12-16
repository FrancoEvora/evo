import {uid,disciplines,units,validateData} from './model.js';
import {reviewSelection,takeoffChanged,takeoffInventory} from './takeoff.js';
import {parseTarget} from './sectionAction.js';

const clean=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
const code=n=>'T'+String(n).padStart(2,'0');
const assignment=(a)=>({areaId:a.id,name:a.name,street:a.street,customName:true});
function title(values){
  const name=clean(values.name),street=clean(values.street);
  if(!name||name.length>200)throw Error('Informe um nome de até 200 caracteres para o trecho.');
  if(street.length>200)throw Error('Informe a rua ou o setor com até 200 caracteres.');
  return {name,street};
}

// Read older projects without rewriting them. An existing service becomes an
// explicit shared location only when another service is added to that stretch.
export function areaRows(data){
  const rows=(data.workAreas||[]).map(a=>({...a,code:code(a.number),services:[],legacy:false}));
  const byId=new Map(rows.map(a=>[a.id,a])),used=new Set(rows.map(a=>a.number));
  let next=1;
  for(const s of data.sections){
    if(s.areaId){byId.get(s.areaId)?.services.push(s);continue;}
    while(used.has(next))next++;
    rows.push({id:s.id,number:next,code:code(next),name:s.name,street:s.street||'',
      anchorSectionId:s.id,selection:s.takeoff||null,services:[s],legacy:true});
    next++;
  }
  return rows.sort((a,b)=>a.number-b.number);
}
function resolve(data,id){
  const a=areaRows(data).find(row=>row.id===id);
  if(!a)throw Error('Trecho não encontrado nesta obra.');
  return a;
}
function serviceFor(area,values){
  const service=clean(values.service),discipline=values.discipline;
  if(!disciplines.includes(discipline))throw Error('Escolha uma disciplina para o serviço.');
  if(service.length>200)throw Error('O serviço deve ter até 200 caracteres.');
  const responsible=clean(values.responsible)||'A definir',deadline=values.deadline||'';
  if(responsible.length>200)throw Error('Confira o responsável.');
  if(deadline&&!/^\d{4}-\d{2}-\d{2}$/.test(deadline))throw Error('Confira o prazo previsto.');
  return {id:uid(),...assignment(area),discipline,service,responsible,deadline,
    origin:'area',points:[],needsQuantityReview:false,blocked:false,notes:''};
}
function baseSelection(t){
  // A conversion belongs to the service, never to the physical perimeter.
  const base={...t,unit:t.baseUnit,target:Number(t.base.toFixed(3)),width:null,thickness:null,factor:null};
  if(!(base.target>0))throw Error('A quantidade do trecho é muito pequena para a unidade escolhida.');
  return base;
}
const measured=(service,t)=>({...service,unit:t.unit,target:t.target,takeoff:t});
export function createWorkArea(data,details,selection){
  const identity=title(details);
  if(!selection?.ids?.length||selection.reviewed!==true)throw Error('Marque e confira os objetos do trecho antes de salvar.');
  if((data.workAreas?.length||0)>=1000)throw Error('A obra atingiu o limite de trechos.');
  const t=reviewSelection(data,{ids:selection.ids,reviewed:true,...(details.withService===true?
    {width:selection.width,thickness:selection.thickness,factor:selection.factor}:{})});
  const area={id:uid(),...identity,number:(areaRows(data).at(-1)?.number||0)+1,
    createdAt:new Date().toISOString(),selection:baseSelection(t)};
  const next={...data,workAreas:[...(data.workAreas||[]),area]};
  if(details.withService===true){
    const first=measured(serviceFor(area,details),t);
    next.sections=[...data.sections,first];
  }
  return validateData(next);
}

export function renameWorkArea(data,id,values){
  const area=resolve(data,id);
  const info=title({name:values.name,street:values.street??area.street});
  const sections=data.sections.map(s=>(area.legacy?s.id===id:s.areaId===id)?{...s,...info,customName:true}:s);
  const next={...data,sections};
  if(!area.legacy)next.workAreas=data.workAreas.map(a=>a.id===id?{...a,...info}:a);
  return validateData(next);
}
export function addAreaService(data,id,values){
  if(values.confirmed!==true)throw Error('Confira a meta do serviço antes de salvar.');
  const row=resolve(data,id);
  let area=row,sections=data.sections,workAreas=data.workAreas||[];
  if(row.legacy){
    const s=row.services[0];
    area={id:uid(),number:row.number,name:s.name,street:s.street||'',anchorSectionId:s.id,
      selection:s.takeoff?baseSelection(s.takeoff):null,createdAt:new Date().toISOString()};
    workAreas=[...workAreas,area];
    sections=sections.map(item=>item===s?{...s,...assignment(area),service:s.service||''}:item);
  }
  let next=serviceFor(area,values);
  if(values.useBase===true){
    const t=area.selection;
    if(!t||takeoffChanged({unit:t.unit,target:t.target,takeoff:t},takeoffInventory(data).rows))
      throw Error('Confira a revisão dos objetos originais do trecho antes de usar essa quantidade.');
    next=measured(next,{...t,reviewedAt:new Date().toISOString()});
  }else{
    if(!units.includes(values.unit))throw Error('Escolha a unidade do serviço.');
    next={...next,unit:values.unit,target:parseTarget(values.quantity)};
  }
  return validateData({...data,workAreas,sections:[...sections,next]});
}
