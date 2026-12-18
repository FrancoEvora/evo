import {cadDisciplines} from './cadDiscipline.js';
import {drawingSources} from './drawingSources.js';

// The outline and a service quantity can legitimately come from different drawings.
// Only use the outline as a fallback when no service takeoff exists.
export function areaOrigin(area) {
  return area?.selection || area?.services?.find(s=>s.id===area.anchorSectionId)?.source;
}

export function serviceOrigin(area,service) {
  return service?.takeoff || areaOrigin(area);
}

export function fromDrawing(area,fileId) {
  return !fileId || areaOrigin(area)?.fileId===fileId || area.services.some(s=>s.takeoff?.fileId===fileId);
}

// This is a view for the weekly agenda. Keep the full data object for writes,
// balances, predecessor checks and the global execution order.
export function scopeSchedule(areas,fileId) {
  if(!fileId)return areas;
  return areas.filter(area=>fromDrawing(area,fileId)).map(area=>{
    const services=area.services.filter(s=>serviceOrigin(area,s)?.fileId===fileId);
    return {...area,services,hiddenServices:services.length!==area.services.length};
  });
}

export function areaDrawings(data,areas) {
  const sources=new Map(drawingSources(data).map(s=>[s.fileId,s]));
  const used=new Map();
  function describe(ref) {
    if(!ref)return '';
    const source=sources.get(ref.fileId);
    const filename=ref.file||ref.name||source?.name;
    const revision=ref.revision||source?.revision;
    const key=source?.discipline||ref.discipline;
    const discipline=Object.hasOwn(cadDisciplines,key)?cadDisciplines[key]:'';
    return [discipline,filename,revision&&'R'+revision].filter(Boolean).join(' · ');
  }
  for(const area of areas){
    for(const ref of [areaOrigin(area),...area.services.map(s=>s.takeoff)]){
      if(ref?.fileId&&!used.has(ref.fileId))used.set(ref.fileId,describe(ref)||ref.fileId);
    }
  }
  const options=Array.from(used,([id,label])=>({id,label})).sort((a,b)=>a.label.localeCompare(b.label,'pt-BR',{numeric:true}));
  return {options,describe};
}
