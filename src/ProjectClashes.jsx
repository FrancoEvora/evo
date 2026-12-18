import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowRightLeft,CalendarClock,ChevronLeft,ChevronRight,ClipboardPlus,Download,Layers3,MapPin} from 'lucide-react';
import {clashCatalog,projectClashes} from './projectClashes.js';
import {sourceLabel} from './drawingSources.js';
import {download,today} from './model.js';
import {areaLabel,kinds,labels,meters,objectLabel,occurrenceFor,reviewCSV,serviceOptions,status,surveyPoint} from './projectClashReview.js';
import ClashPlan from './ClashPlan.jsx';
import './projectClashes.css';

const sequence={drenagem:1,esgoto:1,agua:2,energia:3,pavimentacao:4,sinalizacao:5};
const pageSize=40;
const shortDate=day=>day.split('-').reverse().join('/');
const formatNumber=n=>String(n).padStart(2,'0');
const kindLabel=hit=>kinds[hit.kind]||'Conferir em planta';

function Prerequisite({hit,sources,data,onAction}){
  const [flip,invert]=useState((sequence[sources[0].discipline]||0)>(sequence[sources[1].discipline]||0));
  const [picks,select]=useState(['','']);
  const [commitment,edit]=useState(null);
  const options=[serviceOptions(hit.a,sources[0]),serviceOptions(hit.b,sources[1])];
  if(!options[0].length||!options[1].length)return null;
  const [first,last]=flip?[1,0]:[0,1];
  const chosen=options.map((list,i)=>list.find(o=>o.id===picks[i])||list[0]);
  const predecessorId=chosen[first].id,sectionId=chosen[last].id;
  const now=today();
  const rows=(data.schedule||[]).filter(row=>row.sectionId===sectionId&&row.end>=now).sort((a,b)=>a.start.localeCompare(b.start));
  const row=commitment===null&&rows.length===1?rows[0]:rows.find(r=>r.id===commitment);
  const existing=row?.predecessorId;
  const choose=(i,title)=><label>{title} · {i?'B':'A'}
    <select aria-label={title} value={chosen[i].id} title={chosen[i].label} onChange={e=>{
      select(picks.map((id,k)=>k===i?e.target.value:id));edit(null);
    }}>{options[i].map(o=><option value={o.id} key={o.id}>{o.label}</option>)}</select>
  </label>;
  return <div className="pc-prereq">
    <div className="pc-row">
      <strong><CalendarClock size={16}/>Pré-requisito sugerido</strong>
      <button className="text-button" onClick={()=>{invert(!flip);edit(null);}}><ArrowRightLeft size={15}/>Inverter ordem</button>
    </div>
    <div className="pc-selectors">
      {choose(first,'Concluir primeiro')}
      {choose(last,'Executar depois')}
      {!!rows.length&&<label>Compromisso a revisar
        <select value={row?.id||''} onChange={e=>edit(e.target.value)}>
          <option value="">Novo compromisso</option>
          {rows.map(r=><option value={r.id} key={r.id}>{shortDate(r.start)} – {shortDate(r.end)} · {r.responsible}</option>)}
        </select>
      </label>}
    </div>
    <div className="pc-row"><small>{sectionId===predecessorId?'Escolha dois serviços diferentes.':
      existing===predecessorId?'Este compromisso já possui o pré-requisito selecionado.':
      existing?'Este compromisso já tem outro pré-requisito. Confira a troca antes de salvar.':
      'Confirme a sequência com a equipe. Revise e salve o vínculo no planejamento.'}</small>
      <button className="btn secondary" disabled={sectionId===predecessorId} onClick={()=>
        onAction({type:'schedule',sectionId,predecessorId,commitmentId:row?.id,filter:'Todos',day:row?.start})}>
        Revisar no planejamento</button>
    </div>
  </div>;
}

// Draw two separate sections against a common vertical scale. Their X
// positions do not represent a real horizontal offset of either network.
function PipeComparison({hit}){
  const {a,b,vertical:v}=hit;
  if(!v||!a.profile||!b.profile)return null;
  const pipes=[a.profile,b.profile].map((profile,i)=>{
    const {wall,diameter}=profile,base=i?v.zB:v.zA;
    return {wall,diameter,base,low:base-wall,high:base+diameter+wall};
  });
  const top=Math.max(...pipes.map(p=>p.high)),bottom=Math.min(...pipes.map(p=>p.low));
  const ratio=91/(top-bottom),y=z=>12+(top-z)*ratio;
  const first=y(Math.min(...pipes.map(p=>p.high))),second=y(Math.max(...pipes.map(p=>p.low)));
  return <details className="pc-profile">
    <summary>Comparar cotas e diâmetros</summary>
    <div>
      <svg viewBox="0 0 244 136" role="img" aria-label="Seções dos tubos alinhadas pelas cotas de fundo">
        <rect x="7" width="230" y={Math.min(first,second)} height={Math.abs(second-first)} fill={v.conflict?'#fcd6ce':'#bee8d1'}/>
        {[first,second].map((line,i)=><line key={i} x1="7" x2="237" y1={line} y2={line}
          stroke={v.conflict?'#b94c38':'#2d764f'} strokeDasharray="4 3"/>)}
        {pipes.map((p,i)=><g key={i} transform={'translate('+(i?184:60)+' 0)'} fill={i?'#995509':'#036859'}>
          <circle cy={y(p.base+p.diameter/2)} r={(p.wall+p.diameter/2)*ratio}/>
          <circle cy={y(p.base+p.diameter/2)} r={p.diameter*ratio/2} fill={i?'#fff0d2':'#ccf7ed'}/>
          <text y="125" fontWeight="700" textAnchor="middle">{i?'B':'A'}</text>
        </g>)}
      </svg>
      <div>
        {pipes.map((p,i)=><div key={i}>
          <b>{i?'B':'A'} · Ø interno {meters(p.diameter)} · Parede {meters(p.wall)}</b>
          <span>Faces externas de {meters(p.low)} a {meters(p.high)}</span>
        </div>)}
        <small>{v.conflict?'A faixa indica a interseção vertical. A folga negativa indica quanto falta até as faces deixarem de se sobrepor.':'A faixa indica a folga vertical.'} Posição horizontal ilustrativa. Cálculo com fundos interpolados, diâmetros internos e mesma referência de nível.</small>
      </div>
    </div>
  </details>;
}

function Finding({data,onAction,hit,sources,tolerance,index,size,step}){
  const v=hit.vertical;
  const {point,crs}=surveyPoint(data,hit);
  const occurrence=occurrenceFor(data,hit,sources,tolerance);
  return <section className="pc-detail">
    <div className="pc-row">
      <div aria-live="polite"><h3>{formatNumber(index+1)} · {kindLabel(hit)}</h3>
        <small>{point?'E '+meters(point[0])+' · N '+meters(point[1])+' · '+crs:'Desenho sem coordenadas métricas'}</small>
      </div>
      <div className="pc-pages">
        <button aria-label="Ponto anterior" disabled={!index} onClick={()=>step(index-1)}><ChevronLeft size={18}/></button>
        <button aria-label="Próximo ponto" disabled={index+1>=size} onClick={()=>step(index+1)}><ChevronRight size={18}/></button>
      </div>
    </div>
    <div className="pc-objects">{[hit.a,hit.b].map((item,i)=><div key={item.fileId}>
      <strong><i className={'pc-file pc-'+i}>{i?'B':'A'}</i>{objectLabel(item)}</strong>
      <span>{sourceLabel(sources[i])}</span><span>{item.layer}{v?' · Fundo '+meters(i?v.zB:v.zA):''}</span>
      {!!item.areas.length&&<b>{item.areas.map(areaLabel).join(' · ')}</b>}
    </div>)}</div>
    <div className="pc-row">
      <div className={'pc-hint pc-'+status(hit)}><b>{labels[status(hit)]}</b>
        <span>{hit.kind==='near'&&'Separação horizontal de '+meters(hit.distance)+'. O marcador indica o ponto médio. '}
          {v?'Folga estimada de '+meters(v.clearance)+' entre faces externas. Confira as cotas interpoladas, os diâmetros e a referência de nível.':
            'Sem dados suficientes para calcular a folga vertical. Confira o alinhamento e as cotas antes de executar.'}</span>
      </div>
      {occurrence?<button className="btn primary" onClick={()=>onAction(occurrence)}>
        <ClipboardPlus size={16}/>Criar ocorrência</button>:<small>Confira a referência métrica para registrar o ponto.</small>}
    </div>
    <PipeComparison hit={hit}/>
    <Prerequisite key={hit.id} {...{hit,data,sources,onAction}}/>
  </section>;
}

function Results({catalog,query,data,onAction}){
  const [filter,show]=useState('all'),[selected,pick]=useState(''),[relation,setRelation]=useState('');
  const report=useMemo(()=>projectClashes(catalog,query),[catalog,query]);
  const {hits,truncated}=report;
  const {sources,items}=useMemo(()=>{
    const sources=[query.fileA,query.fileB].map(id=>catalog.sources.find(s=>s.fileId===id));
    const items=sources.map((source,i)=>{
      const layer=i?query.layerB:query.layerA;
      return layer?source.items.filter(item=>item.layer===layer):source.items;
    });
    return {sources,items};
  },[catalog,query]);
  const relations=Object.keys(kinds).map(key=>[key,hits.filter(h=>h.kind===key).length]).filter(([,n])=>n);
  const subset=useMemo(()=>relation?hits.filter(h=>h.kind===relation):hits,[hits,relation]);
  const counts={all:subset.length,plan:0,gap:0,risk:0};
  for(const hit of subset)counts[status(hit)]++;
  const list=useMemo(()=>filter==='all'?subset:subset.filter(h=>status(h)===filter),[subset,filter]);
  const rows=useRef(null);
  const index=Math.max(0,list.findIndex(h=>h.id===selected)),active=list[index];
  const page=Math.floor(index/pageSize),offset=page*pageSize;
  useLayoutEffect(()=>{
    const box=rows.current,selected=box.children[index-offset];
    if(!selected)return;
    const y=selected.getBoundingClientRect().top-box.getBoundingClientRect().top;
    if(y<0)box.scrollTop+=y;
    else if(y+selected.offsetHeight>box.clientHeight)box.scrollTop+=y+selected.offsetHeight-box.clientHeight;
  },[active,index,offset]);
  const choose=hit=>pick(hit.id);
  const step=n=>choose(list[n]);
  const filters=[['all','Todos'],['plan','Em planta'],['risk','Possível conflito'],['gap','Com folga']];
  return <>
    <div className="pc-row pc-summary">
      <div className="pc-chips" role="group" aria-label="Classificação dos pontos">
        {filters.map(([value,label])=><button key={value} disabled={!counts[value]} className={'pc-'+value}
          aria-pressed={filter===value} onClick={()=>{show(value);pick('');}}>
          {value!=='all'&&<i/>}{label} <b>{counts[value]}</b>
        </button>)}
      </div>
      {relations.length>1&&<select className="pc-relation" aria-label="Tipo de relação" value={relation}
        onChange={e=>{setRelation(e.target.value);show('all');pick('');}}>
        <option value="">Todas as relações ({hits.length})</option>
        {relations.map(([key,n])=><option key={key} value={key}>{kinds[key]} ({n})</option>)}
      </select>}
      <button className="btn secondary" disabled={!list.length} onClick={()=>
        download('interferencias-'+today()+'.csv',reviewCSV(data,list,sources,query.tolerance,truncated),'text/csv;charset=utf-8')}>
        <Download size={15}/>Exportar CSV</button>
    </div>
    {truncated&&<p className="pc-warning" role="alert">Análise parcial. O limite de processamento foi atingido. Restrinja as camadas e a tolerância para conferir os demais pontos.</p>}
    <div className="pc-work">
      <ClashPlan {...{items,sources,active,choose}} hits={list} metersPerUnit={catalog.metersPerUnit}/>
      <section className="pc-list">
        <div className="pc-row">
          <b aria-live="polite">{list.length} {list.length===1?'ponto':'pontos'} {truncated?'· análise parcial':''}</b>
          {list.length>pageSize&&<div className="pc-pages">
            <button aria-label="Página anterior" disabled={!offset} onClick={()=>step(offset-pageSize)}><ChevronLeft size={16}/></button>
            <small>{page+1} / {Math.ceil(list.length/pageSize)}</small>
            <button aria-label="Próxima página" disabled={offset+pageSize>=list.length} onClick={()=>step(offset+pageSize)}><ChevronRight size={16}/></button>
          </div>}
        </div>
        <div className="pc-scroll" ref={rows} key={page+'-'+filter+'-'+relation}>
          {list.slice(offset,offset+pageSize).map((hit,i)=><button key={hit.id} className={'pc-point pc-'+status(hit)}
            aria-pressed={active===hit} onClick={()=>choose(hit)}>
            <i>{formatNumber(offset+i+1)}</i>
            <span><b>{kindLabel(hit)}</b>
              <span>{hit.a.layer} × {hit.b.layer}</span>
              <span className="pc-ids" title={objectLabel(hit.a)+' × '+objectLabel(hit.b)}>{hit.a.objectId} × {hit.b.objectId}</span>
              <small>{hit.vertical?labels[status(hit)]+' · '+meters(hit.vertical.clearance):
                hit.kind==='near'?meters(hit.distance)+' em planta':labels.plan}</small></span>
          </button>)}
          {!list.length&&<p role="status">{truncated?'Nenhum ponto na parte analisada.':
            'Nenhum ponto identificado com estes filtros. Confira o alinhamento dos projetos, as camadas e a tolerância.'}</p>}
        </div>
      </section>
    </div>
    {active&&<Finding {...{data,onAction,sources,index,step}} hit={active} size={list.length} tolerance={query.tolerance}/>}
  </>;
}

function InputPair({letter,i,value,sources,change}){
  const source=sources.find(s=>s.fileId===value.id);
  return <div className="pc-pair">
    <label><span><i className={'pc-file pc-'+i}>{letter}</i>Projeto {letter}</span>
      <select aria-label={'Projeto '+letter} title={sourceLabel(source)} value={value.id}
        onChange={e=>change({id:e.target.value,layer:''})}>
        {sources.map(s=><option value={s.fileId} key={s.fileId}>{sourceLabel(s)}</option>)}
      </select>
    </label>
    <label><span>Camada {letter}</span>
      <select aria-label={'Camada '+letter} value={value.layer} onChange={e=>change({...value,layer:e.target.value})}>
        <option value="">Todas as camadas ({source.items.length})</option>
        {source.layers.map(l=><option key={l.name} value={l.name}>{l.name} ({l.count})</option>)}
      </select>
    </label>
  </div>;
}

function Compare({catalog,data,onAction,initial}){
  const {sources,metersPerUnit}=catalog;
  const [pair,setPair]=useState(()=>{
    const a=sources.find(s=>s.fileId===initial?.fileId)||sources.find(s=>s.discipline==='drenagem')||sources[0];
    const others=sources.filter(s=>s!==a);
    const b=others.find(s=>s.fileId===initial?.otherFileId)||others.find(s=>s.discipline==='agua'&&a.discipline!=='agua')||
      others.find(s=>s.discipline!==a.discipline)||others[0];
    return [a,b].map(s=>({id:s.fileId,layer:''}));
  });
  const [raw,enter]=useState('0');
  const tolerance=metersPerUnit?Number(raw.replace(',','.')):0;
  const valid=!metersPerUnit||(/^\d+(?:[.,]\d*)?$/.test(raw)&&tolerance>=0&&tolerance<=50);
  const query=useMemo(()=>({fileA:pair[0].id,fileB:pair[1].id,layerA:pair[0].layer,layerB:pair[1].layer,tolerance}),[pair,tolerance]);
  return <>
    <div className="pc-filters">
      {pair.map((value,i)=><InputPair key={i} {...{sources,i,value}} letter={i?'B':'A'}
        change={next=>setPair(next.id===pair[1-i].id?[pair[1],pair[0]]:pair.map((item,k)=>k===i?next:item))}/>)}
      <label className="pc-distance"><span>Tolerância (m)</span>
        <input inputMode="decimal" disabled={!metersPerUnit} value={raw} aria-label="Tolerância horizontal (m)"
          aria-invalid={!valid} onChange={e=>enter(e.target.value.trim())}/>
        <small>{metersPerUnit?'Distância em planta de 0 a 50 m.':'Sem escala. Só sobreposição em planta.'}</small>
      </label>
    </div>
    {valid?<Results key={JSON.stringify(query)} {...{catalog,query,data,onAction}}/>:
      <p className="pc-warning" role="alert">Informe uma tolerância horizontal de 0 a 50 m.</p>}
  </>;
}

export default function ProjectClashes({data,onAction,initial}){
  const catalog=useMemo(()=>clashCatalog(data),[data]);
  const key=JSON.stringify([catalog.sources.map(s=>[s.fileId,s.revision]),initial?.fileId,initial?.otherFileId]);
  return <div className="pc-review">
    {catalog.sources.length<2?<div className="pc-empty">
      <Layers3 size={24}/><h3>Compare dois projetos da obra</h3>
      <p>Anexe dois desenhos com geometria na mesma referência. Confira as unidades e o alinhamento na planta.</p>
      <button className="btn primary" onClick={()=>onAction({type:'projects'})}>Projetos e arquivos</button>
    </div>:<>
      <Compare key={key} {...{catalog,data,onAction,initial}}/>
      <p className="pc-note"><MapPin size={16}/>Cada ponto é uma indicação para revisão. Um cruzamento pode ser uma conexão prevista. Confirme cotas, dimensões externas e folgas de projeto.</p>
    </>}
  </div>;
}
