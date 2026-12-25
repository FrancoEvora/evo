import {networkKind,inForce} from './networks.js';
import {landHydraulics} from './landHydraulics.js';
import {drainKey,drainRecords,isPipe,pipeGuideId} from './drainage.js';

const utilities=new Set(['agua','esgoto','drenagem']);
const distance=(p,q)=>Math.hypot(p[0]-q[0],p[1]-q[1]);
const blank={flow:0,fall:0,grade:null,first:'A',last:'B'};
const percent=new Intl.NumberFormat('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:3});
export const gradeText=n=>n>0&&n<.000005?'<0,001%':percent.format(n*100)+'%';
export function flowSummary(info){
 if(!info)return '';
 const arrow=sign=>sign===1?info.first+' → '+info.last:sign===-1?info.last+' → '+info.first:'a confirmar';
 const grade=info.grade===0?'Em nível':(info.fall?'Queda '+arrow(info.fall):'Declividade')+
   (info.grade!=null?' '+gradeText(info.grade):info.fall?'':' a confirmar');
 return ['Fluxo '+(info.bidirectional?'bidirecional':arrow(info.flow)),grade,
  info.conflict?'Conferir projeto':info.manual?'Manual':info.simulated?'Simulação':''].filter(Boolean).join(' · ');
}

// Manual directions describe a specific path and vertex order. They cannot
// survive a re-import, a new revision, or a reversal of the drawing.
function editable(data,item){
 const {source:s,points}=item;
 const editKey=JSON.stringify([item.id,networkKind(item),s?.fileId,s?.objectId,s?.revision,s?.sha256,points]);
 const saved=data.networkFlows?.[editKey];
 const result={...blank,editKey,source:'Sem indicação no projeto'};
 if(!saved)return result;
 const {flow,fall,grade}=saved;
 if(![flow,fall].every(n=>[-1,0,1].includes(n))||
    grade!==null&&(!Number.isFinite(grade)||grade<0||grade===0&&fall))return result;
 return {...result,flow,fall,grade,manual:true,source:'Informado na planta'};
}

export function reverseHydraulic(info){
 return {...info,first:info.last,last:info.first,flow:-info.flow||0,fall:-info.fall||0};
}

// Node positions identify the drawn ends. The CAD vertex order has no
// hydraulic meaning. Both nodes must agree on the same orientation.
function orientation(r,points){
 const a=points[0],b=points.at(-1);
 const sides=[r.d.fromObjectId,r.d.toObjectId].map(id=>{
  const node=id&&r.links.find(v=>v.entry.item.source?.objectId===id);
  if(!node)return 0;
  const delta=distance(node.points[0],b)-distance(node.points[0],a);
  return Math.abs(delta)>1e-6?Math.sign(delta):0;
 });
 return sides[0]===-sides[1]?sides[0]:0;
}

const simulation={source:'Simulação · rede fictícia',simulated:true};
const review={...blank,conflict:true,source:'Conferir planta e perfil'};
function drainInfo(record,entries,trial,duplicates){
 const {d,indices,file}=record;
 const {from:first,to:last}=d;
 if(record.links.some(node=>{
    const id=node.entry.item.source?.objectId;
    const label=id===d.fromObjectId?first:last;
    return duplicates.has(JSON.stringify([file,id]))||node.d.label&&drainKey(node.d.label)!==drainKey(label);
 }))return review;
 if(d.conflict||d.ambiguous||!first||!last||drainKey(first)===drainKey(last)||!orientation(record,record.points)||
    d.kind==='TUBO'&&d.pairId&&(indices.length!==2||indices.some(i=>entries[i].item.points.length!==2)))return review;
 const ends={first,last};
 if(trial&&file==='trial-drainage'&&record.entry.item.id.startsWith('trial-'))
   return {...ends,...simulation,flow:1,fall:1,grade:d.kind==='RAMAL' ? .02 : .008};
 // A typical BL detail and a geometric connection aren't individual profiles.
 if(d.kind==='RAMAL'||!d.profileFrom&&!d.profileTo)return null;
 const same=indices.every(i=>{
   const edge=entries[i].item.drainage;
   return ['profileFrom','profileTo','profileSlope'].every(k=>edge[k]==null||edge[k]===d[k]);
 });
 if(!same||drainKey(d.profileFrom)!==drainKey(first)||drainKey(d.profileTo)!==drainKey(last))return {...review,...ends};
 const grade=d.profileSlope??d.slope;
 if(!Number.isFinite(grade)||grade<=0)return {...review,...ends};
 const conflict=d.profileSlope!=null&&d.slope!=null&&Math.abs(d.profileSlope-d.slope)>1e-8||
    /também há uma anotação.*m\/m/i.test(d.review||'');
 // Gravity collector direction is supported by the named profile, even if
 // two different positive percentages must still be checked on the sheet.
 return {...ends,flow:1,fall:1,grade:conflict?null:grade,source:'Perfil longitudinal',...(conflict&&{conflict:true})};
}

export function hydraulicIndex(data){
 const index=new Map(),native=landHydraulics(data),current=inForce(data);
 const trial=data.visionTrial?.version===1,entries=[];
 const nodes=new Set(),duplicates=new Set();
 for(const item of data.cadDetails||[]){
   if(!item.id||!current(item)||item.drainage?.duplicateOf)continue;
   if(item.drainage){
     if(!isPipe(item.drainage)){
       const key=JSON.stringify([item.source?.fileId,item.source?.objectId]);
       if(nodes.has(key))duplicates.add(key);
       nodes.add(key);
     }
     entries.push({item});continue;
   }
   const kind=networkKind(item);
   if(!utilities.has(kind)||item.closed||!(item.points?.length>=2)||distance(item.points[0],item.points.at(-1))<1e-7)continue;
   const fromCad=native.get(item.id);
   if(trial&&item.source?.fileId==='trial-utility-'+kind&&item.id.startsWith('trial-utility-')){
     index.set(item.id,{...blank,...simulation,flow:kind==='agua'?-1:1,fall:1,grade:kind==='agua' ? .005 : .01});
   }else if(fromCad){
     index.set(item.id,{...blank,...fromCad});
   }else index.set(item.id,editable(data,item));
 }
 for(const r of drainRecords(entries)){
   if(!isPipe(r.d)||r.points.length<2||r.entry.item.closed)continue;
   const info=drainInfo(r,entries,trial,duplicates);
   if(!info&&r.indices.length===1&&(r.d.kind==='RAMAL'||!r.d.pairId)){
     const item=r.entry.item;
     index.set(item.id,editable(data,item));
     continue;
   }
   const ordered=info||review;
   index.set(pipeGuideId(r),ordered);
   for(const i of r.indices){
     const item=entries[i].item,sign=orientation(r,item.points);
     index.set(item.id,sign===1?ordered:sign===-1?reverseHydraulic(ordered):review);
   }
 }
 return index;
}
