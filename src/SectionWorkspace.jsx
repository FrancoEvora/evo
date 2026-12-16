import React,{useState,useMemo,useRef} from 'react';
import {Crosshair,Focus,Tags,PenLine,Ruler,Target,CalendarDays,Plus,Search,Settings2,MapPinned,ChevronDown} from 'lucide-react';
import Plan from './Plan.jsx';
import CadLinks from './CadLinks.jsx';
import {sectionMetrics,money} from './model.js';
import {formatTarget,sectionShapes,mapView,mapLabels} from './sectionMap.js';
import {colors} from './SectionLayer.jsx';
import './sectionWorkspace.css';

const number=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
const fold=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
function SectionPanel({data,section:s,label,locate,onAction,located,services}){
 if(!s)return <aside className="section-panel section-blank"><MapPinned size={28}/><h2>Selecione um trecho</h2>
   <p>Toque no traçado ou escolha o trecho na lista para conferir a meta e a execução.</p></aside>;
 const area=data.workAreas?.find(a=>a.id===s.areaId);
 const add=()=>onAction({type:'addService',id:s.areaId||s.id});
 if(s.definitionOnly)return <aside className="section-panel work-section">
   <span className="section-key">{label.code}</span>
   <h2>{s.name}</h2>{s.street&&<p>{s.street}</p>}
   <div className="work-links">
     <button type="button" onClick={()=>onAction({type:'renameArea',id:s.areaId})}><PenLine size={14}/>Renomear trecho</button>
     {located&&<button type="button" onClick={()=>locate(s.id)}><Crosshair size={15}/>Localizar</button>}
   </div>
   <div className="work-goal"><b>Seleção do projeto</b>
     <strong>{number(area.selection.base)} {area.selection.baseUnit}</strong>
     <p>{area.selection.items.length} {area.selection.items.length===1?'objeto selecionado':'objetos selecionados'}</p>
   </div>
   <p>Adicione um serviço para definir a primeira meta de execução deste trecho.</p>
   <button type="button" className="btn primary full" onClick={add}><Plus size={16}/>Adicionar serviço</button>
 </aside>;
 const m=sectionMetrics(data,s);
 const action=type=>()=>onAction({type,sectionId:s.id});
 return <aside className="section-panel work-section">
  <div className="between">
   <span className="section-key">{label.code}</span>
   <span className="work-status" style={{'--status':colors[m.status]}}>{m.status}</span>
  </div>
  <h2>{label.name}</h2>
  {label.suggestion&&<p className="street-hint">Via sugerida pelo contorno{label.name!==label.suggestion.name?' · '+label.suggestion.name:''}</p>}
  {label.street&&label.street!==label.name&&<p>{label.street}</p>}
  {services.length>1?<label className="map-service">Serviço em exibição
    <select value={s.id} onChange={e=>locate(e.target.value)}>
     {services.map(item=><option key={item.id} value={item.id}>{[item.discipline,item.service&&item.service!==item.discipline&&item.service].filter(Boolean).join(' · ')}</option>)}
    </select>
  </label>:<p>{label.subtitle}</p>}
  <div className="work-links">
   <button type="button" onClick={action('rename')}><PenLine size={14}/>Renomear trecho</button>
   {located&&<button type="button" onClick={()=>locate(s.id)}><Crosshair size={15}/>Localizar</button>}
  </div>
  <div className="work-goal">
   <div className="between"><b>Meta de execução</b>{!s.needsQuantityReview&&<span>{Math.round(m.pct)}%</span>}</div>
   {s.needsQuantityReview?<p>Confira a quantidade e a unidade antes de medir a execução.</p>:<>
    <strong>{formatTarget(s)}</strong>
    <div className="progress"><i style={{width:m.pct+'%'}}/></div>
    <div className="between"><small>Aprovado</small><b>{number(m.approved)} {s.unit}</b></div>
    {m.pending>0&&<div className="between"><small>Em conferência</small><b>{number(m.pending)} {s.unit}</b></div>}
    <div className="between"><small>Falta informar</small><b>{number(Math.max(0,s.target-m.reported))} {s.unit}</b></div>
   </>}
   <button type="button" className={'btn full '+(s.needsQuantityReview?'primary':'secondary')} onClick={action(s.takeoff?'takeoff':'goal')}>
    <Target size={16}/>{s.takeoff?'Conferir meta no projeto':s.needsQuantityReview?'Definir meta de execução':'Editar meta de execução'}
   </button>
   {!s.takeoff&&<button type="button" className="work-link" onClick={action('takeoff')}><Ruler size={15}/>Medir no projeto</button>}
  </div>
  {s.blocked&&<div className="notice red">Bloqueado · {s.blockReason}</div>}
  {!s.needsQuantityReview&&<button className="btn primary full" onClick={action('entry')}><Plus size={16}/>Registrar execução</button>}
  <button className="btn secondary full" onClick={action('schedule')}><CalendarDays size={16}/>Planejar execução</button>
  <div className="work-links">
   <button onClick={action('section')}><Settings2 size={15}/>Editar cadastro</button>
   <button type="button" onClick={add}><Plus size={15}/>Adicionar serviço</button>
   {!s.areaId&&s.points.length>1&&<button onClick={action('trace')}><PenLine size={15}/>Ajustar traçado</button>}
  </div>
  <details className="work-breakdown">
    <summary>Equipe e custos <ChevronDown size={15}/></summary>
    <dl>{[['Responsável',s.responsible||'A definir'],['Prazo',s.deadline?.split('-').reverse().join('/')||'A definir'],['Orçamento',money(m.budget)],['Executado',money(m.actual)],['A concluir',money(m.remaining)],['Previsão final',money(m.forecast)]].map(([key,value])=><div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
    <button className="btn secondary full" onClick={action('resource')}>Ver recursos e custos</button>
  </details>
  <CadLinks key={s.id} section={s} data={data}/>
  {s.source?.objectId&&<small className="work-origin">Origem · {s.source.name} · {s.source.objectId}</small>}
 </aside>;
}

export default function SectionWorkspace({data:source,selected,onSelect,discipline,onAction,initialFocus,...planProps}){
 const data=useMemo(()=>mapView(source,discipline,selected),[source,discipline,selected]);
 const labels=useMemo(()=>mapLabels(data),[data]);
 const [showCodes,toggle]=useState(true),[query,search]=useState(''),[focusRequest,frame]=useState(()=>initialFocus?{id:initialFocus}:null);
 const shapes=useMemo(()=>sectionShapes(data),[data]);
 const card=useRef(null);
 const sections=data.sections.filter(s=>discipline==='Todas'||s.discipline===discipline);
 const current=sections.find(s=>s.id===selected);
 const services=current?.areaId?source.sections.filter(s=>s.areaId===current.areaId&&(discipline==='Todas'||s.discipline===discipline)):[];
 const matches=sections.filter(s=>{
   const l=labels.get(s.id);
   return fold([l.code,l.name,l.suggestion?.name,l.street,s.name,s.street,s.discipline,s.service,s.responsible].join(' ')).includes(fold(query));
 });
 function locate(id){
   if(id)onSelect(id);
   frame({id});
   card.current?.scrollIntoView({block:'nearest'});
 }
 return <>
  <div className="map-layout work-map">
   <section className="card map-card" ref={card}>
    {sections.length>0&&<div className="work-locator">
      <label><Crosshair size={16}/><select aria-label="Localizar trecho" value={current?.id||''} onChange={e=>locate(e.target.value)}>
       <option value="" disabled>Localizar trecho</option>
       {sections.map(s=>{const l=labels.get(s.id);return <option key={s.id} value={s.id}>{l.code} · {l.name} · {l.subtitle}</option>;})}
      </select></label>
      <button type="button" title="Enquadrar os trechos visíveis" disabled={!sections.some(s=>shapes.has(s.id))} onClick={()=>locate(null)}><Focus size={15}/>Ver trechos</button>
      <button type="button" aria-pressed={showCodes} onClick={()=>toggle(!showCodes)} title="Códigos dos trechos"><Tags size={15}/>Códigos</button>
    </div>}
    <Plan {...{data,selected,onSelect,discipline,labels,shapes,focusRequest,showCodes}} {...planProps}/>
   </section>
   <SectionPanel key={current?.id||'none'} section={current} label={labels.get(current?.id)} located={shapes.has(current?.id)} data={source} {...{onAction,locate,services}}/>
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
