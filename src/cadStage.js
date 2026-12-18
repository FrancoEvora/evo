import {applyCadImport,prepareCadImport} from './cadImport.js';
import {today,validateData} from './model.js';
import {assertNotTrashed,workAreaUsingSource} from './fileLifecycle.js';
import {newOriginal} from './cadFiles.js';
import {checkAreaSelections} from './takeoff.js';

const active=(data)=>data.cadSources?.filter(s=>!s.supersededBy)||[];
const sameName=(s,name)=>s.name.toLowerCase()===name.toLowerCase();
export function priorSources(data,sha256,discipline) {
  return active(data).filter(s=>s.sha256!==sha256 && s.fileId &&
    (!discipline||(s.discipline||'outros')===discipline));
}

function releaseSource(data,previous,nextId) {
  const fromPrevious=item=>item.source?.fileId===previous.fileId;
  const remaining=items=>(items||[]).filter(i=>!fromPrevious(i));
  return {
    ...data, roads:remaining(data.roads),lots:remaining(data.lots),cadDetails:remaining(data.cadDetails),
    cadSources:data.cadSources.map(s=>s===previous?{...s,supersededBy:nextId}:s),
    files:data.files.map(f=>f.id===previous.fileId?{...f,cadImport:{...f.cadImport,supersededBy:nextId}}:f)
  };
}

// Only a geometrically unchanged road (including its direction and stations) may
// inherit identifiers used by existing measurements. No section is ever rewritten.
function reconcile(previous,data,prepared) {
  const roadIds=new Set(data.sections.map(s=>s.roadId));
  const takeoffIds=new Set(data.sections.flatMap(s=>s.takeoff?.items?.map(i=>i.id)||[]));
  let retained=0,removed=0,added=0;
  const affected=[];
  for(const [key,batch] of [['roads',prepared.roads],['lots',prepared.lots],['cadDetails',prepared.details]]) {
    const signature=f=>JSON.stringify([f.points,f.chainageMeters,f.stationStart,f.stationEquations,f.semantic,f.source.layer,f.properties],(_,v)=>
      v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
    const old=(data[key]||[]).filter(item=>item.source?.fileId===previous.fileId);
    const byKey=new Map(old.map(f=>[signature(f),f]));
    for(const item of batch) {
      const k=signature(item),prior=byKey.get(k);
      if(!prior){added++;continue;}
      item.id=prior.id; retained++;byKey.delete(k);
    }
    if(takeoffIds.size){
      const activeIds=new Set(batch.map(item=>item.id));
      const missing=old.filter(item=>takeoffIds.has(item.id)&&!activeIds.has(item.id));
      if(missing.length)throw Error('Revisão bloqueada. Há objetos de um quantitativo adotado que foram alterados ou removidos. Confira os trechos vinculados antes de trocar o desenho.');
    }
    removed+=byKey.size;
    if(key==='roads')for(const item of byKey.values())if(roadIds.has(item.id))affected.push(item.name);
  }
  if(affected.length)throw Error('Revisão bloqueada. Há trechos ligados a eixos alterados ou ausentes ('+affected.slice(0,3).join(', ')+'). Confira os traçados antes de substituir a base.');
  return {retained,removed,added};
}

export function stageDrawing(data,parsed,{file,sha256,owner,project,replaceId,smartReport,layerRules,...options}) {
  assertNotTrashed(data,sha256);
  const existing=data.files.find(f=>f.cadImport?.sha256===sha256||f.nativeSource?.sha256===sha256);
  if(existing?.cadImport?.supersededBy) throw Error('Esta é uma versão arquivada. Selecione o original vigente.');
  if(existing?.cadImport?.discipline&&existing.cadImport.discipline!==parsed.discipline)
    throw Error('Ao acrescentar camadas, mantenha a disciplina do arquivo já importado.');
  if(existing?.cadImport?.unit && existing.cadImport.unit!==parsed.sourceUnit)throw Error('O desenho já foi importado em outra unidade. Mantenha a unidade original.');
  const previous=priorSources(data,sha256).find(s=>s.fileId===replaceId);
  if(replaceId&&!previous) throw Error('A revisão anterior não está disponível.');
  if(previous&&(previous.discipline||'outros')!==(parsed.discipline||'outros'))
    throw Error('A revisão deve pertencer à mesma disciplina do original. Anexe o outro projeto separadamente.');
  if(previous&&existing?.cadImport)throw Error('O arquivo já está na base. Selecione uma nova revisão.');
  if(previous && data.workAreas?.length){
    // Even an unchanged outline would lose the reviewed revision and hash.
    const objects=new Set(['roads','lots','cadDetails'].flatMap(key=>(data[key]||[])
      .filter(item=>item.source?.fileId===previous.fileId).map(item=>item.id)));
    const area=workAreaUsingSource(data,new Set([previous.fileId]),new Set([previous.sha256].filter(Boolean)),objects);
    if(area)throw Error('Revisão bloqueada. Este desenho define o trecho “'+area.name+'”. Mantenha o original e importe a revisão com outro nome.');
  }
  const collision=active(data).find(s=>s!==previous&&s.sha256!==sha256&&sameName(s,file.name));
  if(collision&&(collision.discipline||'outros')!==(parsed.discipline||'outros'))
    throw Error('Esse nome já identifica outra disciplina. Renomeie o novo arquivo antes de anexá-lo.');
  if(collision) throw Error('Já existe outra revisão desse arquivo. Selecione o original anterior para comparar.');
  const ext=parsed.format==='landxml'?'xml':parsed.format;
  const doc=existing||newOriginal(file,ext,owner,project);
  const source={fileId:doc.id,name:doc.name,sha256,format:parsed.format,discipline:parsed.discipline,unit:parsed.sourceUnit,
    crs:parsed.crs||null,date:today(),smartImport:smartReport,revision:previous?(previous.revision||1)+1:existing?.cadImport?.revision||1,
    replaces:previous?.fileId||existing?.cadImport?.replaces};
  const base=previous?releaseSource(data,previous,doc.id):data;
  const prepared=prepareCadImport(base,parsed,{...options,source});
  const comparison=previous?reconcile(previous,data,prepared):null;
  const prior=existing?.cadImport;
  const extent=prior?.sourceExtent;
  source.sourceExtent=extent?extent.map((v,i)=>(i<2?Math.min:Math.max)(v,prepared.sourceExtent[i])):prepared.sourceExtent;
  const counts={roads:prepared.roads.length,lots:prepared.lots.length,reference:prepared.details.length};
  const totalCounts={...counts};
  if(prior){
    for(const [role,key] of [['roads','roads'],['lots','lots'],['reference','cadDetails']])
      totalCounts[role]+=(data[key]||[]).filter(i=>i.source?.fileId===doc.id).length;
  }
  const cadImport={...source,status:'imported',counts:totalCounts,warnings:parsed.caution?[parsed.caution,...parsed.warnings]:parsed.warnings,skipped:prepared.skipped,comparison:comparison||prior?.comparison};
  const record={...doc,date:doc.date||today(),cadImport};
  const next=applyCadImport(base,prepared,source);
  if(prior){
    next.cadSources=next.cadSources.map(s=>s.fileId===doc.id?source:s);
    checkAreaSelections(next,doc.id);
  }
  next.files=existing?base.files.map(f=>f.id===doc.id?record:f):[record,...base.files];
  if(layerRules)next.cadLayerRules=layerRules;
  if(previous){
    // Recompute bounds after replacing old geometry. Keep the same transform and origin.
    const ref=next.mapReference,box=[Infinity,Infinity,-Infinity,-Infinity];
    for(const f of [...next.roads,...next.lots,...next.cadDetails])for(const [u,v] of f.points) {
      const x=ref.minX+(u-60)/ref.scale,y=ref.minY+(740-v)/ref.scale;
      box[0]=Math.min(box[0],x);box[1]=Math.min(box[1],y);box[2]=Math.max(box[2],x);box[3]=Math.max(box[3],y);
    }
    next.sourceExtent=box;
  }
  validateData(next);
  return {next,counts,prepared,comparison,record,upload:existing?null:{doc:record,file}};
}
