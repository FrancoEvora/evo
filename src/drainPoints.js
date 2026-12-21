import {planToMeters,metersToPlan,resolveCRS,unprojectGPS,conflictingCRS} from './geoReference.js';
import {drainRecords,drainTitle,isPipe} from './drainage.js';

const pair=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const matches=(a,b)=>pair(a)&&pair(b)&&distance(a,b)<1e-5;

function currentSource(data,source){
 if(!source?.fileId||source.supersededBy||source.classification?.role==='ignore')return false;
 const drawing=data.cadSources?.find(s=>s.fileId===source.fileId);
 const doc=data.files?.find(f=>f.id===source.fileId)?.cadImport;
 return [drawing,doc,source].every(s=>!s||(!s.supersededBy&&
  (!s.sha256||!source.sha256||s.sha256===source.sha256)&&
  (s.revision==null||source.revision==null||s.revision===source.revision)&&
  !conflictingCRS(s.crs,data.mapReference?.crs||data.mapReference?.fieldCrs)));
}

// A line's axis ends can be metres away from the device centres. Use the
// devices only to identify which end is which, never as replacement coordinates.
function orderedEnds(data,record){
 let a=record.points[0],b=record.points.at(-1);
 const {fromObjectId,toObjectId,from,to}=record.d;
 const node=handle=>{
   if(!handle)return;
   const link=record.links.find(l=>l.entry.item.source.objectId===handle);
   if(link)return link.points[0];
   // A hidden device layer must not swap the line's two targets.
   return data.cadDetails?.find(item=>item.source?.objectId===handle&&
    item.source.fileId===record.file&&item.points?.length===1&&
    item.drainage&&!item.drainage.duplicateOf&&currentSource(data,item.source))?.points[0];
 };
 const s=node(fromObjectId),t=node(toObjectId);
 const delta=(s?distance(s,a)-distance(s,b):0)+(t?distance(t,b)-distance(t,a):0);
 if(delta>0)[a,b]=[b,a];
 const identified=Math.abs(delta)>1e-6;
 return [['start',identified&&from?'Lado '+from:'Ponta A',a],['end',identified&&to?'Lado '+to:'Ponta B',b]];
}

export function drainPoints(data,record){
 if(!record||!data?.mapReference)return [];
 const {entry,d,points,key}=record,{source}=entry.item,ref=data.mapReference;
 if(!currentSource(data,source)||!points.length)return [];
 const crs=resolveCRS(ref),pipe=isPipe(d);
 if(d.kind==='TUBO'&&d.pairId&&record.indices.length!==2)return [];
 const label=d.kind==='RAMAL'?'Ramal '+(d.from||source.objectId):drainTitle(d);
 try{
  const rows=pipe?orderedEnds(data,record):[
   d.kind==='CP'?['point','Centro do contorno',points[0]]:['insert','Inserção do bloco',points[0]]
  ];
  // The centre is only supplied for blocks whose envelope was checked. Never
  // apply a generic offset to grates of a different file, scale or rotation.
  const graphic=d.graphicCenter;
  if(d.kind==='GRELHA'&&pair(graphic?.center)&&pair(graphic.insertion)&&
    distance(planToMeters(ref,points[0]),graphic.insertion)<.001&&
    graphic.handle===source.objectId&&graphic.sha256===source.sha256&&!!source.sha256){
    rows.push(['center','Centro gráfico',metersToPlan(ref,graphic.center)]);
  }
  return rows.map(([slot,title,plan])=>{
   const xy=planToMeters(ref,plan);
   let gps=null;
   if(crs)try{gps=unprojectGPS(ref,xy)}catch{/* Keep the drawing's XY available. */}
   return {
    key:JSON.stringify([key,slot]),recordKey:key,slot,title,label,kind:d.kind,
    fileId:source.fileId,sourceName:source.name,objectId:d.objectIds?.join('+')||source.objectId,
    sourceRevision:source.revision,sha256:source.sha256,plan:[...plan],xy,
    crs:crs?.label??null,crsCode:crs?.code??null,
    latitude:gps?.latitude??null,longitude:gps?.longitude??null
   };
  });
 }catch{return [];}
}

// Re-resolve the source item, its linked endpoints and projection after a
// project refresh. A selection from a retired drawing must never steer the user.
export function validDrainPoint(data,point){
 if(!point?.key||!point.fileId||!Array.isArray(data?.cadDetails))return false;
 const records=drainRecords(data.cadDetails.filter(i=>i.source?.fileId===point.fileId&&i.drainage).map(item=>({item})));
 const r=records.find(r=>r.key===point.recordKey);
 const actual=drainPoints(data,r).find(p=>p.key===point.key);
 return !!actual&&['label','title','sourceRevision','sha256','objectId','fileId','slot','kind','crsCode','crs'].every(k=>actual[k]===point[k])&&
  matches(actual.xy,point.xy)&&matches(actual.plan,point.plan)&&
  ['latitude','longitude'].every(k=>actual[k]===point[k]||(Number.isFinite(actual[k])&&Number.isFinite(point[k])&&Math.abs(actual[k]-point[k])<1e-9));
}
