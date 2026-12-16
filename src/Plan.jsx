import React,{useRef,useState,useEffect,useMemo} from 'react';
import {Plus,Minus,Maximize2,Layers,PenLine,Check,X,Compass} from 'lucide-react';
import {sectionMetrics} from './model';
import {projectRoads} from './roads';
import {planCatalog,visibleBounds,fitPlan,zoomAtCenter,cadInspection,nearbyCad} from './planCad.js';
import './planCad.css';
const CadGeometry=React.memo(function CadGeometry({entries,technical}) {
 return entries.map(({item,style,kind},i)=>{
  const point=item.points.length===1;
  const shape=point?'M'+item.points[0].join(',')+'h0':'M'+item.points.map(p=>p.join(',')).join('L')+(item.closed||kind==='lots'?'Z':'');
  const fill=!point&&(item.closed||kind==='lots')&&style.fill?technical?'#fbfcf9':style.fill:'none';
  const label=style.label+' · '+(item.label||item.name||item.layer||i+1);
  return <g key={item.id} className="cad-object" role="button" tabIndex="0" aria-label={label} data-cad={i}>
   {point&&<path vectorEffect="non-scaling-stroke" d={shape} stroke="white" strokeWidth="7" strokeLinecap="round"/>}
   <path vectorEffect="non-scaling-stroke" d={shape} fill={fill} fillOpacity={.82} stroke={style.color} strokeWidth={point?5:style.width||1} strokeDasharray={style.dash} strokeLinejoin="round" strokeLinecap="round"/>
   <title>{label}</title>
  </g>;
 });
});

function CadLayers({groups,sources,hidden,setHidden,sectionCount,close}) {
 function toggle(keys,checked) {
  setHidden(previous=>{
   const next=new Set(previous);
   for(const key of keys)checked?next.delete(key):next.add(key);
   return next;
  });
 }
 return <div className="cad-popover" role="region" aria-label="Visibilidade das camadas">
  <div className="cad-panel-heading">
   <strong>Camadas da planta</strong>
   <button type="button" className="text-button" onClick={()=>setHidden(new Set())}>Mostrar todas</button>
   <button type="button" className="icon-button" aria-label="Fechar camadas" onClick={close}><X size={16}/></button>
  </div>
  <div className="cad-list">
   {sources.size>1&&<details className="cad-group cad-sources"><summary>Por arquivo ({sources.size})</summary>
    {[...sources].map(([name,keys])=>{
     const enabled=[...keys].filter(key=>!hidden.has(key)).length;
     return <label key={name}><input type="checkbox" checked={enabled===keys.size} ref={el=>{if(el)el.indeterminate=enabled>0&&enabled<keys.size;}} onChange={e=>toggle(keys,e.target.checked)}/>{name}</label>;
    })}
   </details>}
   {!!sectionCount&&<div className="cad-group"><label><input type="checkbox" checked={!hidden.has('sections')} onChange={e=>toggle(['sections'],e.target.checked)}/>Trechos de obra<small>{sectionCount}</small></label></div>}
   {groups.map(g=>{
    const keys=g.layers.map(l=>l.key),visible=keys.filter(key=>!hidden.has(key)).length;
    return <div key={g.kind} className="cad-group">
     <label>
      <input type="checkbox" checked={visible===keys.length} ref={el=>{if(el)el.indeterminate=visible>0&&visible<keys.length;}} onChange={e=>toggle(keys,e.target.checked)}/>
      <i className="cad-swatch" style={{background:g.color}}/>{g.label}<small>{g.count}</small>
     </label>
     {g.layers.length>1&&<details><summary>{visible} de {keys.length} camadas CAD</summary>
      {g.layers.map(l=><label key={l.key} title={l.filename}><input type="checkbox" checked={!hidden.has(l.key)} onChange={e=>toggle([l.key],e.target.checked)}/>{l.label}<small>{l.count}</small></label>)}
     </details>}
    </div>;
   })}
  </div>
 </div>;
}

function CadInfo({entry,close}) {
 const {item,style}=entry;
 return <div className="cad-popover" role="region" aria-label="Dados do elemento">
  <div className="cad-panel-heading"><strong>{style.label}</strong><button type="button" className="icon-button" aria-label="Fechar informações" onClick={close}><X size={16}/></button></div>
  <h3>{item.label||item.name||item.layer}</h3>
  <dl>{cadInspection(entry).map(([k,v],i)=><div key={i}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
 </div>;
}

const colors={'Concluído':'#42866a','Em execução':'#d29b3d','Previsto':'#8b9da3','Bloqueado':'#c46657'};
export default function Plan({data,selected,onSelect,discipline='Todas',technical=false,compact=false,onDraw,background,editPoints,onEditPoints,editVertex,onEditVertex,drawRequest=0,onDrawingEnd}){
 const [zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0}),[drawing,setDrawing]=useState(false),[points,setPoints]=useState([]),[lot,setLot]=useState(null);const svg=useRef(null),drag=useRef(null);
 useEffect(()=>{if(drawRequest){setDrawing(true);setPoints([]);}},[drawRequest]);
 const editing=!!onEditPoints;
 const [layersOpen,setLayersOpen]=useState(false),[hidden,setHidden]=useState(()=>new Set()),[inspection,setInspection]=useState(null);
 const cad=useMemo(()=>data.demo?null:planCatalog(data.roads,data.lots,data.cadDetails),[data.demo,data.roads,data.lots,data.cadDetails]);
 const hasCad=!!cad?.entries.length;
 const visible=useMemo(()=>cad?.entries.filter(e=>!hidden.has(e.key))||[],[cad,hidden]);
 const sectionsInScope=data.sections.filter(s=>discipline==='Todas'||s.discipline===discipline);
 const sections=hasCad&&!editing&&hidden.has('sections')?[]:sectionsInScope;
 const boundsKey=useMemo(()=>cad?visibleBounds(cad.entries.map(e=>e.item))?.join(','):'',[cad]);
 function fit(){
  const bounds=data.mapReference||hasCad?visibleBounds([...visible.map(e=>e.item),...sections]):null;
  const view=fitPlan(bounds);setZoom(view.zoom);setPan(view.pan);
 }
 // A changed preview can use the same origin and source count as its base.
 // Refitting on section edits would move the target under the user's finger.
 useEffect(()=>{if(data.mapReference||hasCad)fit();},[boundsKey,data.cadSources?.length,data.mapReference]);
 function changeZoom(factor){
  const next=Math.min(hasCad?64:4,Math.max(hasCad ? .001 : .6,zoom*factor));
  setPan(zoomAtCenter(zoom,pan,next));setZoom(next);
 }
 function inspect(entry){setLayersOpen(false);setInspection(entry);}
 function up(e){
  const gesture=drag.current;drag.current=null;
  if(!hasCad||drawing||editing||gesture?.kind!=='pan'||Math.hypot(e.clientX-gesture.x,e.clientY-gesture.y)>5)return;
  const tolerance=(e.pointerType==='touch'?12:5)/svg.current.getScreenCTM().a/zoom;
  inspect(gesture.entry||nearbyCad(visible,gesture.start,tolerance));
 }
 function cadKey(e){
  if(e.key==='Escape'&&(inspection||layersOpen)){e.stopPropagation();inspect(null);return;}
  if(drawing||editing||!['Enter',' '].includes(e.key))return;
  const target=e.target.closest('[data-cad]');
  if(target){e.preventDefault();inspect(visible[target.dataset.cad]);}
 }
 const coords=e=>{const p=svg.current.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const pos=p.matrixTransform(svg.current.getScreenCTM().inverse());return [(pos.x-pan.x)/zoom,(pos.y-pan.y)/zoom];};
 function down(e){
  if(editing&&e.target.hasAttribute('data-vertex')){const index=Number(e.target.getAttribute('data-vertex'));onEditVertex(index);drag.current={kind:'vertex',index};e.currentTarget.setPointerCapture(e.pointerId);return;}
  if(e.target.hasAttribute('data-midpoint'))return;
  if(drawing){setPoints(p=>[...p,coords(e)]);return;}
  if(!editing&&e.target.closest('[data-hit]'))return;
  drag.current={kind:'pan',entry:visible[e.target.closest('[data-cad]')?.dataset.cad],start:coords(e),x:e.clientX,y:e.clientY,px:pan.x,py:pan.y};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function move(e){if(!drag.current)return;if(drag.current.kind==='vertex'){const p=coords(e);onEditPoints(editPoints.map((q,i)=>i===drag.current.index?p:q));return;}const matrix=svg.current.getScreenCTM();setPan({x:drag.current.px+(e.clientX-drag.current.x)/matrix.a,y:drag.current.py+(e.clientY-drag.current.y)/matrix.d});}
 const trees=Array.from({length:155},(_,i)=>{let x,y;if(i<58){x=62+(i*43)%1080;y=42+(i*17)%35;}else if(i<100){x=58+(i*7)%42;y=90+((i-58)*14)%620;}else if(i<132){x=1040+(i*13)%95;y=120+(i*27)%570;}else{x=580+(i*31)%250;y=310+(i*17)%120;}return {x,y,r:10+(i%5)*2};});
 return <div onKeyDown={cadKey} className={`plan-canvas ${compact?'compact':''}`}>
 <svg ref={svg} viewBox="0 0 1200 800" role="group" aria-label="Planta humanizada interativa" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={()=>drag.current=null} style={{cursor:drawing?'crosshair':'grab',touchAction:'none'}}>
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
   <CadGeometry entries={visible} technical={technical}/>
   {!compact&&<g pointerEvents="none" fontWeight="600" textAnchor="middle" dominantBaseline="central" fill="#456042">
    {visible.map(({item,label})=>label&&label.size*zoom>=8?<text key={item.id} x={label.cx} y={label.cy} fontSize={Math.min(label.size,15/zoom)}>{label.text}</text>:null)}
   </g>}
   {inspection&&visible.includes(inspection)&&!drawing&&!editing&&<path pointerEvents="none" vectorEffect="non-scaling-stroke" d={'M'+inspection.item.points.map(p=>p.join(',')).join('L')+(inspection.item.points.length===1?'h0':'')} stroke="#ba591b" strokeWidth={inspection.item.points.length===1?10:3} strokeLinecap="round" fill="none"/>}
 </g>}
 {data.demo&&<>
 {data.cadDetails?.map(d=><polyline key={d.id} points={d.points.map(p=>p.join(',')).join(' ')} fill="none" stroke={technical?'#74867c':'#9ba98c'} strokeWidth="1.5" opacity=".75"><title>{d.name} • referência</title></polyline>)}
 {projectRoads(data).map(r=><polyline key={r.id} points={r.points.map(p=>p.join(',')).join(' ')} fill="none" stroke={technical?'#9da99f':'#bec5b7'} strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" opacity=".65"><title>{r.name} • eixo viário</title></polyline>)}
 {data.lots?.map((p,i)=><g key={p.id} data-hit="lot" role="button" tabIndex="0" aria-label={`Lote ${p.label||i+1}`} onClick={()=>{if(!drawing&&!editing)setLot(p);}} onKeyDown={e=>{if(e.key==='Enter')setLot(p);}} className="lot"><polygon points={p.points.map(p=>p.join(',')).join(' ')} fill={technical?'#fafcf8':i%4===0?'#c8cfaa':'#d3d6b8'} stroke={technical?'#94a788':'#fbf9ec'} strokeWidth="1.2"/>{compact?null:<text x={p.points.reduce((n,p)=>n+p[0],0)/p.points.length} y={p.points.reduce((n,p)=>n+p[1],0)/p.points.length+3} textAnchor="middle" fontSize="9" fill="#72826a">{p.label}</text>}</g>)}
 </>}
 {data.demo&&!background&&!technical&&<g filter="url(#treeShadow)">{trees.map((t,i)=><g key={i}><ellipse cx={t.x+4} cy={t.y+4} rx={t.r} ry={t.r*.8} fill="#445e37" opacity=".15"/><circle cx={t.x} cy={t.y} r={t.r} fill="url(#tree)"/><circle cx={t.x-3} cy={t.y-3} r={t.r*.45} fill="#8da863" opacity=".4"/></g>)}</g>}
 {data.demo&&!background&&<g fontFamily="Arial" fill="#536351" fontSize="13" letterSpacing="2"><text x="355" y="245" textAnchor="middle">ALAMEDA DOS IPÊS</text><text x="315" y="630" textAnchor="middle">RUA DOS JACARANDÁS</text><text x="695" y="397" textAnchor="middle" fontSize="12">PRAÇA CENTRAL</text><text x="1010" y="485" textAnchor="middle" fill="#e8f2e7" fontSize="14">REPRESA</text></g>}
 {sections.slice().sort((a,b)=>Number(a.id===selected)-Number(b.id===selected)).map((s,i)=>{const m=sectionMetrics(data,s),active=s.id===selected,pts=s.points.map(p=>p.join(',')).join(' '),mid=s.points[Math.floor(s.points.length/2)];if(!mid)return null;return <g key={s.id} data-hit="section" className="map-section" role="button" tabIndex="0" aria-label={`${s.name}, ${m.status}`} onClick={()=>{if(!drawing&&!editing){onSelect(s.id);setLot(null);inspect(null);}}} onKeyDown={e=>{if(e.key==='Enter')onSelect(s.id);}}><polyline points={pts} stroke={active?'#173f35':'white'} strokeWidth={active?18:12} fill="none" strokeLinecap="round" strokeLinejoin="round" opacity={active?1:.7}/><polyline points={pts} stroke={colors[m.status]} strokeWidth={active?10:6} strokeDasharray={m.status==='Previsto'?'9 7':undefined} fill="none" strokeLinecap="round" strokeLinejoin="round"/><polyline points={pts} stroke="transparent" strokeWidth="28" fill="none"/>{s.points.filter((_,j)=>j===0||j===s.points.length-1).map((p,j)=><circle key={j} cx={p[0]} cy={p[1]} r={active?9:6} fill={colors[m.status]} stroke="white" strokeWidth="3"/>)}{active&&<g transform={`translate(${mid[0]-24} ${mid[1]-45})`} filter="url(#soft)"><rect width="66" height="30" rx="7" fill="#173f35"/><text x="33" y="20" textAnchor="middle" fill="white" fontSize="14" fontWeight="600">{s.id.slice(0,6)}</text></g>}</g>;})}
 {editing&&<g className="geometry-handles"><polyline points={editPoints.map(p=>p.join(',')).join(' ')} fill="none" stroke="#163d34" strokeWidth="5"/>{editPoints.slice(1).map((p,i)=><circle key={'mid'+i} data-midpoint={i} cx={(p[0]+editPoints[i][0])/2} cy={(p[1]+editPoints[i][1])/2} r="6" fill="white" stroke="#173f35" strokeWidth="2" role="button" tabIndex="0" aria-label={`Inserir ponto entre ${i+1} e ${i+2}`} onClick={()=>{const next=[...editPoints];next.splice(i+1,0,[(p[0]+editPoints[i][0])/2,(p[1]+editPoints[i][1])/2]);onEditPoints(next);onEditVertex(i+1);}} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();const next=[...editPoints];next.splice(i+1,0,[(p[0]+editPoints[i][0])/2,(p[1]+editPoints[i][1])/2]);onEditPoints(next);onEditVertex(i+1);}}}/>)}{editPoints.map((p,i)=><circle key={i} data-vertex={i} cx={p[0]} cy={p[1]} r={editVertex===i?11:9} fill={editVertex===i?'#bc9855':'#173f35'} stroke="white" strokeWidth="3" role="button" tabIndex="0" aria-label={`Mover ponto ${i+1}`} onKeyDown={e=>{if(e.key==='Enter'){onEditVertex(i);return;}const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(delta){e.preventDefault();onEditVertex(i);onEditPoints(editPoints.map((q,j)=>i===j?[q[0]+delta[0]*(e.shiftKey?10:1),q[1]+delta[1]*(e.shiftKey?10:1)]:q));}}}/> )}</g>}
 {drawing&&<><polyline points={points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#244f41" strokeWidth="5"/>{points.map((p,i)=><circle key={i} cx={p[0]} cy={p[1]} r="6" fill="#bc9855" stroke="white" strokeWidth="2"/>)}</>}
 </g>
 </svg>
 {!data.demo&&!data.sections.length&&!background&&!data.lots?.length&&!projectRoads(data).length&&!data.cadDetails?.length&&<div className="map-empty"><Layers size={32}/><h3>Sua próxima obra começa aqui</h3><p>Importe uma planta ou desenhe o primeiro trecho.</p></div>}
 <div className="map-top"><span className="map-label"><span className="live-dot"/>{technical?'Planta técnica':'Planta humanizada'}</span><div className="cad-tools">
   {hasCad&&!editing&&!drawing&&<button type="button" className="cad-toggle" aria-expanded={layersOpen} onClick={()=>{setInspection(null);setLayersOpen(!layersOpen);}}><Layers size={16}/>Camadas{hidden.size?' •':''}</button>}
   <span className="north"><Compass size={20}/>N</span>
  </div></div>
 {hasCad&&!editing&&!drawing&&layersOpen&&<CadLayers groups={cad.groups} sources={cad.sources} hidden={hidden} setHidden={setHidden} sectionCount={sectionsInScope.length} close={()=>setLayersOpen(false)}/>}
 {inspection&&!editing&&!drawing&&visible.includes(inspection)&&<CadInfo entry={inspection} close={()=>inspect(null)}/>}
 <div className="map-controls"><button aria-label="Aproximar planta" onClick={()=>changeZoom(1.25)}><Plus size={18}/></button><button aria-label="Afastar planta" onClick={()=>changeZoom(.8)}><Minus size={18}/></button><button aria-label="Enquadrar planta" onClick={fit}><Maximize2 size={17}/></button>{onDraw&&!editing&&<button className={drawing?'selected':''} aria-label="Desenhar trecho" onClick={()=>{setDrawing(!drawing);inspect(null);setPoints([]);if(drawing)onDrawingEnd?.();}}><PenLine size={18}/></button>}</div>
 {drawing&&<div className="drawing-banner">Clique nos pontos do trecho <button disabled={!points.length} onClick={()=>setPoints(points.slice(0,-1))}>Desfazer ponto</button><button disabled={points.length<2} onClick={()=>{onDraw(points);setDrawing(false);setPoints([]);onDrawingEnd?.();}}><Check size={16}/>Concluir</button><button onClick={()=>{setDrawing(false);setPoints([]);onDrawingEnd?.();}} aria-label="Cancelar desenho"><X size={16}/></button></div>}
 {lot&&<div className="lot-popup"><button className="icon-button" onClick={()=>setLot(null)} aria-label="Fechar lote"><X size={16}/></button><b>Lote {lot.label}</b><span>{lot.area?`${lot.area} m²`:'Área não informada'}</span><small>{data.demo?'Lote ilustrativo':'Geometria importada'}</small></div>}
 {!!sections.length&&<div className="map-legend">{Object.entries(colors).map(([label,color])=><span key={label}><i style={{background:color}}/>{label}</span>)}</div>}
 <span className="map-footnote">{data.demo?'Planta demonstrativa • Sem valor técnico':'Geometria de referência • Conferir revisão do projeto'}</span>
 </div>;
}
