import {hydraulicIndex,reverseHydraulic} from './hydraulics.js';
import {networkKind,networkKinds,networkStyles,inForce} from './networks.js';
import {drawingAreas,drawingGeometry} from './drawingSources.js';
import {planToMeters} from './geoReference.js';
import {metricPlan} from './geoRecords.js';
import {planCatalog} from './planCad.js';
import {normalizeLayer} from './cadIntelligence.js';
import {areaRows} from './areaSchema.js';
import {takeoffInventory,takeoffChanged} from './takeoff.js';
import {drainRecords,pipeGuideId,drainSize} from './drainage.js';
import {drainPoints} from './drainPoints.js';
import {recordManilha} from './manilhas.js';
import {today} from './model.js';

// High contrast against live video. Keep the same classification keys as the plan.
export const visionKindLabels={
  roads:'Eixos viários',viario:'Eixos a conferir',pavimentacao:'Pavimentação',
  lots:'Lotes',quadra:'Quadras',urbanismo:'Urbanismo',institucional:'Áreas institucionais',
  verde:'Áreas verdes',sinalizacao:'Sinalização',terraplanagem:'Terraplenagem',
  ...Object.fromEntries(Object.entries(networkStyles).map(([k,v])=>[k,v.label])),
  outros:'Outras referências',trecho:'Trechos'
};
const colors={
  roads:'#42eaff',viario:'#8be7ff',pavimentacao:'#ffdc53',lots:'#fff6c7',quadra:'#ffad66',
  urbanismo:'#96ffdd',institucional:'#ffb89b',verde:'#82ff9c',sinalizacao:'#ffab37',
  terraplanagem:'#ef9f74',...Object.fromEntries(Object.entries(networkStyles).map(([k,v])=>[k,v.bright])),
  outros:'#dce9f6',trecho:'#56f4c8'
};
export const visionStatusColors={
  'Concluído':'#47ee97','Pendente':'#ffda4a','Sem serviço':'#ffda4a',
  'Bloqueado':'#ff5959','Em atraso':'#ff5959'
};
const eps=1e-7;

// Only metric, individually specified circular pipes have a physical width.
// A paired DWG edge on its own or a typical BL detail is not a pipe axis.
function tubeDimensions({drainage:d,source,properties:p}){
  let diameterMeters;
  if(d){
    if(!d.conflict&&!d.pairId&&!d.duplicateOf&&['RAMAL','TUBO'].includes(d.kind)&&Number.isFinite(d.diameterMm))
      diameterMeters=d.diameterMm/1000;
  }else if(source?.sourceType==='pipe'&&(!p?.shape||p.shape==='CircPipe'))diameterMeters=p?.diameterMeters;
  return Number.isFinite(diameterMeters)&&diameterMeters>0?{diameterMeters}:{};
}

function cadPaths(data,mode,represented) {
  const isCurrent=inForce(data),seen=new Set();
  const visible=items=>(items||[]).filter(item=>item.points?.length&&!represented.has(item.points)&&isCurrent(item));
  const networksOnly=mode==='underground';
  const {entries}=planCatalog(networksOnly?[]:visible(data.roads),networksOnly?[]:visible(data.lots),visible(data.cadDetails));
  const paths=[];
  for(const {item,kind:category,layer} of entries){
    const {source,properties}=item;
    const kind=networkKind(item)||(networkKinds.has(category)?'outros':category);
    if(networksOnly){
      if(!networkKinds.has(kind))continue;
      const name=normalizeLayer([layer,item.name,properties?.block].filter(Boolean).join(' '));
      if(/\b(AERE[AO]S?|POSTES?|LUMINARIAS?|ILUMINACAO)\b/.test(name)&&
        !/\b(SUBTERRANE[AO]S?|ELETRODUTOS?|DUTOS?|ENTERRAD[AO]S?)\b/.test(name))continue;
    }
    const origin=source?.fileId||source?.sha256;
    const key=origin&&source?.objectId?JSON.stringify([origin,source.objectId]):item.id;
    if(seen.has(key))continue;
    seen.add(key);
    const label=data.cadAliases?.[item.id]?.name||item.label||item.name||properties?.network||layer;
    paths.push({...tubeDimensions(item),id:'cad:'+item.id,fileId:source?.fileId,label:String(label),kind,kindLabel:visionKindLabels[kind],
      color:colors[kind],layer,closed:!!item.closed||kind==='lots',dash:kind==='viario'||!!source?.classification?.review,
      points:item.points.map(p=>planToMeters(data.mapReference,p))});
  }
  return paths;
}

function groupByService(items) {
  const rows=new Map();
  for(const item of items){
    if(!rows.has(item.sectionId))rows.set(item.sectionId,[]);
    rows.get(item.sectionId).push(item);
  }
  return rows;
}

// Compare each target to its own approved units. A pending or rejected
// measurement cannot turn a service green or complete another service.
function serviceState(data,asOf){
  const approved=groupByService((data.entries||[]).filter(e=>e.sectionId&&e.state==='approved'&&(!e.date||e.date<=asOf)));
  const plans=groupByService(data.schedule||[]);
  const shifted=new Map();
  for(const row of data.schedule||[])if(row.originId)
    shifted.set(row.originId,(shifted.get(row.originId)||0)+row.quantity);
  return (service,date)=>{
    if(service.blocked)return 'Bloqueado';
    const entries=approved.get(service.id)||[];
    const done=entries.reduce((n,e)=>n+e.quantity,0);
    if(!service.needsQuantityReview&&service.target>0&&done+eps>=service.target)return 'Concluído';
    const commitments=plans.get(service.id)||[];
    const deadline=service.deadline||(!commitments.length&&date);
    let late=deadline&&deadline<asOf;
    for(const row of commitments){
      if(!row.blocked&&row.end>=asOf)continue;
      const measured=entries.reduce((sum,e)=>sum+(row.start<=e.date&&e.date<=row.end?e.quantity:0),0);
      if(measured+eps+(shifted.get(row.id)||0)>=row.quantity)continue;
      if(row.blocked)return 'Bloqueado';
      if(row.end<asOf)late=true;
    }
    return late?'Em atraso':'Pendente';
  };
}

// Index once for the entire project. Pass just the selected inventory
// rows to the same revision/geometry checks used by the map. In particular,
// two paired pipe edges may identify just one adopted centreline.
function areaShapes(data,areas){
  const isCurrent=inForce(data);
  const objects=new Map();
  if(areas.some(area=>area.selection||area.services.some(s=>s.takeoff))){
    for(const row of takeoffInventory(data).rows){
      if(!isCurrent(row.item)||(row.pair&&!isCurrent(row.pair)))continue;
      objects.set(row.id,row);
      if(row.pair)objects.set(row.pair.id,row);
    }
  }
  return area=>{
    const selection=area.selection;
    if(!selection){
      const anchor=area.services.find(s=>s.id===area.anchorSectionId)||area.services[0];
      return anchor?.points?.length&&isCurrent(anchor)?[{points:anchor.points}]:[];
    }
    if(!Array.isArray(selection.items)||!selection.items.length)return [];
    const rows=[...new Set(selection.items.map(item=>objects.get(item?.id)))];
    const source=area.legacy?area.services[0]:{takeoff:selection,unit:selection.unit,target:selection.target};
    if(rows.includes(undefined)||takeoffChanged(source,rows))return [];
    return rows.map(row=>({cadItem:row.item,points:row.points,closed:row.unit==='m²',estimated:!!row.pair}));
  };
}

function areaPaths(data,mode,represented,{discipline='Todas',asOf=today(),fileId},hydraulic){
  function attributes(shape){
    const cad=shape.cadItem;
    const info=cad&&hydraulic.get(cad.id);
    if(!info||shape.closed)return {};
    if(shape.points===cad.points)return {hydraulic:info};
    // A quantity axis may be calculated from either of the two CAD sides.
    const distance=([x,y],[u,v])=>Math.hypot(u-x,v-y);
    const a=cad.points[0],b=cad.points.at(-1),s=shape.points[0],t=shape.points.at(-1);
    if(distance(s,a)<distance(s,b)&&distance(t,b)<distance(t,a))return {hydraulic:info};
    if(distance(s,b)<distance(s,a)&&distance(t,a)<distance(t,b))return {hydraulic:reverseHydraulic(info)};
    return {};
  }
  const state=serviceState(data,asOf);
  const paths=[];
  const areas=drawingAreas(areaRows(data),fileId);
  const shapesFor=areaShapes(data,areas);
  for(const area of areas){
    const services=area.services.filter(s=>discipline==='Todas'||s.discipline===discipline);
    if(!services.length&&discipline!=='Todas')continue;
    if(mode==='guide'){
      // Keep each quantity selection independent, even within a single service.
      for(const service of services.length?services:[null]){
        const selection=service?.takeoff||area.selection;
        const shapes=shapesFor({...area,selection});
        for(const [i,shape] of shapes.entries()){
          represented.add(shape.points);
          paths.push({id:'guide:'+area.id+':'+(service?.id||'')+':'+i,
            fileId:selection?.fileId||service?.source?.fileId,areaId:area.id,serviceId:service?.id,
            label:[area.code,area.name,service?.service||(area.name?.includes(service?.discipline)?'':service?.discipline),shape.estimated?'Eixo estimado':'',
              shapes.length>1?'Parte '+(i+1):''].filter(Boolean).join(' · '),
            kind:'trecho',kindLabel:visionKindLabels.trecho,layer:selection?.layer||'Trechos',
            discipline:service?.discipline,status:service?state(service,area.date):'Sem serviço',
            color:colors.trecho,closed:!!shape.closed,dash:!!shape.estimated,
            ...attributes(shape),points:shape.points.map(p=>planToMeters(data.mapReference,p))});
        }
      }
      continue;
    }
    const states=new Set(services.map(s=>state(s,area.date)));
    const status=['Bloqueado','Em atraso','Pendente','Concluído'].find(s=>states.has(s))||'Sem serviço';
    const service=services.length===1?services[0]:null;
    const selections=fileId?[...new Map((services.length?services:[{}]).map(s=>{
      const t=s.takeoff||area.selection;
      return [JSON.stringify(t?.items?.map(item=>item.id)),t];
    })).values()]:[area.selection];
    let i=0;
    for(const selection of selections)for(const shape of shapesFor({...area,selection})){
      represented.add(shape.points);
      paths.push({
        id:'area:'+area.id+':'+i++,fileId:selection?.fileId,areaId:area.id,serviceId:service?.id,
        label:area.code+' · '+area.name+(shape.estimated?' · Eixo estimado':''),kind:'trecho',kindLabel:visionKindLabels.trecho,
        layer:selection?.layer||'Trechos',discipline:[...new Set(services.map(s=>s.discipline).filter(Boolean))].join(' · '),
        status,color:mode==='planning'?visionStatusColors[status]:colors.trecho,
        closed:!!shape.closed,dash:!services.length||!!shape.estimated,
        ...attributes(shape),points:shape.points.map(p=>planToMeters(data.mapReference,p))
      });
    }
  }
  return paths;
}

// Two verified outlines of a single annotated pipe must not look like
// two parallel pipes in the camera. Only consolidate complete valid pairs.
function pairedDrains(data,represented){
  const pipes=[];
  const current=inForce(data);
  const entries=(data.cadDetails||[]).filter(item=>item.drainage&&current(item)).map(item=>({item}));
  for(const record of drainRecords(entries)){
    const {d,file,entry,indices}=record;
    if(d.kind!=='TUBO'||!d.pairId||indices.length!==2||d.conflict||
       !indices.every(i=>entries[i].item.points.length===2))continue;
    const endpoints=drainPoints(data,record);
    if(endpoints.length!==2)continue;
    for(const i of indices)represented.add(entries[i].item.points);
    const label=[d.label,drainSize(d),[d.from,d.to].filter(Boolean).join(' — ')].filter(Boolean).join(' · ');
    pipes.push({id:pipeGuideId(record),fileId:file,kind:'drenagem',kindLabel:'Tubulação',
      color:colors.drenagem,dash:true,label,layer:entry.item.source.layer,pipe:true,
      ...(Number.isFinite(d.diameterMm)&&d.diameterMm>0?{diameterMeters:d.diameterMm/1000}:{}),
      quantities:recordManilha(record,data),points:endpoints.map(e=>e.xy)});
  }
  return pipes;
}

// Build once per revision/filter, not inside a camera animation frame.
// Always return horizontal coordinates in the project's own metric frame.
export function visionLayers(data,mode='project',options={}){
  if(!metricPlan(data))return [];
  data=drawingGeometry(data,options.fileId);
  const hydraulic=hydraulicIndex(data);
  const paths=buildPaths(data,mode,options,hydraulic);
  for(const item of paths){
    const info=hydraulic.get(item.id.startsWith('cad:')?item.id.slice(4):item.id);
    if(info)item.hydraulic=info;
  }
  return paths;
}

function buildPaths(data,mode,options,hydraulic){
  const represented=new Set();
  const axes=options.pipeAxes&&['project','inspection','underground'].includes(mode)?pairedDrains(data,represented):[];
  if(mode==='project'||mode==='underground')return [...axes,...cadPaths(data,mode,represented)];
  if(mode==='guide'){
    const areas=areaPaths(data,mode,represented,options,hydraulic);
    const pipes=pairedDrains(data,represented);
    const axes=cadPaths(data,mode,represented).filter(p=>networkKinds.has(p.kind)||['roads','viario','pavimentacao'].includes(p.kind));
    return [...areas,...pipes,...axes];
  }
  if(mode!=='planning'&&mode!=='inspection')return [];
  const areas=areaPaths(data,mode,represented,options,hydraulic);
  return mode==='planning'?areas:[...axes,...cadPaths(data,mode,represented),...areas];
}
