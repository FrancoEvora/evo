import React,{useEffect,useLayoutEffect,useState,useMemo,useRef} from 'react';
import {ArrowUpRight,Crosshair,ScanLine,FileText,Focus,Tags,PenLine,Ruler,Target,CalendarDays,Wallet,Plus,Search,Settings2,MapPinned,ChevronDown} from 'lucide-react';
import {drawingAreas,drawingGeometry} from './drawingSources.js';
import Plan from './Plan.jsx';
import CadLinks from './CadLinks.jsx';
import {sectionMetrics,money,quantityText} from './model.js';
import {formatTarget,sectionShapes,mapView,mapLabels} from './sectionMap.js';
import {areaRows} from './areaSchema.js';
import {colors} from './SectionLayer.jsx';
import './sectionWorkspace.css';
import {SavedManilhas} from './Manilhas.jsx';

const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const serviceName=s=>[s.discipline,s.service!==s.discipline&&s.service].filter(Boolean).join(' · ');

function AreaInfo({area,located,onAction,aliases}){
 const {selection,date,position}=area;
 const open=type=>()=>onAction({type,areaId:area.id});
 const items=selection?.items||[],count=selection?.count||items.length;
 const amount=Number.isFinite(selection?.base)&&selection.baseUnit?quantityText(Number(selection.base.toFixed(3)))+' '+selection.baseUnit:'A conferir';
 return <div className={selection?'work-selection':'work-selection work-manual'}>
  {selection&&<>
   <button type="button" onClick={open('takeoff')} aria-label="Abrir Quantitativos do trecho"><Ruler size={15}/>Quantitativos<ArrowUpRight size={15}/></button>
   <div className="between"><strong aria-label={'Quantidade base de '+amount}>{amount}</strong><span>{count} {count===1?'objeto':'objetos'}</span></div>
   <details>
     <summary>{selection.layer||'Objetos do projeto'}</summary>
     <p>{[selection.file,selection.revision!=null&&'Rev. '+selection.revision].filter(Boolean).join(' · ')}</p>
     <ul>{items.map(item=><li key={item.id}>{[
       aliases?.[item.id]?.name,'ID '+(item.objectId||item.id),
       item.quantity>0&&quantityText(item.quantity)+' '+selection.baseUnit
     ].filter(Boolean).join(' · ')}</li>)}</ul>
   </details>
   {!located&&<p role="status">Geometria indisponível. Confira a revisão dos objetos em Quantitativos.</p>}
  </>}
   {(!!position||date)&&<div className="between work-sequence">
     {!!position&&<span><b>{position}º</b> na sequência</span>}
     {date&&<time dateTime={date}>{date.split('-').reverse().join('/')}</time>}
   </div>}
   <div className="work-shortcuts">
     <button type="button" className="btn secondary" onClick={open('schedule')}><CalendarDays size={15}/>Planejar</button>
     <button type="button" className="btn secondary" onClick={open('budget')} aria-label="Estimar orçamento"><Wallet size={15}/>Orçamento</button>
   </div>
 </div>;
}

function SectionPanel({data,section:s,label,locate,onAction,located,services,area,fileId}){
 if(!s)return <aside className="section-panel section-blank"><MapPinned size={28}/><h2>Selecione um trecho</h2>
   <p>Toque no traçado ou escolha um trecho na lista para conferir os objetos e acompanhar a execução.</p></aside>;
 const areaId=s.areaId||s.id;
 const add=()=>onAction({type:'addService',id:areaId});
 const selection=area?.selection;
 const action=type=>()=>onAction({type,sectionId:s.id});
 const openView=type=>()=>onAction({type,areaId,sectionId:s.definitionOnly?undefined:s.id,
   fileId:fileId||s.takeoff?.fileId||selection?.fileId||s.source?.fileId||''});
 const rename=s.areaId?()=>onAction({type:'renameArea',id:areaId}):action('rename');
 const m=s.definitionOnly?null:sectionMetrics(data,s);
 const status=m?.status||'Sem serviço';
 return <aside className="section-panel work-section">
  <div className="between">
   <span className="section-key">{label.code}</span>
   <span className="work-status" style={{'--status':colors[status]}}>{status}</span>
  </div>
  <h2>{label.name}</h2>
  {!selection&&label.suggestion&&<p className="street-hint">Via sugerida pelo contorno{label.name!==label.suggestion.name?' · '+label.suggestion.name:''}</p>}
  {label.street&&label.street!==label.name&&<p>{label.street}</p>}
  <div className="work-links">
   <button type="button" onClick={rename}><PenLine size={14}/>Renomear trecho</button>
   {located&&<button type="button" onClick={()=>locate(s.id)}><Crosshair size={15}/>Localizar</button>}
  </div>
  <div className="work-shortcuts field-destinations">
   <button type="button" className="btn secondary" aria-label="Abrir prancha deste trecho" onClick={openView('sheets')}><FileText size={16}/>Prancha</button>
   <button type="button" className="btn primary" aria-label="Abrir guia AR deste trecho" onClick={openView('vision')} disabled={!located} title={located?'Ver traçado no terreno':'Confira a geometria em Quantitativos'}><ScanLine size={16}/>Guia AR</button>
  </div>
  {area&&<AreaInfo {...{area,located,onAction}} aliases={data.cadAliases}/>}
  {area&&<SavedManilhas {...{area,data}}/>}
  {s.definitionOnly?<div className="work-no-service">
    <p>O trecho já está definido. Adicione um serviço para estabelecer a primeira meta de execução.</p>
    <button type="button" className="btn primary full" onClick={add}><Plus size={16}/>Adicionar serviço</button>
  </div>:<>
   {services.length>1?<label className="map-service">Serviço em exibição
     <select value={s.id} onChange={e=>locate(e.target.value)}>
      {services.map(item=><option key={item.id} value={item.id}>{serviceName(item)}</option>)}
     </select>
   </label>:<p className="work-service-name">{selection?serviceName(s):label.subtitle}</p>}
   <div className="work-goal">
    <div className="between"><b>Meta de execução</b>{!s.needsQuantityReview&&<span>{Math.round(m.pct)}%</span>}</div>
    {s.needsQuantityReview?<p>Confira a quantidade e a unidade antes de medir a execução.</p>:<>
     <strong>{formatTarget(s)}</strong>
     <div className="progress"><i style={{width:m.pct+'%'}}/></div>
     <div className="between"><small>Aprovado</small><b>{quantityText(m.approved)} {s.unit}</b></div>
     {m.pending>0&&<div className="between"><small>Em conferência</small><b>{quantityText(m.pending)} {s.unit}</b></div>}
     <div className="between"><small>Falta informar</small><b>{quantityText(Math.max(0,s.target-m.reported))} {s.unit}</b></div>
    </>}
    <button type="button" className={'btn full '+(s.needsQuantityReview?'primary':'secondary')} onClick={action(s.takeoff?'takeoff':'goal')}>
     <Target size={16}/>{s.takeoff?'Conferir meta no projeto':s.needsQuantityReview?'Definir meta de execução':'Editar meta de execução'}
    </button>
    {!s.takeoff&&<button type="button" className="work-link" onClick={action('takeoff')}><Ruler size={15}/>{selection?'Medir serviço no projeto':'Abrir Quantitativos'}</button>}
   </div>
   {s.blocked&&<div className="notice red">Bloqueado · {s.blockReason}</div>}
   {!s.needsQuantityReview&&m.reported<s.target-1e-7&&<button className="btn primary full" onClick={action('entry')}><Plus size={16}/>Registrar execução</button>}
   <div className="work-links">
    <button onClick={action('section')}><Settings2 size={15}/>Editar cadastro</button>
    <button type="button" onClick={add}><Plus size={15}/>Adicionar serviço</button>
    {!s.areaId&&!s.takeoff&&s.points.length>1&&<button onClick={action('trace')}><PenLine size={15}/>Ajustar traçado</button>}
   </div>
   <details className="work-breakdown">
    <summary>Equipe e custos <ChevronDown size={15}/></summary>
    <dl>{[['Responsável',s.responsible||'A definir'],['Prazo',s.deadline?.split('-').reverse().join('/')||'A definir'],['Orçamento',money(m.budget)],['Executado',money(m.actual)],['A concluir',money(m.remaining)],['Previsão final',money(m.forecast)]].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <button className="btn secondary full" onClick={action('resource')}>Ver recursos e custos</button>
   </details>
  </>}
  {(!selection||located)&&<CadLinks key={s.id} section={s} data={data}/>}
  {!selection&&s.source?.objectId&&<small className="work-origin">Origem · {s.source.name} · {s.source.objectId}</small>}
 </aside>;
}

export default function SectionWorkspace({data:source,fileId='',withUrban=false,selected:selectionId,onSelect,externalSelector=false,discipline='Todas',onAction,initialFocus,onDraw,drawRequest,...planProps}){
 const drawing=useMemo(()=>drawingGeometry(source,fileId,withUrban),[source,fileId,withUrban]);
 const requested=selectionId||(!drawRequest&&initialFocus)||null;
 const view=useMemo(()=>{
   const map=mapView(drawing,discipline,requested,fileId);
   if(fileId||!requested)return map;
   // Even in the combined plan a service measured on a second drawing
   // must line up with its own objects when moving between PDF, plan and AR.
   return {...map,sections:map.sections.map(s=>s.id===requested&&s.areaId&&s.takeoff?.fileId?
     {...s,displaySelection:s.takeoff}:s)};
 },[drawing,discipline,requested,fileId]);
 // Labels and codes come from the complete view, before applying the source filter.
 const labels=useMemo(()=>mapLabels(view),[view]);
 const shapes=useMemo(()=>sectionShapes(view),[view]);
 const [showCodes,toggle]=useState(true),[query,search]=useState(''),[focusRequest,frame]=useState(null);
 const [onlyTakeoff,filter]=useState(false);
 const card=useRef(null);
 const areas=useMemo(()=>new Map(drawingAreas(areaRows(source),fileId).map(a=>[a.id,a])),[source,fileId]);
 const eligible=useMemo(()=>view.sections.filter(s=>discipline==='Todas'||s.discipline===discipline),[view.sections,discipline]);
 const measured=useMemo(()=>eligible.filter(s=>areas.get(s.areaId||s.id)?.selection),[eligible,areas]);
 const mixed=measured.length>0&&measured.length<eligible.length;
 const filtered=mixed&&onlyTakeoff;
 const sections=filtered?measured:eligible;
 const data=useMemo(()=>filtered?{...view,sections}:view,[view,filtered,sections]);
 const current=sections.find(s=>s.id===requested)||sections.find(s=>s.areaId===requested);
 const selected=current?.id;
 const focused=selected&&shapes.has(selected)?selected:null;
 useLayoutEffect(()=>{
   if(!drawRequest&&focused)frame({id:focused});
   else frame(previous=>!drawRequest&&previous?.id?{id:null}:null);
 },[focused,fileId,initialFocus,drawRequest]);
 const base=areas.get(current?.areaId||current?.id);
 const area=base&&current?.displaySelection?{...base,selection:current.displaySelection}:base;
 const services=area?.services.filter(s=>discipline==='Todas'||s.discipline===discipline)||[];
 const term=fold(query);
 const matches=sections.filter(s=>{
   const l=labels.get(s.id),src=areas.get(s.areaId||s.id)?.selection;
   return fold([l.code,l.name,l.suggestion?.name,l.street,s.name,s.street,s.discipline,s.service,s.responsible,src?.file,src?.layer].join(' ')).includes(term);
 });
 // A record opened elsewhere in the app takes priority over the local filter.
 useEffect(()=>{
   if(onlyTakeoff&&(!mixed||eligible.some(s=>(s.id===requested||s.areaId===requested)&&!areas.get(s.areaId||s.id)?.selection)))filter(false);
 },[eligible,requested,areas,mixed,onlyTakeoff]);
 function toggleSource(){
   const next=filtered?eligible:measured;
   filter(!filtered);
   if(!next.some(s=>s.id===selected))onSelect(next.find(s=>shapes.has(s.id))?.id||next[0].id);
   frame({id:null});
 }
 function locate(id){
   if(id)onSelect(id);
   frame({id});
   card.current?.scrollIntoView({block:'nearest'});
 }
 const panel=<SectionPanel key={current?.id||'none'} section={current} label={labels.get(current?.id)} located={shapes.has(current?.id)} data={source} {...{onAction,locate,services,area,fileId}}/>;
 const linked=!!(area?.selection||current?.takeoff);
 const locator=sections.length>0&&<div className="work-locator">
      {!externalSelector&&<label><Crosshair size={16}/><select aria-label="Localizar trecho" value={current?.id||''} onChange={e=>locate(e.target.value)}>
       <option value="" disabled>Localizar trecho</option>
       {sections.map(s=>{const l=labels.get(s.id);return <option key={s.id} value={s.id}>{l.code} · {l.name} · {l.subtitle}</option>;})}
      </select></label>}
      {mixed&&<button type="button" aria-pressed={filtered} onClick={toggleSource} title="Mostrar somente trechos definidos em Quantitativos"><Ruler size={15}/>Só Quantitativos</button>}
      <button type="button" title="Enquadrar os trechos visíveis" disabled={!sections.some(s=>shapes.has(s.id))} onClick={()=>locate(null)}><Focus size={15}/>Ver trechos</button>
      <button type="button" aria-pressed={showCodes} onClick={()=>toggle(!showCodes)} title="Códigos dos trechos"><Tags size={15}/>Códigos</button>
    </div>;
 return <>
  <div className={'map-layout work-map'+(externalSelector?' field-compact':'')}>
   <section className="card map-card" ref={card}>
    {!externalSelector&&locator}
    <Plan key={fileId} drainFocus={Boolean(fileId&&data.cadSources?.some(s=>s.fileId===fileId&&s.discipline==='drenagem'))} {...{data,fileId,selected,onSelect,discipline,labels,shapes,focusRequest,showCodes}} {...planProps}
      onDraw={linked?undefined:onDraw} drawRequest={linked?0:drawRequest}/>
    {externalSelector&&locator}
   </section>
   {planProps.field?.panel?<aside className="field-side">
     {planProps.field.panel}
     {current&&<details key={current.id}><summary>Ver trecho selecionado · {current.name}</summary>{panel}</details>}
   </aside>:current||!externalSelector?panel:null}
  </div>
  {!!sections.length&&<section className="card work-index">
    <div className="between"><h2>Trechos · {matches.length}</h2>
     <label className="searchbox"><Search size={16}/><input placeholder="Código, via ou trecho" aria-label="Buscar na planta" value={query} onChange={e=>search(e.target.value)}/></label>
    </div>
    <div className="work-rows">
    {matches.map(s=>{
      const l=labels.get(s.id);
      return <button key={s.id} type="button" onClick={()=>locate(s.id)} aria-pressed={selected===s.id}>
        <span className="section-key">{l.code}</span>
        <span><strong>{l.name}</strong><small>{l.suggestion?'Via sugerida · ':''}{l.subtitle}</small></span>
        {shapes.has(s.id)&&<Crosshair size={15}/>}
      </button>;
    })}
    {!matches.length&&<p>Nenhum trecho encontrado.</p>}
    </div>
  </section>}
 </>;
}
