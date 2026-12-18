import {cadDisciplines} from './cadDiscipline.js';

const keyOf=key=>Object.hasOwn(cadDisciplines,key)?key:'';
export const serviceDiscipline=key=>keyOf(key)&&key!=='outros'?cadDisciplines[key]:'';

// Keep the file ID, never the label, as the link between a takeoff and its drawing.
// Legacy projects can carry the import metadata only on the individual objects.
export function drawingSources(data){
  const result=new Map(),retired=new Set();
  function add(source,id=source?.fileId){
    if(!id||!source)return;
    if(source.supersededBy){retired.add(id);result.delete(id);return;}
    if(retired.has(id))return;
    const prior=result.get(id);
    if(prior?.discipline&&prior.name&&prior.revision)return;
    result.set(id,{fileId:id,name:prior?.name||source.name||'',discipline:prior?.discipline||keyOf(source.discipline),
      revision:prior?.revision||source.revision});
  }
  for(const source of data.cadSources||[])add(source);
  for(const doc of data.files||[])if(doc.cadImport)add({...doc.cadImport,name:doc.name},doc.id);
  for(const list of [data.roads,data.lots,data.cadDetails])for(const item of list||[])add(item.source);
  return [...result.values()].map(s=>({...s,name:s.name||s.fileId,revision:s.revision||1}));
}
export function drawingKey(data,id){
  if(!id)return '';
  return drawingSources(data).find(s=>s.fileId===id)?.discipline||'';
}
export function distinctDisciplines(a,b){
  return Boolean(serviceDiscipline(a)&&serviceDiscipline(b)&&a!==b);
}

export function sourceLabel(source){
  return [cadDisciplines[keyOf(source.discipline)],source.name,'R'+source.revision].filter(Boolean).join(' · ');
}

// A service measured on another drawing follows its own geometry in that view.
// Keep the original area ID, order, budget and production in the full project.
export function drawingAreas(areas,fileId){
  if(!fileId)return areas;
  return areas.flatMap(area=>{
    const base=area.selection?.fileId||area.services.find(s=>s.id===area.anchorSectionId)?.source?.fileId;
    const services=area.services.filter(s=>(s.takeoff?.fileId||base)===fileId);
    if(base!==fileId&&!services.length)return [];
    return [{...area,services,selection:base===fileId?area.selection:services[0].takeoff}];
  });
}
export function drawingGeometry(data,fileId,withUrban=false){
  if(!fileId)return data;
  const ids=new Set([fileId]);
  if(withUrban)for(const s of drawingSources(data))if(s.discipline==='urbanismo')ids.add(s.fileId);
  const inFile=item=>ids.has(item.source?.fileId);
  return {...data,roads:(data.roads||[]).filter(inFile),lots:(data.lots||[]).filter(inFile),
    cadDetails:(data.cadDetails||[]).filter(inFile)};
}
