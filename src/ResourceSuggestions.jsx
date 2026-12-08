import React,{useState} from 'react';
import {resourceProfiles,resourceSuggestions,filterResourceSuggestions} from './resourceCatalog';
export default function ResourceSuggestions({section,selectedId,onSelect,resources=[]}){
 const profiles=resourceProfiles(section?.discipline);
 const [profile,setProfile]=useState(profiles[0]?.id||''),[stage,setStage]=useState(''),[category,setCategory]=useState(''),[query,setQuery]=useState('');
 const items=resourceSuggestions(section?.discipline,profile);
 const visible=filterResourceSuggestions(items,{stage,category,query});
 if(!profiles.length)return <p className="info-box">Selecione um trecho com disciplina definida para consultar os recursos sugeridos. Você também pode cadastrar um recurso manualmente.</p>;
 const stages=[...new Set(items.map(i=>i.stage))];
 return <section className="resource-suggestions" aria-label="Recursos sugeridos para execução">
  <div className="resource-suggestions-heading"><h3>Recursos para {section.discipline.toLocaleLowerCase('pt-BR')}</h3><span>{visible.length} sugestões</span></div>
  <p>Escolha a solução prevista no projeto e selecione um recurso para preencher o cadastro. A lista é uma referência de planejamento; nem todos os itens se aplicam ao trecho.</p>
  <div className="form-grid">
   <label className="field"><span>Solução de execução</span><select value={profile} onChange={e=>{setProfile(e.target.value);setStage('');}}>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
   <label className="field"><span>Etapa de execução</span><select value={stage} onChange={e=>setStage(e.target.value)}><option value="">Todas as etapas</option>{stages.map(s=><option key={s}>{s}</option>)}</select></label>
   <label className="field"><span>Tipo de recurso sugerido</span><select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Todos os tipos</option>{['Material','Mão de obra','Equipamento','Serviço','Indireto'].map(c=><option key={c}>{c}</option>)}</select></label>
   <label className="field"><span>Buscar recurso</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tubos, escavadeira, pedreiro…"/></label>
  </div>
  <div className="resource-suggestion-list">
   {stages.map(stage=>{const rows=visible.filter(i=>i.stage===stage);return rows.length?<div className="resource-suggestion-stage" key={stage}><h4>{stage}</h4>{rows.map(item=>{
    const existing=resources.some(r=>r.sectionId===section.id&&(r.catalogId===item.id||(r.name===item.name&&(!r.stage||r.stage===item.stage))));
    return <button type="button" className={`resource-suggestion ${selectedId===item.id?'selected':''}`} key={item.id} aria-pressed={selectedId===item.id} onClick={()=>onSelect(item)}><span><b>{item.name}</b><small>{item.category} · {item.unit}{existing?' · Já cadastrado neste trecho':''}</small><span>{item.note}</span></span><strong>{selectedId===item.id?'Selecionado':'Usar'}</strong></button>;
   })}</div>:null;})}
   {!visible.length&&<p className="form-hint">Nenhum recurso encontrado nesses filtros. Ajuste a busca ou preencha o cadastro manualmente abaixo.</p>}
  </div>
  <p className="form-hint">Quantidades, especificações e preços dependem do projeto e da contratação. Confira itens já incluídos em serviços ou locações para não contar custos duas vezes.</p>
 </section>;
}
