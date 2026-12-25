import {hydraulicIndex} from './hydraulics.js';
import {HydraulicLayer} from './HydraulicLayer.jsx';
import {FlowDetails} from './FlowDetails.jsx';
import React,{useRef,useState,useEffect,useMemo,useLayoutEffect,useCallback} from 'react';
import {Droplets,Search,Plus,Minus,Maximize2,Layers,PenLine,Check,X,Compass,Focus} from 'lucide-react';
import {sectionMetrics} from './model';
import {projectRoads} from './roads';
import {planCatalog,visibleBounds,cadInspection,nearbyCad} from './planCad.js';
import SectionLayer,{colors,sectionPath} from './SectionLayer.jsx';
import {mapView,mapLabels,sectionShapes,frameShapes,anchorOf,nearestSections,placeCodes,zoomAt} from './sectionMap.js';
import './planCad.css';
import {drainPoints,validDrainPoint} from './drainPoints.js';
import {drainRecords,pipeGuideId} from './drainage.js';
import {DrainCard,DrainIndex,DrainLayer,DrainLegend} from './Drainage.jsx';
import {NetworkPicker,useNetworks} from './NetworkPicker.jsx';
import {inForce,networkKind,networkKinds,networkStyles,serviceKind} from './networks.js';
import {isTrialUtility} from './trialNetworks.js';
import {atDistance,routeLine} from './visionNavigation.js';

// Keep CAD indices relative to the complete filtered list, including when
// DrainLayer replaces pipe edges with their annotated centrelines.
const CadGeometry=React.memo(function CadGeometry({entries,technical,drainIndices,street}) {
 return entries.map(({item,style,kind},i)=>{
  if(drainIndices?.has(i))return null;
  const utility=networkKinds.has(kind),dim=!!drainIndices&&!utility;
  const roadway=street?.id===item.id;
  const point=item.points.length===1;
  const shape=point?'M'+item.points[0].join(',')+'h0':'M'+item.points.map(p=>p.join(',')).join('L')+(item.closed||kind==='lots'?'Z':'');
  const fill=!point&&(item.closed||kind==='lots')&&style.fill?technical?'#fbfcf9':style.fill:'none';
  const label=style.label+' · '+(item.label||item.name||item.layer||i+1);
  const width=point?(utility?7:5):utility&&street?(kind==='drenagem'?2:3.5):style.width||1;
  return <g key={item.id} className={dim?'cad-object dn-dim':'cad-object'} role={dim?undefined:"button"} tabIndex={dim?undefined:0} aria-label={dim?undefined:label} data-cad={dim?undefined:i} data-network={utility?kind:undefined}>
   {roadway&&<g pointerEvents="none">
    <path d={shape} stroke="#fff" strokeWidth={street.width+2} fill="none" strokeLinejoin="round"/>
    <path d={shape} stroke="#cbd4d5" strokeWidth={street.width} fill="none" strokeLinejoin="round"/>
   </g>}
   {(point||utility&&street)&&<path vectorEffect="non-scaling-stroke" d={shape} stroke="white" strokeWidth={width+(point?3:1.5)} strokeLinecap="round" strokeLinejoin="round" fill="none"/>}
   <path vectorEffect="non-scaling-stroke" d={shape} fill={fill} fillOpacity={.82} stroke={roadway?'white':style.color} strokeWidth={width} strokeDasharray={roadway?'8 8':style.dash} strokeLinejoin="round" strokeLinecap="round"/>
   <title>{label}</title>
  </g>;
 });
});

function CadLayers({groups,sources,hidden,setHidden,sectionCount,close}) {
 const networks=useNetworks();
 const disabled=new Set(hidden);
 for(const group of groups)if(!networks.show(group.kind))
   for(const layer of group.layers)disabled.add(layer.key);
 function toggle(keys,checked) {
  const changed=new Set(keys),next=new Set(hidden),shared=[];
  for(const key of changed)checked?next.delete(key):next.add(key);
  // A whole network belongs to both views. Restrict only partial file/layer
  // choices to this plan, restoring the full group if re-enabled in Redes.
  for(const {kind,layers} of groups){
   if(!networks.kinds.includes(kind)||!layers.some(l=>changed.has(l.key)))continue;
   if(checked&&!networks.show(kind)){
    for(const {key} of layers)if(!changed.has(key))next.add(key);
    shared.push(kind);
   }else if(!checked&&layers.every(l=>next.has(l.key))){
    for(const {key} of layers)next.delete(key);
    shared.push(kind);
   }
  }
  if(shared.length)networks.toggle(shared,checked);
  setHidden(next);
 }
 return <div className="cad-popover" role="region" aria-label="Visibilidade das camadas">
  <div className="cad-panel-heading">
   <strong>Camadas da planta</strong>
   <button type="button" className="text-button" onClick={()=>{setHidden(new Set());networks.toggle(networks.kinds,true);}}>Mostrar todas</button>
   <button type="button" className="icon-button" aria-label="Fechar camadas" onClick={close}><X size={16}/></button>
  </div>
  <div className="cad-list">
   {sources.size>1&&<details className="cad-group cad-sources"><summary>Por arquivo ({sources.size})</summary>
    {[...sources].map(([name,keys])=>{
     const enabled=[...keys].filter(key=>!disabled.has(key)).length;
     return <label key={name}><input type="checkbox" checked={enabled===keys.size} ref={el=>{if(el)el.indeterminate=enabled>0&&enabled<keys.size;}} onChange={e=>toggle(keys,e.target.checked)}/>{name}</label>;
    })}
   </details>}
   {!!sectionCount&&<div className="cad-group"><label><input type="checkbox" checked={!hidden.has('sections')} onChange={e=>toggle(['sections'],e.target.checked)}/>Trechos de obra<small>{sectionCount}</small></label></div>}
   {groups.map(g=>{
    const keys=g.layers.map(l=>l.key),visible=keys.filter(key=>!disabled.has(key)).length;
    return <div key={g.kind} className="cad-group">
     <label>
      <input type="checkbox" checked={visible===keys.length} ref={el=>{if(el)el.indeterminate=visible>0&&visible<keys.length;}} onChange={e=>toggle(keys,e.target.checked)}/>
      <i className="cad-swatch" style={{background:g.color}}/>{g.label}<small>{g.count}</small>
     </label>
     {g.layers.length>1&&<details><summary>{visible} de {keys.length} camadas CAD</summary>
      {g.layers.map(l=><label key={l.key} title={l.filename}><input type="checkbox" checked={!disabled.has(l.key)} onChange={e=>toggle([l.key],e.target.checked)}/>{l.label}<small>{l.count}</small></label>)}
     </details>}
    </div>;
   })}
  </div>
 </div>;
}

function CadInfo({entry,close,alias,info,saveFlow}) {
 const {item,style}=entry;
 return <div className={info?"cad-popover flow-popover":"cad-popover"} role="region" aria-label="Dados do elemento">
  <div className="cad-panel-heading"><strong>{style.label}</strong><button type="button" className="icon-button" aria-label="Fechar informações" onClick={close}><X size={16}/></button></div>
  <h3>{alias||item.label||item.name||item.layer}</h3>
  <FlowDetails {...{info,saveFlow}}/>
  <dl>{cadInspection(entry).map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
 </div>;
}

export default function Plan({data:source,fileId='',onAllProjects,selected,onSelect,discipline='Todas',technical=false,compact=false,onDraw,background,editPoints,onEditPoints,editVertex,onEditVertex,drawRequest=0,onDrawingEnd,labels:providedLabels,shapes:providedShapes,focusRequest,showCodes=true,field,drainFocus=false}){
 const data=useMemo(()=>compact?mapView(source,discipline,selected):source,[compact,source,discipline,selected]);
 const [zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[drawing,setDrawing]=useState(false),[points,setPoints]=useState([]),[lot,setLot]=useState(null);const svg=useRef(null),drag=useRef(null);
 const canDraw=!!onDraw;
 useEffect(()=>{
   if(!canDraw&&drawing){setDrawing(false);setPoints([]);onDrawingEnd?.();}
   else if(canDraw&&drawRequest){setDrawing(true);setPoints([]);}
 },[drawRequest,canDraw]);
 const editing=!!onEditPoints;
 const networks=useNetworks();
 const [layersOpen,setLayersOpen]=useState(false),[hidden,setHidden]=useState(()=>new Set()),[inspection,setInspection]=useState(null);
 // The exercise is a view of the saved drawing. Generated geometry never
 // enters section metrics, drain exports or save callbacks.
 const {cad,street,demoDetails}=useMemo(()=>{
   const current=inForce(data);
   if(data.demo)return {demoDetails:(data.cadDetails||[]).filter(current)};
   // NetworkProvider already derived the exercise from this project.
   const trial=!fileId&&!editing&&data.visionTrial&&networks.drawing?.roads===data.roads&&
     networks.drawing?.cadDetails?.some(isTrialUtility);
   const details=trial?networks.drawing.cadDetails:data.cadDetails;
   const cad=planCatalog(data.roads?.filter(current),data.lots?.filter(current),details?.filter(current));
   if(!trial)return {cad};
   const {roadId:id,width}=data.visionTrial,unit=data.mapReference.scale;
   const axis=routeLine(data.roads.find(road=>road.id===id));
   const middle=axis.length/2;
   const points=[-35,0,35].map(m=>atDistance(axis,middle+m*unit).point);
   return {cad,street:{id,width:width*unit,points}};
 },[fileId,editing,data.demo,data.roads,data.lots,data.cadDetails,data.visionTrial,data.mapReference,
    data.cadSources,data.files,networks.drawing]);
 const hasCad=!!cad?.entries.length;
 const visible=useMemo(()=>cad?.entries.filter(e=>!hidden.has(e.key)&&networks.show(e.kind))||[],[cad,hidden,networks]);
 const activeKinds=useMemo(()=>{
   const kinds=new Set(visible.map(e=>e.kind));
   return networks.kinds.filter(kind=>kinds.has(kind));
 },[visible,networks.kinds]);
 function restoreLayers(kinds,checked){
   if(!checked||!hidden.size||!cad)return;
   const next=new Set(hidden);
   for(const group of cad.groups)if(kinds.includes(group.kind))for(const layer of group.layers)next.delete(layer.key);
   setHidden(next);
 }
 const networkRequested=drainFocus||discipline==='Drenagem';
 const [showDrain,toggleDrain]=useState(networkRequested);
 const [highlight,mark]=useState('');
 const [drainIndex,openDrainIndex]=useState(false);
 useEffect(()=>{toggleDrain(networkRequested);mark('');openDrainIndex(false);setInspection(null);},[networkRequested]);
 const records=useMemo(()=>compact?[]:drainRecords(visible),[visible,compact]);
 const hydraulic=useMemo(()=>compact?new Map():hydraulicIndex(street?networks.drawing:data),[compact,street,networks.drawing,data]);
 const available=!!records.length&&!compact&&!editing&&!drawing&&!field?.onPick;
 const draining=showDrain&&available;
 // Saving the useful length rebuilds the filtered CAD entries. Keep the
 // selected item open only while its drawing and revision still match.
 const focusedEntry=inspection&&visible.find(e=>{
   if(e===inspection)return true;
   const a=e.item.source,b=inspection.item.source;
   return a?.fileId&&a.fileId===b?.fileId&&e.item.id===inspection.item.id&&
     a.revision===b.revision&&a.sha256===b.sha256&&a.objectId===b.objectId;
 });
 const current=available&&focusedEntry?records.find(r=>r.indices.some(i=>visible[i]===focusedEntry)):null;
 const [chosenKey,setPointKey]=useState('');
 const pointsOfRecord=useMemo(()=>drainPoints(data,current),[data,current]);
 const point=pointsOfRecord.find(p=>p.key===chosenKey)||pointsOfRecord.find(p=>p.key===field?.pointTarget?.key)||pointsOfRecord[0];
 function selectPoint(next){
   if(point?.key===next.key)return;
   setPointKey(next.key);
   if(field?.pointTarget?.recordKey===current?.key){
     if(field.pointRunning)field.onNavigatePoint(next);
     else field.onStopPoint();
   }
 }
 const drainIndices=useMemo(()=>draining?new Set(records.flatMap(r=>r.indices)):null,[records,draining]);
 const sectionsInScope=useMemo(()=>data.sections.filter(s=>(discipline==='Todas'||s.discipline===discipline)&&
   (editing||networks.show(serviceKind(s.discipline)))),[data.sections,discipline,editing,networks]);
 const sections=hasCad&&!editing&&hidden.has('sections')?[]:sectionsInScope;
 const labels=useMemo(()=>providedLabels||mapLabels(data),[data,providedLabels]);
 const shapes=useMemo(()=>providedShapes||sectionShapes(data),[data,providedShapes]);
 const items=useMemo(()=>sections.flatMap(s=>{
   const paths=shapes.get(s.id),label=labels.get(s.id);
   if(!paths?.length)return [];
   const anchor=anchorOf(paths);
   if(!anchor)return [];
   const length=s.lengthMeters;
   const caption=Number.isFinite(length)&&length>0?length.toLocaleString('pt-BR',{maximumFractionDigits:length<1?2:1})+' m':'';
   return [{id:s.id,section:s,label,code:label.code,caption,anchor,shapes:paths,paths:paths.map(sectionPath),status:s.definitionOnly?'Sem serviço':sectionMetrics(data,s).status}];
 }).sort((a,b)=>Number(a.id===selected)-Number(b.id===selected)),[sections,labels,shapes,data,selected]);
 const [choices,setChoices]=useState([]);
 const [viewport,size]=useState({width:1200,height:800});
 const scale=Math.min(viewport.width/1200,viewport.height/800)*zoom||1;
 const badges=useMemo(()=>showCodes?placeCodes(items,selected,viewport,zoom,pan,!compact):[],[items,selected,viewport,zoom,pan,showCodes,compact]);
 const boundsKey=useMemo(()=>cad?visibleBounds(cad.entries.map(e=>e.item))?.join(','):'',[cad]);
 const select=useCallback(id=>{onSelect?.(id);setLot(null);setInspection(null);setLayersOpen(false);setChoices([]);},[onSelect]);
 useLayoutEffect(()=>{
   const node=svg.current;
   const resized=()=>{if(node.clientWidth&&node.clientHeight)size({width:node.clientWidth,height:node.clientHeight});};
   resized();
   const observer=new ResizeObserver(resized);observer.observe(node);
   return ()=>observer.disconnect();
 },[]);
 function frame(objects,focus=false){
   const node=svg.current;
   const view=frameShapes(objects,{width:node.clientWidth,height:node.clientHeight},focus);
   setZoom(view?.zoom||1);setPan(view?.pan||{x:0,y:0});setChoices([]);
 }
 function fit(){
   frame(data.mapReference||hasCad?[...visible.map(e=>e.item),...items.flatMap(i=>i.shapes)]:[]);
 }
 // Open the exercise around the virtual observer. Keep pan and zoom stable
 // when comparing two networks, even if drainage details disappear.
 useLayoutEffect(()=>{
   if(street&&!compact)frame([street]);
   else if(data.mapReference||hasCad)fit();
 },[boundsKey,data.cadSources?.length,data.mapReference?.minX,data.mapReference?.minY,data.mapReference?.scale]);
 useLayoutEffect(()=>{
   if(!focusRequest)return;
   const targets=sectionsInScope.filter(s=>!focusRequest.id||s.id===focusRequest.id).flatMap(s=>shapes.get(s.id)||[]);
   if(!targets.length)return;
   setHidden(prev=>{const next=new Set(prev);next.delete('sections');return next;});
   setInspection(null);setLayersOpen(false);frame(targets,true);
 },[focusRequest]);
 useLayoutEffect(()=>{
   if(!field?.center)return;
   setInspection(null);setLayersOpen(false);setLot(null);
   frame([{points:field.center}],true);
 },[field?.center]);
 useEffect(()=>{
   if(!field?.onPick)return;
   setLot(null);inspect(null);
   if(drawing){setDrawing(false);setPoints([]);onDrawingEnd?.();}
 },[!!field?.onPick]);
 useEffect(()=>{
   setChoices(prev=>prev.length?[]:prev);
   if(inspection&&!visible.includes(inspection)&&!focusedEntry)setInspection(null);
   if(!available){openDrainIndex(false);mark('');}
 },[discipline,visible,data.sections,available,networks.hidden]);
 const pointers=useRef(new Map());
 const latest=useRef();
 latest.current={pan,zoom};
 function changeZoom(factor,x,y){
   const view=latest.current;
   const next=Math.min(64,Math.max(hasCad ? .001 : .4,view.zoom*factor));
   const offset=zoomAt(view.zoom,view.pan,next,x,y);
   latest.current={zoom:next,pan:offset};
   setPan(offset);setZoom(next);setChoices([]);
 }
 const wheel=useRef();
 wheel.current=e=>{
   if(e.ctrlKey||e.metaKey||drawing||editing)return;
   e.preventDefault();
   const p=screen(e);
   changeZoom(Math.exp(-Math.max(-350,Math.min(350,e.deltaY*(e.deltaMode?16:1)))*.002),p.x,p.y);
 };
 useEffect(()=>{
   const node=svg.current,handler=e=>wheel.current(e);
   node.addEventListener('wheel',handler,{passive:false});
   return ()=>node.removeEventListener('wheel',handler);
 },[]);
 function inspect(entry){
   openDrainIndex(false);setLayersOpen(false);setInspection(entry);setChoices([]);
   if(entry&&!entry.item.drainage&&hydraulic.has(entry.item.id))frameBesideCard(entry.item);
 }
 const appliedReturn=useRef(null);
 useEffect(()=>{
   const pipe=field?.returnPipe;
   if(pipe?.startsWith('pipe:')&&available&&appliedReturn.current!==pipe){
     const record=records.find(r=>r.d.kind==='TUBO'&&pipeGuideId(r)===pipe&&r.indices.length===2);
     if(record&&drainPoints(data,record).length===2){
       appliedReturn.current=pipe;toggleDrain(true);focusDrain(record);
     }
     return;
   }
   const t=field?.returnPoint;
   if(!t||appliedReturn.current===t||!available||!viewport.width)return;
   const r=records.find(r=>r.key===t.recordKey);
   if(!r||!validDrainPoint(data,t))return;
   appliedReturn.current=t;
   toggleDrain(true);focusDrain(r,t.key);
 },[field?.returnPipe,field?.returnPoint,records,available,data,viewport]);
 function focusDrain(r,restoreKey){
   if(r.key!==current?.key||restoreKey)setPointKey(restoreKey||'');
   mark('');inspect(r.entry);
   frameBesideCard(r);
 }
 function frameBesideCard(r){
   // A destination can return from Vision before ResizeObserver's first update.
   const w=svg.current?.clientWidth||viewport.width,h=svg.current?.clientHeight||viewport.height;
   const ratio=Math.min(w/1200,h/800)||1;
   const objects=[r];
   const pad=(isFinite(data.mapReference?.metersPerUnit)?1/data.mapReference.metersPerUnit:1)*18;
   if(r.points.length===1){
    const [[x,y]]=r.points;
    objects.push({points:[[x-pad,y-pad],[x+pad,y+pad]]});
   }
   const side=w>670, usable=side?{width:w-322,height:h}:{width:w,height:h*.42+40};
   const v=frameShapes(objects,usable,true);
   if(!v)return;
   const z=Math.min(64,v.zoom*Math.min(usable.width/1200,usable.height/800)/ratio);
   const x=(600-v.pan.x)/v.zoom,y=(400-v.pan.y)/v.zoom;
   setZoom(z);setPan({x:600-x*z-(side?148/ratio:0),y:400-y*z-(side?0:(h*.29-23)/ratio)});
 }
 function toggleNetwork(){
   mark('');inspect(null);toggleDrain(!draining);
 }
 function up(e){
   pointers.current.delete(e.pointerId);
   const gesture=drag.current;drag.current=null;
   if(drawing||editing||gesture?.kind!=='pan'||gesture.moved||Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>5)return;
   if(field?.onPick){field.onPick(gesture.start);return;}
   if(available&&gesture.entry?.item.drainage){
     const chosen=records.find(r=>r.indices.some(i=>visible[i]===gesture.entry));
     if(chosen){focusDrain(chosen);return;}
   }
   if(gesture.entry&&networkKinds.has(gesture.entry.kind)&&visible.includes(gesture.entry)){inspect(gesture.entry);return;}
   if(draining&&!gesture.badge&&!gesture.interior){
     const hit=nearbyCad(records.filter(r=>!highlight||r.d.kind===highlight).map(record=>({item:record,record})),gesture.start,(e.pointerType==='touch'?15:8)/scale);
     if(hit){focusDrain(hit.record);return;}
   }
   // A direct hit inside the saved polygon wins over a nearby line's
   // touch tolerance. Strokes and intersections still use distance.
   if(gesture.badge||gesture.interior){select(gesture.badge||gesture.interior);return;}
   const tolerance=e.pointerType==='touch'?13:6;
   const hits=nearestSections(items,gesture.start,scale,tolerance);
   if(hits.length>1){inspect(null);setChoices(hits);return;}
   if(hits.length||gesture.section){select(hits[0]||gesture.section);return;}
   if(draining){
     inspect(nearbyCad(visible.filter((entry,i)=>networkKinds.has(entry.kind)&&!drainIndices.has(i)),gesture.start,tolerance/scale));
     return;
   }
   if(hasCad)inspect(gesture.entry||nearbyCad(visible,gesture.start,tolerance/scale));
 }
 function cadKey(e){
  if(e.key==='Escape'&&(inspection||layersOpen||choices.length||drainIndex)){e.stopPropagation();inspect(null);return;}
  if(drawing||editing||!['Enter',' '].includes(e.key))return;
  const target=e.target.closest('[data-cad]');
  if(target){
   e.preventDefault();
   const record=records.find(r=>r.indices.includes(Number(target.dataset.cad)));
   if(available&&record)focusDrain(record);else inspect(visible[target.dataset.cad]);
  }
 }
 function screen(e){
  const p=svg.current.createSVGPoint();p.x=e.clientX;p.y=e.clientY;
  return p.matrixTransform(svg.current.getScreenCTM().inverse());
 }
 const coords=e=>{const pos=screen(e);return [(pos.x-pan.x)/zoom,(pos.y-pan.y)/zoom];};
 function pinch(){
   const [a,b]=pointers.current.values();
   return {x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))};
 }
 function down(e){
  if(e.button!==0)return;
  if(editing&&e.target.hasAttribute('data-vertex')){const index=Number(e.target.getAttribute('data-vertex'));onEditVertex(index);drag.current={kind:'vertex',index};e.currentTarget.setPointerCapture(e.pointerId);return;}
  if(e.target.hasAttribute('data-midpoint'))return;
  if(drawing){setPoints(p=>[...p,coords(e)]);return;}
  if(!editing&&!field?.onPick&&e.target.closest('[data-hit="lot"]'))return;
  pointers.current.set(e.pointerId,screen(e));e.currentTarget.setPointerCapture(e.pointerId);
  if(pointers.current.size>=2){
    drag.current={kind:'pinch',start:pinch(),zoom,pan};return;
  }
  drag.current={kind:'pan',entry:visible[e.target.closest('[data-cad]')?.dataset.cad],
    interior:e.target.dataset.interior,
    section:e.target.closest('[data-section]')?.dataset.section,badge:e.target.closest('[data-badge]')?.dataset.badge,
    start:coords(e),x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};
 }
 function move(e){
   const g=drag.current;
   if(!g)return;
   if(g.kind==='vertex'){const p=coords(e);onEditPoints(editPoints.map((q,i)=>i===g.index?p:q));return;}
   if(!pointers.current.has(e.pointerId))return;
   pointers.current.set(e.pointerId,screen(e));
   if(g.kind==='pinch'&&pointers.current.size>=2){
     const now=pinch(),start=g.start;
     const next=Math.min(64,Math.max(hasCad ? .001 : .4,g.zoom*now.d/start.d));
     const offset=zoomAt(g.zoom,g.pan,next,start.x,start.y);
     setPan({x:offset.x+now.x-start.x,y:offset.y+now.y-start.y});setZoom(next);return;
   }
   if(g.kind!=='pan'||(!g.moved&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<4))return;
   g.moved=true;
   const matrix=svg.current.getScreenCTM();
   setPan({x:g.px+(e.clientX-g.x)/matrix.a,y:g.py+(e.clientY-g.y)/matrix.d});
 }
 const trees=Array.from({length:155},(_,i)=>{let x,y;if(i<58){x=62+(i*43)%1080;y=42+(i*17)%35;}else if(i<100){x=58+(i*7)%42;y=90+((i-58)*14)%620;}else if(i<132){x=1040+(i*13)%95;y=120+(i*27)%570;}else{x=580+(i*31)%250;y=310+(i*17)%120;}return {x,y,r:10+(i%5)*2};});
 return <div onKeyDown={cadKey} className={`plan-canvas ${compact?'compact':''} ${available?'dn-enabled':''} ${networks.has?'net-plan':''} ${street?'street-plan':''}`}>
 <svg ref={svg} viewBox="0 0 1200 800" role="group" aria-label="Planta humanizada interativa" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>{pointers.current.clear();drag.current=null;}} style={{cursor:drawing||field?.onPick?'crosshair':'grab',touchAction:'none'}}>
 <defs><pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#b6c0b6" strokeWidth=".5"/></pattern><pattern id="grass" width="16" height="16" patternUnits="userSpaceOnUse"><rect width="16" height="16" fill="#c9d5ad"/><path d="M2 3l2 1m7 6l2-1M1 13h2" stroke="#b7c69d" strokeWidth=".8" opacity=".6"/></pattern><linearGradient id="water" x1="0" x2="1" y2="1"><stop stopColor="#8cbdac"/><stop offset="1" stopColor="#4a8984"/></linearGradient><radialGradient id="tree"><stop stopColor="#779756"/><stop offset=".7" stopColor="#54783d"/><stop offset="1" stopColor="#426738"/></radialGradient><filter id="treeShadow" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="4" dy="5" stdDeviation="2" floodColor="#23402b" floodOpacity=".22"/></filter><filter id="soft"><feDropShadow dx="1" dy="2" stdDeviation="2" floodOpacity=".12"/></filter></defs>
 <rect width="1200" height="800" fill={technical?'#edf1ec':'#e0e6d6'}/><rect width="1200" height="800" fill="url(#grid)" opacity=".2"/>
 <g transform={`translate(${pan.x} ${pan.y}) scale(${zoom})`}>
 {data.demo&&!background&&<g>
 <path d="M100 60Q50 60 50 125V640Q50 725 150 725H1000Q1150 725 1150 615V140Q1150 60 1060 60Z" fill={technical?'#f6f7f3':'url(#grass)'} stroke="#a6b79b" strokeWidth="3"/>
 {!technical&&<><path d="M970 350C1050 315 1110 350 1090 430C1070 500 1110 560 1040 602C970 640 910 595 923 535C939 480 900 390 970 350Z" fill="#c0cea4" stroke="#d2d9b6" strokeWidth="18"/><path d="M980 365C1048 337 1093 365 1074 426C1055 490 1098 547 1032 585C975 615 930 588 940 531C956 475 921 401 980 365Z" fill="url(#water)"/><path d="M1000 390q45-20 50 30m-86 102q-5 40 37 43" fill="none" stroke="#b8d4c5" strokeWidth="2" opacity=".6"/></>}
 <g strokeLinecap="round" strokeLinejoin="round" fill="none"><path d="M145 220H900V600H145ZM500 220V600M145 410H500M145 600V700" stroke="#f0ead8" strokeWidth="58"/><path d="M145 220H900V600H145ZM500 220V600M145 410H500M145 600V700" stroke={technical?'#d0d6ce':'#969e98'} strokeWidth="38"/><path d="M145 220H900V600H145ZM500 220V600M145 410H500M145 600V700" stroke="#e0e3d9" strokeWidth="1.5" strokeDasharray="12 10"/></g>
 <rect x="560" y="280" width="270" height="160" rx="60" fill={technical?'#d9e2d2':'#b1c58e'} stroke="#e9e4cf" strokeWidth="12"/>
 <path d="M580 360H810M695 294V425" stroke="#e6ddc6" strokeWidth="12"/>
 <circle cx="695" cy="360" r="34" fill="#ddd7be"/><circle cx="695" cy="360" r="21" fill="#96b79a"/>
 <rect x="590" y="650" width="160" height="46" rx="4" fill="#baa990" stroke="#eee6d4" strokeWidth="6"/>
 <rect x="610" y="660" width="120" height="26" rx="2" fill="#d6ccb8"/><text x="670" y="725" textAnchor="middle" fill="#556553" fontSize="15">CASA ÉVORA</text>
 </g>}
 {background&&<image href={background} x="0" y="0" width="1200" height="800" preserveAspectRatio="xMidYMid meet"/>}
 {hasCad&&<g pointerEvents={editing||drawing?'none':undefined}>
   <CadGeometry entries={visible} {...{technical,drainIndices,street}}/>
   {!compact&&!draining&&<g pointerEvents="none" fontWeight="600" textAnchor="middle" dominantBaseline="central" fill="#456042">
    {visible.map(({item,label})=>label&&label.size*scale>=9?<text key={item.id} x={label.cx} y={label.cy} fontSize={Math.min(label.size,12/scale)}>{label.text}</text>:null)}
   </g>}
   {inspection&&(!draining||!current)&&visible.includes(inspection)&&!drawing&&!editing&&<path pointerEvents="none" vectorEffect="non-scaling-stroke" d={'M'+inspection.item.points.map(p=>p.join(',')).join('L')+(inspection.item.points.length===1?'h0':'')} stroke="#ba591b" strokeWidth={inspection.item.points.length===1?10:3} strokeLinecap="round" fill="none"/>}
 </g>}
 {data.demo&&<>
 {projectRoads(data).map(r=><polyline key={r.id} points={r.points.map(p=>p.join(',')).join(' ')} fill="none" stroke={technical?'#9da99f':'#bec5b7'} strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" opacity=".65"><title>{r.name} • eixo viário</title></polyline>)}
 {data.lots?.map((p,i)=><g key={p.id} data-hit="lot" role="button" tabIndex="0" aria-label={`Lote ${p.label||i+1}`} onClick={()=>{if(!drawing&&!editing&&!field?.onPick)setLot(p);}} onKeyDown={e=>{if(e.key==='Enter')setLot(p);}} className="lot"><polygon points={p.points.map(p=>p.join(',')).join(' ')} fill={technical?'#fafcf8':i%4===0?'#c8cfaa':'#d3d6b8'} stroke={technical?'#94a788':'#fbf9ec'} strokeWidth="1.2"/>{compact?null:<text x={p.points.reduce((n,p)=>n+p[0],0)/p.points.length} y={p.points.reduce((n,p)=>n+p[1],0)/p.points.length+3} textAnchor="middle" fontSize="9" fill="#72826a">{p.label}</text>}</g>)}
 </>}
 {data.demo&&!background&&!technical&&<g filter="url(#treeShadow)">{trees.map((t,i)=><g key={i}><ellipse cx={t.x+4} cy={t.y+4} rx={t.r} ry={t.r*.8} fill="#445e37" opacity=".15"/><circle cx={t.x} cy={t.y} r={t.r} fill="url(#tree)"/><circle cx={t.x-3} cy={t.y-3} r={t.r*.45} fill="#8da863" opacity=".4"/></g>)}</g>}
 {data.demo&&!background&&<g fontFamily="Arial" fill="#536351" fontSize="13" letterSpacing="2"><text x="355" y="245" textAnchor="middle">ALAMEDA DOS IPÊS</text><text x="315" y="630" textAnchor="middle">RUA DOS JACARANDÁS</text><text x="695" y="397" textAnchor="middle" fontSize="12">PRAÇA CENTRAL</text><text x="1010" y="485" textAnchor="middle" fill="#e8f2e7" fontSize="14">REPRESA</text></g>}
 {demoDetails?.map(d=>{
    const kind=networkKind(d);
    if(!networks.show(kind))return null;
    const color=networkStyles[kind]?.color;
    const point=d.points.length===1;
    return <path key={d.id} data-network={kind} pointerEvents="none" fill="none"
      d={'M'+d.points.map(p=>p.join(',')).join('L')+(point?'h0':'')} strokeLinecap="round"
      vectorEffect="non-scaling-stroke" stroke={color||(technical?'#74867c':'#9ba98c')}
      strokeWidth={color?(point?11:8):1.5} opacity=".78"><title>{d.name} • referência</title></path>;
 })}
 {field?.ortho}
 <SectionLayer items={items} selected={selected} badges={badges} scale={scale} editing={drawing||editing} select={select}/>
 {draining&&<DrainLayer {...{records,zoom,pan,viewport,scale,current,highlight}}/>}
 {!editing&&!drawing&&!field?.onPick&&hydraulic.size>0&&<HydraulicLayer index={hydraulic} inspection={focusedEntry}
    {...{visible,records,draining,highlight,current,viewport,scale,zoom,pan}}/>}
 {!editing&&!drawing&&field?.render(scale)}
 {current&&point&&point.key!==field?.pointTarget?.key&&<g pointerEvents="none" transform={'translate('+point.plan.join(' ')+') scale('+1/scale+')'} className="dp-cross">
   <circle r="9" fill="none" stroke="#fff" strokeWidth="4"/>
   <circle r="9" fill="none" stroke="#a4510b" strokeWidth="2"/>
   <path d="M-12 0H-6M6 0H12M0 -12V-6M0 6V12" stroke="#532a09" strokeWidth="1.5"/>
   <circle r="2.4" fill="#f7b441" stroke="#532a09" strokeWidth="1"/>
 </g>}
 {editing&&<g className="geometry-handles"><polyline vectorEffect="non-scaling-stroke" points={editPoints.map(p=>p.join(',')).join(' ')} fill="none" stroke="#163d34" strokeWidth="5"/>{editPoints.slice(1).map((p,i)=><circle key={'mid'+i} vectorEffect="non-scaling-stroke" data-midpoint={i} cx={(p[0]+editPoints[i][0])/2} cy={(p[1]+editPoints[i][1])/2} r={6/scale} fill="white" stroke="#173f35" strokeWidth="2" role="button" tabIndex="0" aria-label={`Inserir ponto entre ${i+1} e ${i+2}`} onClick={()=>{const next=[...editPoints];next.splice(i+1,0,[(p[0]+editPoints[i][0])/2,(p[1]+editPoints[i][1])/2]);onEditPoints(next);onEditVertex(i+1);}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const next=[...editPoints];next.splice(i+1,0,[(p[0]+editPoints[i][0])/2,(p[1]+editPoints[i][1])/2]);onEditPoints(next);onEditVertex(i+1);}}}/>)}{editPoints.map((p,i)=><circle key={i} data-vertex={i} cx={p[0]} cy={p[1]} vectorEffect="non-scaling-stroke" r={(editVertex===i?10:7)/scale} fill={editVertex===i?'#bc9855':'#173f35'} stroke="white" strokeWidth="3" role="button" tabIndex="0" aria-label={`Mover ponto ${i+1}`} onKeyDown={e=>{if(e.key==='Enter'){onEditVertex(i);return;}const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(delta){e.preventDefault();onEditVertex(i);onEditPoints(editPoints.map((q,j)=>i===j?[q[0]+delta[0]*(e.shiftKey?10:1),q[1]+delta[1]*(e.shiftKey?10:1)]:q));}}}/> )}</g>}
 {drawing&&<><polyline vectorEffect="non-scaling-stroke" points={points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#244f41" strokeWidth="5"/>{points.map((p,i)=><circle key={i} cx={p[0]} cy={p[1]} r={5/scale} fill="#bc9855" stroke="white" strokeWidth="2"/>)}</>}
 </g>
 </svg>
 {!data.demo&&!data.sections.length&&!background&&!data.lots?.length&&!projectRoads(data).length&&!data.cadDetails?.length&&<div className="map-empty"><Layers size={32}/><h3>Sua próxima obra começa aqui</h3><p>Importe a planta e defina o primeiro trecho em Quantitativos.</p></div>}
 <div className="map-top"><span className="map-label"><span className="live-dot"/>{technical?'Planta técnica':'Planta humanizada'}</span><div className="cad-tools">
   {networks.has&&!editing&&!drawing&&<NetworkPicker onOpen={()=>inspect(null)} onChange={restoreLayers}
      scope={fileId?'Para comparar redes de outros arquivos, selecione Todos os projetos.':''} onAllProjects={onAllProjects}/>}
   {available&&<button type="button" className="cad-toggle dn-switch" title="Detalhar a drenagem" aria-pressed={draining} onClick={toggleNetwork}><Droplets size={16}/>Drenagem</button>}
   {draining&&<button type="button" className="cad-toggle dn-switch" aria-expanded={drainIndex} aria-label="Buscar caixas, bocas de lobo e manilhas" onClick={()=>{inspect(null);openDrainIndex(!drainIndex);}}><Search size={16}/>Buscar</button>}
   {hasCad&&!editing&&!drawing&&<button type="button" className="cad-toggle cad-more" aria-label="Camadas" aria-expanded={layersOpen} onClick={()=>{openDrainIndex(false);setInspection(null);setChoices([]);setLayersOpen(!layersOpen);}}><Layers size={16}/><span>Camadas{hidden.size?' •':''}</span></button>}
   <span className="north"><Compass size={20}/>N</span>
  </div></div>
 {hasCad&&!editing&&!drawing&&layersOpen&&<CadLayers groups={cad.groups} sources={cad.sources} hidden={hidden} setHidden={setHidden} sectionCount={sectionsInScope.length} close={()=>setLayersOpen(false)}/>}

 {!!choices.length&&!drawing&&!editing&&<div className="cad-popover section-choices" role="region" aria-label="Trechos próximos">
  <div className="cad-panel-heading"><strong>Qual trecho?</strong><button type="button" className="icon-button" aria-label="Fechar seleção" onClick={()=>setChoices([])}><X size={15}/></button></div>
  {choices.map(id=>{const label=labels.get(id);return label&&<button type="button" key={id} onClick={()=>select(id)}><b>{label.code} · {label.name}</b><small>{label.subtitle}</small></button>})}
 </div>}
 {draining&&drainIndex&&!layersOpen&&<DrainIndex data={data} onSave={field?.saveManilhas} records={records} choose={focusDrain} close={()=>openDrainIndex(false)}/>}
 {draining&&!current&&!layersOpen&&!drainIndex&&<DrainLegend {...{highlight,mark}}/>}
 {current&&<DrainCard info={hydraulic.get(current.entry.item.id)} data={data} onSave={field?.saveManilhas} key={current.key} record={current} points={pointsOfRecord} {...{point,selectPoint,field}} projectName={data.name} choose={focusDrain} close={()=>inspect(null)}/>}
 {focusedEntry&&!current&&!editing&&!drawing&&<CadInfo key={focusedEntry.item.id} entry={focusedEntry} info={hydraulic.get(focusedEntry.item.id)} saveFlow={field?.saveFlow} alias={data.cadAliases?.[inspection.item.id]?.name} close={()=>inspect(null)}/>}
 <div className="map-controls"><button aria-label="Aproximar planta" onClick={()=>changeZoom(1.25)}><Plus size={18}/></button><button aria-label="Afastar planta" onClick={()=>changeZoom(.8)}><Minus size={18}/></button><button aria-label="Enquadrar planta" onClick={fit}><Maximize2 size={17}/></button>
 {street&&!compact&&<button type="button" aria-label="Focar no centro da via de teste" title="Focar no centro da via de teste" onClick={()=>frame([street])}><Focus size={17}/></button>}
 {onDraw&&!field?.onPick&&!editing&&<button className={drawing?'selected':''} aria-label="Desenhar trecho" onClick={()=>{setDrawing(!drawing);inspect(null);setPoints([]);if(drawing)onDrawingEnd?.();}}><PenLine size={18}/></button>}</div>
 {drawing&&<div className="drawing-banner">Clique nos pontos do trecho <button disabled={!points.length} onClick={()=>setPoints(points.slice(0,-1))}>Desfazer ponto</button><button disabled={points.length<2} onClick={()=>{onDraw(points);setDrawing(false);setPoints([]);onDrawingEnd?.();}}><Check size={16}/>Concluir</button><button onClick={()=>{setDrawing(false);setPoints([]);onDrawingEnd?.();}} aria-label="Cancelar desenho"><X size={16}/></button></div>}
 {lot&&<div className="lot-popup"><button className="icon-button" onClick={()=>setLot(null)} aria-label="Fechar lote"><X size={16}/></button><b>Lote {lot.label}</b><span>{lot.area?`${lot.area} m²`:'Área não informada'}</span><small>{data.demo?'Lote ilustrativo':'Geometria importada'}</small></div>}
 {!!sections.length&&!draining&&<div className="map-legend">{Object.entries(colors).filter(([label])=>label!=='Sem serviço'||sections.some(s=>s.definitionOnly)).map(([label,color])=><span key={label}><i style={{background:color}}/>{label}</span>)}</div>}
 {!sections.length&&!draining&&!drawing&&!editing&&!compact&&!inspection&&!layersOpen&&!!activeKinds.length&&
   <div className="map-legend cad-network-key" aria-label="Redes visíveis na planta">
     {activeKinds.map(kind=><span key={kind}><i style={{background:networkStyles[kind].color}}/>{networkStyles[kind].label}</span>)}
     {activeKinds.some(k=>['drenagem','agua','esgoto'].includes(k))&&<span>➜ Fluxo <b style={{color:'#994704'}}>➜ Queda %</b></span>}
   </div>}
 <span className="map-footnote">{data.visionTrial?'Redes fictícias • Sem valor técnico':data.demo?'Planta demonstrativa • Sem valor técnico':'Geometria de referência • Conferir revisão do projeto'}</span>
 </div>;
}
