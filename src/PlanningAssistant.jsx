import React,{useMemo,useState} from 'react';
import {Sparkles,ChevronRight} from 'lucide-react';
import {planningNeeds} from './workIntelligence';
const labels={quantity:'Quantitativos a conferir',resources:'Trechos sem recursos',pricing:'Recursos a conferir'};
export default function PlanningAssistant({data,sections=data.sections,onAction}){
 const needs=useMemo(()=>planningNeeds(data,sections),[data,sections]);
 const [kind,setKind]=useState('all'),[limit,setLimit]=useState(6);
 const selected=kind==='all'?needs:needs.filter(n=>n.kind===kind);
 return <section className="card planning-assistant">
  <div className="card-heading"><div className="assistant-title"><span className="sparkle-box"><Sparkles size={20}/></span><div><h2>Próximos passos do planejamento</h2><span>Verificação automática dos trechos e recursos cadastrados</span></div></div></div>
  <div className="planning-filters" aria-label="Filtrar pendências do planejamento"><button className={kind==='all'?'active':''} onClick={()=>{setKind('all');setLimit(6);}}>Todas <b>{needs.length}</b></button>{Object.entries(labels).map(([key,label])=><button key={key} className={kind===key?'active':''} onClick={()=>{setKind(key);setLimit(6);}}>{label} <b>{needs.filter(n=>n.kind===key).length}</b></button>)}</div>
  <div className="planning-list">{selected.slice(0,limit).map(n=><button key={n.key} className="planning-item" onClick={()=>onAction(n)}><span><b>{n.title}</b><small>{n.body}</small></span><span className="planning-action">{n.action}<ChevronRight size={16}/></span></button>)}</div>
  {!selected.length&&<p className="planning-empty">{!sections.length?'Cadastre ou gere trechos para receber orientações.':'Nenhuma pendência encontrada nessas verificações. Confira também o escopo e as etapas do serviço.'}</p>}
  {selected.length>limit&&<button className="text-button planning-more" onClick={()=>setLimit(n=>n+20)}>Mostrar mais ({selected.length-limit})</button>}
  <div className="card-footnote">As estimativas dependem dos recursos cadastrados. Preço ou quantidade zero exige conferência; o Manny não preenche valores sem uma base confirmada.</div>
 </section>;
}
