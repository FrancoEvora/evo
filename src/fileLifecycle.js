import {conflictingCRS} from './geoReference.js';
import { validateData } from './model.js';
import { geometryKey } from './roads.js';

const layers = ['roads','lots','cadDetails'];
const hashOf = f => f.cadImport?.sha256 || f.nativeSource?.sha256;
const originals = entry => [entry.file, ...(entry.priorFiles || [])];
const empty = {roads:0,lots:0,details:0,linkedSections:0};
const hasGeometry = data => layers.some(k=>data[k]?.length) || data.sections?.some(s=>s.points?.length);
const sameName = (a,b) => a.name?.trim().toLowerCase() === b.name?.trim().toLowerCase();
const damaged = 'O histórico de revisões está incompleto ou ambíguo. Confira os originais antes de continuar.';

// Keep the immutable storage paths and the revision chain together. An older
// revision can still be the source cited on a section or in an adopted takeoff.
function family(data,id) {
  const byId=new Map(data.files.map(f=>[f.id,f]));
  const file=byId.get(id);
  if(!id || !file) throw Error('Arquivo não encontrado neste empreendimento.');
  if(file.cadImport?.supersededBy)
    throw Error('Esta revisão faz parte do histórico. Para excluir o conjunto, selecione o desenho atual.');
  const ids=new Set(), priorFiles=[];
  let current=file;
  while(current){
    if(ids.has(current.id) || (current.cadImport?.fileId && current.cadImport.fileId!==current.id))throw Error(damaged);
    ids.add(current.id);
    const previous=current.cadImport?.replaces;
    if(!previous) break;
    const prior=byId.get(previous);
    if(!prior || prior.cadImport?.supersededBy!==current.id) throw Error(damaged);
    priorFiles.push(prior);
    current=prior;
  }
  if(byId.size!==data.files.length || data.files.some(f=>!ids.has(f.id) &&
    (ids.has(f.cadImport?.replaces)||ids.has(f.cadImport?.supersededBy))))throw Error(damaged);
  const cadSources=(data.cadSources||[]).filter(s=>ids.has(s.fileId));
  for(const source of cadSources){
    const meta=byId.get(source.fileId).cadImport;
    if(source.supersededBy!==meta?.supersededBy || source.replaces!==meta?.replaces)throw Error(damaged);
  }
  const group={file,priorFiles,cadSources};
  for(const key of layers)group[key]=(data[key]||[]).filter(item=>ids.has(item.source?.fileId));
  return group;
}

// Physical selections may exist before any service has been budgeted.
// Check their original drawing as well as the individual geometry IDs.
export function workAreaUsingSource(data,ids,hashes,objects) {
  return data.workAreas?.find(({selection})=>selection && (
    ids.has(selection.fileId) || hashes.has(selection.sha256) ||
    selection.items?.some(item=>objects.has(item.id))
  ));
}

function dependencies(data,group) {
  const files=originals(group);
  const ids=new Set(files.map(f=>f.id));
  const hashes=new Set(files.map(hashOf).filter(Boolean));
  const fromFile=source=>ids.has(source?.fileId) || (!source?.fileId && hashes.has(source?.sha256));
  const objects=new Set(layers.flatMap(key=>group[key].map(item=>item.id)));
  const links=data.sections.filter(s=>objects.has(s.roadId)||fromFile(s.source));
  const area=workAreaUsingSource(data,ids,hashes,objects);
  let reason='';
  if(area)
    reason='Este desenho define o trecho “'+area.name+'”. Mantenha o arquivo de origem.';
  else if(data.sections.some(s=>fromFile(s.takeoff)||s.takeoff?.items?.some(item=>objects.has(item.id))))
    reason='Há quantitativos adotados a partir deste desenho. Confira as metas vinculadas antes de excluir.';
  else if(fromFile(data.background) || (data.background?.path && files.some(f=>f.path===data.background.path)))
    reason='O arquivo é usado como fundo da planta.';
  else if(hasGeometry(group)&&!data.mapReference)
    reason='O desenho está sem referência espacial. Confira a base antes de excluir.';
  return {links,reason};
}

export function fileRemovalInfo(data,fileId) {
  try{
    const group=family(data,fileId);
    const {links,reason}=dependencies(data,group);
    return {roads:group.roads.length,lots:group.lots.length,details:group.cadDetails.length,linkedSections:links.length,reason};
  }catch(err){return {...empty,reason:err.message};}
}

export function assertNotTrashed(data,sha256) {
  if(sha256 && data.fileTrash?.some(entry=>originals(entry).some(f=>hashOf(f)===sha256)))
    throw Error('Este original já está na lixeira. Restaure o desenho em Projetos e arquivos.');
}

// Do not rescale neighbouring drawings, user-drawn sections or saved vertices.
// Recompute the overlay check from surviving geometry, not stale file extents.
function updateBounds(data){
  if(!hasGeometry(data)){
    delete data.mapReference;
    delete data.sourceExtent;
    return;
  }
  const ref=data.mapReference;
  if(!ref)throw Error('A planta está sem referência espacial. Confira a base do desenho.');
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  const visible=layers.some(k=>data[k]?.length)?layers:['sections'];
  for(const key of visible)for(const item of data[key]||[])for(const [u,v] of item.points){
    const x=ref.minX+(u-60)/(ref.scale*ref.ratio);
    const y=ref.minY+(740-v)/ref.scale;
    bounds[0]=Math.min(bounds[0],x);
    bounds[1]=Math.min(bounds[1],y);
    bounds[2]=Math.max(bounds[2],x);
    bounds[3]=Math.max(bounds[3],y);
  }
  if(bounds.every(Number.isFinite))data.sourceExtent=bounds;
  else delete data.sourceExtent;
}

const bindingFields=['roadId','source','origin','generationKey','generationInterval','chainageStartMeters','chainageEndMeters'];
const binding=section=>Object.fromEntries(bindingFields.filter(k=>Object.hasOwn(section,k)).map(k=>[k,section[k]]));

function detach(section){
  const next={...section};
  for(const key of bindingFields)delete next[key];
  next.origin='manual';
  return next;
}

// Keep the current section as the authority on work, resources, costs and
// measurements. Only restore the origin when its directed geometry is intact.
function reattach(sections,entry){
  const links=new Map(entry.linkedSections.map(s=>[s.id,s]));
  return sections.map(section=>{
    const prior=links.get(section.id);
    if(!prior || section.origin!=='manual' || section.roadId || section.source ||
       section.level!==prior.level || JSON.stringify(section.points)!==JSON.stringify(prior.points))return section;
    if(prior.roadId && !entry.roads.some(r=>r.id===prior.roadId))return section;
    const next={...section,...binding(prior)};
    if(!prior.origin)delete next.origin;
    return next;
  });
}

export function trashFile(data,fileId,{detachSections=false,deletedAt=new Date().toISOString()}={}) {
  const group=family(data,fileId);
  const {links,reason}=dependencies(data,group);
  if(reason)throw Error(reason);
  if(links.length && !detachSections)throw Error('Confirme a desvinculação dos trechos para conservar seus traçados e registros sem os eixos.');
  const ids=new Set(originals(group).map(f=>f.id));
  if(data.fileTrash?.some(entry=>originals(entry).some(f=>ids.has(f.id))))throw Error('Arquivo já presente na lixeira.');
  const linkedSections=links.map(s=>({id:s.id,level:s.level,points:s.points,...binding(s)}));
  const entry={...group,deletedAt,linkedSections};
  const next={...data,files:data.files.filter(f=>!ids.has(f.id)),fileTrash:[entry,...(data.fileTrash||[])]};
  if(links.length){
    const tied=new Set(links);
    next.sections=data.sections.map(s=>tied.has(s)?detach(s):s);
  }
  if(group.cadSources.length)next.cadSources=data.cadSources.filter(s=>!ids.has(s.fileId));
  if(hasGeometry(group)){
    entry.mapReference=data.mapReference;
    for(const key of layers)if(group[key].length)next[key]=data[key].filter(item=>!ids.has(item.source?.fileId));
    updateBounds(next);
  }
  return validateData(next);
}

function compatibleReference(data,ref){
  const current=data.mapReference;
  if(!ref || (!current && hasGeometry(data)))throw Error('A planta e o desenho não compartilham uma referência espacial.');
  if(!current)return ref;
  const different=['coordinateMode','minX','minY','scale','ratio','metersPerUnit'].some(k=>current[k]!==ref[k]);
  if(different || conflictingCRS(current.crs||current.fieldCrs,ref.crs||ref.fieldCrs))
    throw Error('A origem, a escala ou a projeção da planta mudou. Restaure a base compatível antes deste desenho.');
  return !current.crs&&ref.crs ? {...current,crs:ref.crs}:current;
}

// Compare rings independently of the initial vertex or winding. Coincident
// network objects in distinct layers remain independent, as in CAD import.
function identity(key,item) {
  const p=item.points;
  const point=v=>v.map(n=>n.toFixed(5)).join(',');
  let shape;
  if(p.length===1)shape=point(p[0]);
  else if(p.length>3 && Math.hypot(p[0][0]-p.at(-1)[0],p[0][1]-p.at(-1)[1])<1e-7){
    const ring=p.slice(0,-1).map(point);
    const encode=values=>{
      const first=values.reduce((m,v,i)=>v<values[m]?i:m,0);
      return values.slice(first).concat(values.slice(0,first)).join(';');
    };
    shape=[encode(ring),encode(ring.reverse())].sort()[0];
  }else shape=geometryKey(p);
  if(key!=='cadDetails')return shape;
  const type=item.source?.sourceType||'';
  return JSON.stringify([item.semantic||'',type,item.layer||'', ['structure','pipe'].includes(type)?item.name:'',shape]);
}

export function restoreFile(data,fileId) {
  const entry=data.fileTrash?.find(item=>item.file.id===fileId);
  if(!entry)throw Error('Arquivo não encontrado na lixeira.');
  const files=originals(entry);
  const group=family({...entry,files},fileId);
  const ids=new Set(files.map(f=>f.id));
  const hashes=new Set(files.map(hashOf).filter(Boolean));
  if(ids.size!==group.priorFiles.length+1 || layers.some(key=>group[key].length!==entry[key]?.length) ||
     group.cadSources.length!==entry.cadSources?.length)throw Error(damaged);
  if(data.files.some(f=>ids.has(f.id)||hashes.has(hashOf(f))) ||
    data.cadSources?.some(s=>ids.has(s.fileId)||hashes.has(s.sha256)))
    throw Error('Um dos originais já faz parte do empreendimento.');
  if(data.files.some(f=>sameName(f,entry.file) && (
    (f.cadImport && !f.cadImport.supersededBy && entry.file.cadImport) ||
    (f.nativeSource && entry.file.nativeSource && f.nativeSource.role===entry.file.nativeSource.role && f.nativeSource.revision===entry.file.nativeSource.revision))))
    throw Error('Já existe outro desenho ativo com o mesmo nome e finalidade. Confira as revisões.');
  const next={...data,files:[...files,...data.files],fileTrash:data.fileTrash.filter(item=>item!==entry)};
  if(entry.linkedSections?.length)next.sections=reattach(data.sections,entry);
  if(group.cadSources.length)next.cadSources=[...(data.cadSources||[]),...group.cadSources];
  if(hasGeometry(group)){
    next.mapReference=compatibleReference(data,entry.mapReference);
    const activeIds=new Set(layers.flatMap(key=>(data[key]||[]).map(item=>item.id)));
    for(const key of layers)if(group[key].length){
      const current=data[key]||[];
      const known=new Set(current.map(item=>identity(key,item)));
      for(const item of group[key]){
        if(activeIds.has(item.id)||known.has(identity(key,item)))
          throw Error('Parte da geometria deste desenho já existe na planta. A restauração duplicaria elementos.');
        activeIds.add(item.id);
      }
      next[key]=[...current,...group[key]];
    }
    updateBounds(next);
  }
  return validateData(next);
}
