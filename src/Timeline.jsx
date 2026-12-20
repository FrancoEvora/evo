import React,{memo,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Crosshair,FastForward,LocateFixed,Map as PlanIcon,Minus,Pause,Play,Plus,RotateCcw,TriangleAlert,Wallet} from 'lucide-react';
import {exactMoney,quantityText,today} from './model.js';
import {shiftDay,dayCount} from './schedule.js';
import {buildTimeline,timelineFrame} from './timeline.js';
import {anchorOf,frameShapes,nearestSections,placeCodes,zoomAt} from './sectionMap.js';
import {sectionPath} from './SectionLayer.jsx';
import './timeline.css';

const dateBR=day=>day?.split('-').reverse().join('/')||'Sem data';
const valueBR=n=>n==null?'—':exactMoney(n);
const pct=n=>n==null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:1})+'%';
const qty=(row,n)=>n==null?'—':quantityText(n)+' '+row.unit;
const clamp=(v,min,max)=>v<min?min:v>max?max:v;
const codeName=r=>[r.code,r.name,r.service!==r.name&&r.service].filter(Boolean).join(' · ');
const swatches={
  done:['#008267','Concluído'],active:['#2873b2','Em execução'],blocked:['#bb4345','Bloqueado'],
  late:['#bb6b0c','Em atraso'],future:['#889ba9','A iniciar'],unscheduled:['#736394','Sem data']
};
const modes={compare:'Comparar',planned:'Previsto',actual:'Executado'};
const legend={
  compare:['done','active','blocked','late','future','unscheduled'],
  planned:['done','active','future','unscheduled'],actual:['done','active','future']
};
function stateOf(row,mode){
  if(mode==='compare')return row.state;
  if(mode==='planned'&&!row.scheduled)return 'unscheduled';
  const value=mode==='planned'?row.plannedPct:row.actualPct;
  return value>=100?'done':value>0?'active':'future';
}
function counter(row,mode){
  if(row.review||!row.sectionId)return row.code;
  return row.code+' · '+pct(mode==='planned'?row.plannedPct:row.actualPct);
}
const staticPath=(items,close=false)=>items.filter(o=>o.points?.length&&!o.source?.supersededBy).map(o=>sectionPath({points:o.points,area:close||o.closed})).join('');
// Collapse the passive CAD outlines into three paths. They never receive hits or alter the schedule.
const Reference=memo(function Reference({data}){
  const streets='M145 220H900V600H145ZM500 220V600M145 410H500M145 600V700';
  return <g pointerEvents="none">
    {data.demo&&<>
      <path d="M50 130Q50 60 120 60H1060Q1150 60 1150 140V615Q1150 725 1000 725H150Q50 725 50 640Z" fill="#e5efe7" stroke="#c4d5c6"/>
      <path d="M978 359C1040 335 1100 368 1088 431C1068 500 1100 559 1033 593C971 624 920 583 938 528C958 469 919 395 978 359Z" fill="#b4dce3"/>
      <rect x="560" y="280" width="270" height="160" rx="56" fill="#bdd9bf"/>
      <path d="M580 360H810M695 294V425" stroke="#e9efde" strokeWidth="10"/>
      <path d={streets} stroke="white" strokeWidth="50" fill="none" strokeLinejoin="round"/>
      <path d={streets} stroke="#ccd8df" strokeWidth="32" fill="none" strokeLinejoin="round"/>
    </>}
    <path d={staticPath(data.lots||[],true)} stroke="#c1d1ca" fill="#f9fbf5" fillOpacity=".9" vectorEffect="non-scaling-stroke" strokeWidth=".85"/>
    <path d={staticPath(data.cadDetails||[])} stroke="#ccd5db" fill="none" strokeWidth=".85" vectorEffect="non-scaling-stroke"/>
    <path d={staticPath(data.roads||[])} stroke="#adbfc9" fill="none" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
  </g>;
});

const initialView={zoom:1,pan:{x:0,y:0}};
function Scene({data,rows,active,choose,mode,day}){
  const node=useRef(),pointers=useRef(new Map()),gesture=useRef(null);
  const [size,resize]=useState({width:640,height:350}),[manual,set]=useState(null);
  useLayoutEffect(()=>{
    const svg=node.current;
    const measure=()=>{if(svg.clientWidth&&svg.clientHeight)resize({width:svg.clientWidth,height:svg.clientHeight});};
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(svg);
    return ()=>observer.disconnect();
  },[]);
  const items=useMemo(()=>rows.filter(r=>r.shapes?.length).map(r=>({...r,anchor:anchorOf(r.shapes)})).filter(r=>r.anchor),[rows]);
  const fit=frameShapes(items.flatMap(i=>i.shapes),size)||initialView;
  const {zoom,pan}=manual||fit;
  const ratio=Math.min(size.width/1200,size.height/800),scale=ratio*zoom;
  const badges=placeCodes(items.map(item=>({...item,code:counter(item,mode)})),active?.id,size,zoom,pan);
  const ordered=items.filter(r=>r.id!==active?.id);
  if(active?.shapes?.length)ordered.push(active);
  function zoomBy(k){
    const next=clamp(zoom*k,fit.zoom*.4,Math.max(64,fit.zoom*2));
    set({zoom:next,pan:zoomAt(zoom,pan,next)});
  }
  function pointer(e){
    const b=node.current.getBoundingClientRect();
    return [600+(e.clientX-b.left-size.width/2)/ratio,400+(e.clientY-b.top-size.height/2)/ratio];
  }
  function pinch(){
    const [[ax,ay],[bx,by]]=pointers.current.values();
    return {x:(ax+bx)/2,y:(ay+by)/2,d:Math.max(.01,Math.hypot(ax-bx,ay-by))};
  }
  const down=e=>{
    if(e.button!==0)return;
    const [x,y]=pointer(e);
    node.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId,[x,y]);
    gesture.current=pointers.current.size>1?{pan,zoom,start:pinch()}:
      {pan,zoom,x,y,badge:e.target.closest('[data-badge]')?.dataset.badge,area:e.target.dataset.area};
  };
  const move=e=>{
    const g=gesture.current;
    if(!g||!pointers.current.has(e.pointerId))return;
    const [x,y]=pointer(e);
    pointers.current.set(e.pointerId,[x,y]);
    if(g.start){
      const p=pinch(),next=clamp(g.zoom*p.d/g.start.d,fit.zoom*.4,Math.max(64,fit.zoom*2));
      const center=zoomAt(g.zoom,g.pan,next,g.start.x,g.start.y);
      set({zoom:next,pan:{x:center.x+p.x-g.start.x,y:center.y+p.y-g.start.y}});
    }else if(g.moved||Math.hypot(x-g.x,y-g.y)*ratio>5){
      g.moved=true;
      set({zoom:g.zoom,pan:{x:g.pan.x+x-g.x,y:g.pan.y+y-g.y}});
    }
  };
  const up=e=>{
    const g=gesture.current;
    pointers.current.delete(e.pointerId);
    gesture.current=null;
    if(!g||g.start||g.moved||e.type==='pointercancel')return;
    if(g.badge){choose(g.badge);return;}
    const hits=nearestSections(items,[(g.x-pan.x)/zoom,(g.y-pan.y)/zoom],scale,13);
    // Repeated taps cycle through overlapping work on the same alignment.
    const next=hits.length?hits[(hits.indexOf(active?.id)+1)%hits.length]:g.area;
    if(next)choose(next);
  };
  return <>
    <div className="tl-scene">
    <svg ref={node} className="tl-svg" role="group" aria-label="Planta da simulação" viewBox="0 0 1200 800"
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <g transform={'translate('+pan.x+' '+pan.y+') scale('+zoom+')'}>
        <Reference data={data}/>
        {ordered.map(row=>{
          const key=stateOf(row,mode),color=swatches[key][0],selected=row.id===active?.id;
          return <g key={row.id} strokeLinecap="round" strokeLinejoin="round">
            <title>{codeName(row)+' · '+swatches[key][1]}</title>
            {row.shapes.map((shape,i)=>{
              const d=sectionPath(shape),w=shape.points.length===1?9:selected?5:3;
              return <g key={i}>
                <path d={d} vectorEffect="non-scaling-stroke" fill="none" stroke="#fff" strokeWidth={w+2}/>
                <path d={d} data-area={shape.area?row.id:undefined} vectorEffect="non-scaling-stroke"
                  fill={shape.area?color:'none'} fillOpacity={selected?.34:.19} stroke={color} strokeWidth={w}
                  strokeDasharray={key==='future'&&shape.points.length>1?'5 6':undefined}/>
              </g>;
            })}
          </g>;
        })}
        {badges.map(b=><g key={b.id} data-badge={b.id} transform={'translate('+b.anchor.x+' '+b.anchor.y+') scale('+1/scale+')'}>
          <line x2={b.dx} y2={b.dy} stroke="#5a7286"/>
          <rect x={b.dx-b.w/2} y={b.dy-b.h/2-1} width={b.w} height={b.h+2} rx="5" stroke={b.active?'#fff':'#bed0d8'} fill={b.active?'#112738':'#fff'}/>
          <text x={b.dx} y={b.dy+4} fontSize="11" fontWeight="670" textAnchor="middle" fill={b.active?'white':'#1b3c4c'}>{b.text}</text>
        </g>)}
      </g>
    </svg>
    {!items.length&&<span className="tl-nomap">Sem geometria visível nesta seleção</span>}
    </div>
    <div className="tl-tools">
      <b>{dateBR(day)}</b>
      {!!items.length&&<>
      <button aria-label="Ampliar planta" onClick={()=>zoomBy(1.5)}><Plus/></button>
      <button aria-label="Reduzir planta" onClick={()=>zoomBy(1/1.5)}><Minus/></button>
      <button aria-label="Localizar seleção" title="Localizar seleção" disabled={!active?.shapes.length} onClick={()=>set(frameShapes(active.shapes,size,true))}><Crosshair/></button>
      <button aria-label="Enquadrar trechos" title="Enquadrar trechos" onClick={()=>set(null)}><LocateFixed/></button>
      </>}
    </div>
  </>;
}

function Player({model,day,setDay,playing,play}){
  const [speed,setSpeed]=useState(1);
  const start=model.start>'0001-01-01'?shiftDay(model.start,-1):model.start,end=model.end;
  const days=dayCount(start,end)-1;
  const advance=Math.max(1,Math.ceil(days/100));
  const run=()=>{
    if(day>=end)setDay(start);
    play(!playing);
  };
  useEffect(()=>{
    if(!playing)return;
    if(day>=end){play(false);return;}
    // Long works run in larger steps but never skip a start, delivery or measurement.
    const step=Math.min(advance,dayCount(day,end)-1);
    const next=step>1?model.dates.find(d=>d>day):null;
    const timer=setTimeout(()=>setDay(clamp(shiftDay(day,step),day,next||end)),700/speed);
    return ()=>clearTimeout(timer);
  },[model,day,playing,end,advance,speed,setDay,play]);
  const jump=to=>{play(false);setDay(clamp(to,start,end));};
  const now=today();
  return <div className="tl-player">
    <div className="tl-buttons">
      <button aria-label="Voltar ao início da simulação" title="Voltar ao início" onClick={()=>jump(start)}><RotateCcw/></button>
      <button aria-label="Dia anterior" disabled={day<=start} onClick={()=>jump(shiftDay(day,-1))}><ChevronLeft/></button>
      <button className="tl-play" disabled={!days} onClick={run} aria-label={playing?'Pausar simulação':'Reproduzir simulação'} title={playing?'Pausar simulação':'Reproduzir simulação'}>
        {playing?<Pause fill="currentColor"/>:<Play fill="currentColor"/>}
      </button>
      <button aria-label="Próximo dia" disabled={day>=end} onClick={()=>jump(shiftDay(day,1))}><ChevronRight/></button>
      <button title="Velocidade da simulação" aria-label={'Velocidade da simulação · '+speed+'×'} onClick={()=>setSpeed(speed===4?1:speed*2)}><FastForward/>{speed}×</button>
    </div>
    <div className="tl-slider">
      <input type="range" aria-label="Linha do tempo" min={0} step={1} max={days} value={dayCount(start,day)-1}
        aria-valuetext={dateBR(day)} onChange={e=>jump(shiftDay(start,Number(e.target.value)))}/>
      <small><span>{dateBR(start)}</span><span>{dateBR(end)}</span></small>
    </div>
    <div className="tl-date">
      <label className="tl-date-field"><input type="date" lang="pt-BR" key={day} aria-label="Data da simulação" defaultValue={day} min={start} max={end}
        onFocus={()=>play(false)} onChange={e=>{if(e.target.value&&e.target.validity.valid)jump(e.target.value);}}
        onBlur={e=>{if(!e.target.validity.valid||!e.target.value)e.target.value=day;}}/><span aria-hidden="true">{dateBR(day)}</span></label>
      {now>=start&&now<=end&&<button onClick={()=>jump(now)}>Hoje</button>}
    </div>
  </div>;
}
function Details({row,day,onAction}){
  const r=row,context={areaId:r.areaId,sectionId:r.sectionId};
  const service=r.service&&r.service!==r.name?r.service:r.discipline;
  const hasGoal=!r.review&&r.sectionId;
  return <div className="tl-details">
    <h3><span>{r.code}</span> {r.name}</h3>
    <p>{[service,r.street].filter(Boolean).join(' · ')}</p>
    {r.source&&<small>{r.source}</small>}
    <div className="tl-time">
      <span><i style={{background:swatches[r.state][0]}}/>{r.status}</span>
      <span>{r.scheduled?(r.start===r.end?dateBR(r.end):dateBR(r.start)+' – '+dateBR(r.end)):'Sem programação'}</span>
    </div>
    {r.reasons.map((reason,i)=><p key={i} className="tl-alert"><TriangleAlert size={15}/>{reason}</p>)}
    {r.shapes.some(s=>s.estimated)&&<p className="tl-alert">Eixo estimado entre bordas.</p>}
    {!r.shapes.length&&<p className="tl-alert">Confira a geometria em Quantitativos.</p>}
    {r.behind&&!r.late&&!r.blocked&&<p className="tl-alert">Abaixo do avanço previsto para a data.</p>}
    {hasGoal?<div className="tl-measures">
      <div><span>Meta</span><strong>{qty(r,r.target)}</strong></div>
      <div><span>Previsto</span><strong>{r.scheduled?qty(r,r.planned)+' · '+pct(r.plannedPct):'Sem data'}</strong></div>
      <div><span>Aprovado</span><strong>{qty(r,r.approved)} · {pct(r.actualPct)}</strong></div>
      {r.pending>0&&<div><span>A conferir</span><strong>{qty(r,r.pending)}</strong></div>}
      {r.sharedBudget?<small>Orçamento compartilhado no trecho.</small>:
      <div><span>Valor executado</span><strong>{valueBR(r.earnedCost)}</strong></div>}
    </div>:<p>{r.review?'Meta em revisão.':'Trecho sem serviço vinculado.'}</p>}
    <div className="tl-links">
      <button onClick={()=>onAction({type:'schedule',...context,day})}><CalendarDays/>Cronograma</button>
      <button onClick={()=>onAction({type:'budget',...context})}><Wallet/>Orçar</button>
      <button onClick={()=>onAction({type:'areaMap',id:r.areaId})}><PlanIcon/>Planta</button>
    </div>
  </div>;
}
function Summary({summary:s,flag}){
  const bars=[['Previsto · média por serviço',s.plannedPct],['Aprovado · média por serviço',s.actualPct]];
  return <div className="tl-summary">
    <div className="tl-pair">
      {bars.map(([key,value])=><div key={key}><span>{key}</span>
        <b>{s.meanCount?pct(value):'—'}</b>
        <div className="tl-bar"><i style={{width:clamp(value,0,100)+'%'}}/></div>
      </div>)}
    </div>
    <div><span>Valor previsto{s.partial?' · parcial':''}</span><strong>{valueBR(s.plannedCost)}</strong></div>
    <div><span>Executado estimado{s.partial?' · parcial':''}</span><strong>{valueBR(s.earnedCost)}</strong></div>
    <div className="tl-count">
      <span><b>{s.done}</b> {s.done===1?'concluído':'concluídos'}</span>
      <button title="Selecionar próximo atraso" disabled={!s.late} onClick={()=>flag('late')}><b>{s.late}</b> em atraso sem bloqueio</button>
      <button title="Selecionar próximo bloqueio" disabled={!s.blocked} onClick={()=>flag('blocked')}><b>{s.blocked}</b> {s.blocked===1?'bloqueado':'bloqueados'}</button>
    </div>
  </div>;
}

export default function Timeline({data,onAction,initial}){
  const model=useMemo(()=>buildTimeline(data),[data]);
  const [date,setDay]=useState(initial?.day||today()),[playing,play]=useState(false);
  const day=clamp(date,model.start>'0001-01-01'?shiftDay(model.start,-1):model.start,model.end);
  const [discipline,filter]=useState(()=>model.disciplines.includes(initial?.discipline)?initial.discipline:'');
  const [fileId,source]=useState(()=>model.drawings.some(d=>d.id===initial?.fileId)?initial.fileId:'');
  const [mode,show]=useState('compare'),[selection,select]=useState(typeof initial==='string'?initial:initial?.sectionId||initial?.areaId);
  const frame=useMemo(()=>timelineFrame(model,day,{discipline,fileId}),[model,day,discipline,fileId]);
  const {rows,summary}=frame;
  const active=rows.find(r=>r.id===selection)||rows.find(r=>r.sectionId===selection||r.areaId===selection)||rows[0];
  const current=useRef(),list=useRef();
  const choose=id=>{play(false);select(id);};
  useLayoutEffect(()=>{
    const item=current.current,node=list.current;
    if(!item||!node)return;
    const top=item.getBoundingClientRect().top-node.getBoundingClientRect().top;
    if(top<0||top+item.offsetHeight>node.clientHeight)node.scrollTop+=top;
  },[active?.id,discipline,fileId]);
  function flag(key){
    const options=rows.filter(r=>r[key]);
    if(options.length)choose(options[(options.indexOf(active)+1)%options.length].id);
  }
  const filtered=discipline||fileId;
  if(!rows.length&&!filtered)return <section className="tl-empty">
    <CalendarDays size={30}/><h2>Comece pelos trechos</h2>
    <p>Selecione objetos em Quantitativos e defina as datas no cronograma para simular a execução.</p>
    <button className="btn primary" onClick={()=>onAction({type:'define'})}>Definir trecho</button>
  </section>;
  return <section className="tl-root" aria-label="Simulação do cronograma">
    <div className="tl-heading">
      <div className="tl-switch">{Object.entries(modes).map(([k,label])=>
        <button key={k} aria-pressed={mode===k} onClick={()=>show(k)}>{label}</button>)}</div>
      <div className="tl-filters">
        <select aria-label="Disciplina da simulação" value={discipline} onChange={e=>{play(false);filter(e.target.value);}}>
          <option value="">Todas as disciplinas</option>{model.disciplines.map(d=><option key={d}>{d}</option>)}
        </select>
        {model.drawings.length>1&&<select aria-label="Projeto da simulação" value={fileId} onChange={e=>{play(false);source(e.target.value);}}>
          <option value="">Todos os projetos</option>{model.drawings.map(d=><option key={d.id} value={d.id}>{d.label}</option>)}
        </select>}
      </div>
    </div>
    {!active?<div className="tl-empty"><h3>Sem trechos nesta combinação</h3>
      <button className="btn secondary" onClick={()=>{source('');filter('');}}>Limpar filtros</button></div>:
    <>
      <div className="tl-panel">
        <Player {...{model,day,setDay,playing,play}}/>
        <Summary summary={summary} flag={flag}/>
      </div>
      {!summary.scheduled&&<p className="tl-alert">Sem datas previstas neste filtro. Defina as datas no cronograma para comparar com o executado.</p>}
      <div className="tl-grid">
        <div className="tl-map tl-panel">
          <Scene key={JSON.stringify([discipline,fileId])} {...{data,rows,active,choose,mode,day}}/>
          <div className="tl-legend">{legend[mode].map(k=><span key={k}><i style={{background:swatches[k][0]}}/>{swatches[k][1]}</span>)}</div>
        </div>
        <div className="tl-panel tl-side">
          <Details row={active} day={day} onAction={onAction}/>
          <div className="tl-list-head"><h3>Sequência de execução</h3><span>{summary.areas} {summary.areas===1?'trecho':'trechos'}</span></div>
          <div className="tl-rows" ref={list}>
            {rows.map(r=>{
              const key=stateOf(r,mode),selected=r===active;
              return <button key={r.id} ref={selected?current:null} onClick={()=>choose(r.id)} aria-pressed={selected}>
                <i style={{background:swatches[key][0]}}/>
                <span><b>{r.code} · {r.name}</b><small>{[r.service!==r.name&&r.service||r.discipline,mode==='compare'?r.status:swatches[key][1]].filter(Boolean).join(' · ')}</small></span>
                <strong>{r.review||!r.sectionId?'—':pct(mode==='planned'?r.plannedPct:r.actualPct)}</strong>
              </button>;
            })}
          </div>
        </div>
      </div>
      <details className="tl-notes">
        <summary>Como ler a simulação</summary>
        <p>O mapa mostra o estado de cada serviço no fim do dia, conforme o plano atual. Dias futuros comparam as metas com as medições disponíveis até hoje. Em Comparar, os percentuais mostram a execução aprovada. Toque de novo em um traçado para alternar serviços sobrepostos.</p>
        <p>As metas com início e entrega são distribuídas em dias corridos. Uma data simples marca a entrega integral. As medições aprovadas contam pela data de execução. O avanço médio considera os percentuais dos serviços com meta conferida.</p>
        <p>Os valores usam a parcela prevista ou aprovada do orçamento. Despesas e pagamentos ficam em Custos. O valor parcial pode excluir itens sem preço ou trechos com orçamento compartilhado fora do filtro.</p>
      </details>
    </>}
  </section>;
}
