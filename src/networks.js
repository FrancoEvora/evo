import {normalizeLayer} from './cadIntelligence.js';

// One legend for the light plan and the high-contrast camera overlay.
export const networkStyles={
  drenagem:{label:'Drenagem',color:'#1765c1',bright:'#48baff',width:2.2},
  agua:{label:'Água',color:'#00856c',bright:'#32efaf',width:2.4},
  esgoto:{label:'Esgoto',color:'#bd337b',bright:'#ff73b8',width:2.4},
  energia:{label:'Energia',color:'#bd6600',bright:'#ffb027',width:2.4},
  telecom:{label:'Telecom',color:'#743cc6',bright:'#bc8bff',width:2.4},
  rede:{label:'Outras redes',color:'#526476',bright:'#dae6f5',width:2}
};
export const networkKinds=new Set(Object.keys(networkStyles));
const nativeTypes=new Map([['storm','drenagem'],['sanitary','esgoto'],['water','agua']]);
const services=new Map(Object.keys(networkStyles).map(k=>[normalizeLayer(networkStyles[k].label),k]));
export const serviceKind=discipline=>services.get(normalizeLayer(discipline));

// A file can also contain property lines and background references. Its
// discipline alone is not evidence that those objects are buried utilities.
export function networkKind(item){
  const {source,semantic,properties}=item;
  if(item.drainage?.kind)return 'drenagem';
  if(networkKinds.has(semantic)&&semantic!=='rede')return semantic;
  const native=['pipe','structure'].includes(source?.sourceType);
  if(native&&nativeTypes.has(properties?.networkType))return nativeTypes.get(properties.networkType);
  if(semantic==='rede'||native){
    const layer=normalizeLayer([item.layer||source?.layer,properties?.network].join(' '));
    return /\b(TELECOM|TELECOMUNICACOES|TELEFONIA|FIBRA[S]? (?:OPTICA|OTICA)S?|FTTH)\b/.test(layer)?'telecom':'rede';
  }
}
export function inForce(data){
  const sources=new Map((data.cadSources||[]).filter(s=>s.fileId).map(s=>[s.fileId,s]));
  const retired=new Set((data.files||[]).filter(f=>f.cadImport?.supersededBy).map(f=>f.id));
  return ({source})=>{
    if(!source)return true;
    const origin=sources.get(source.fileId);
    return !(source.supersededBy||origin?.supersededBy||retired.has(source.fileId)||
      source.classification?.role==='ignore'||
      (source.revision!=null&&origin?.revision!=null&&origin.revision!==source.revision)||
      (source.sha256&&origin?.sha256&&origin.sha256!==source.sha256));
  };
}

export function projectNetworks(data){
  const current=inForce(data),present=new Set();
  for(const item of data.cadDetails||[]){
    if(item.drainage?.duplicateOf||!item.points?.length||!current(item))continue;
    const kind=networkKind(item);
    if(kind)present.add(kind);
  }
  for(const s of data.sections||[]){
    if((s.points?.length||s.takeoff?.items?.length)&&current(s))present.add(serviceKind(s.discipline));
  }
  return [...networkKinds].filter(k=>present.has(k));
}
export function updateNetworks(previous,keys,checked){
  const next=new Set(previous);
  for(const key of keys)if(networkKinds.has(key)){
    if(checked)next.delete(key);
    else next.add(key);
  }
  return next;
}
// A pinned navigation marker is independent of the CAD lines beneath it.
export function pathShown(item,show){
  if(item.pointTarget)return true;
  if(item.kind!=='trecho')return show(item.kind);
  return (item.discipline||'').split(' · ').some(name=>show(serviceKind(name)));
}
export function readNetworks(storage,key){
  try{
    const value=JSON.parse(storage.getItem(key));
    if(Array.isArray(value))return updateNetworks([],value,false);
  }catch{}
  return new Set();
}
