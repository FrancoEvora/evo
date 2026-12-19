import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Copy,Download,Flag,GitBranch,Minus,Pencil,Plus,RotateCcw,Save,Trash2,TriangleAlert,X} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {uid,exactMoney,quantityText,today,download} from './model.js';
import {dayCount} from './schedule.js';
import {buildVdcPlan,validateScenarios} from './vdcPlan.js';
import {displayDate as date,activityLabel as label,normalizeScenario,changeOverride,axisFor,ganttCSV} from './vdcScenarioTools.js';
import './vdcScenarios.css';

const currency=n=>Number.isFinite(n)?exactMoney(n):'—';
const days=n=>n+' '+(n===1?'dia':'dias');
const qty=n=>Number.isFinite(n)?quantityText(n):'—';
const originalName='Plano vigente';
const value=(object,key)=>object&&Object.hasOwn(object,key)?object[key]:undefined;
const detail=row=>row.service||row.discipline||'Trecho';
const blank=[];
const stateOf=row=>row.completed?'Concluído':row.critical?'Crítico':row.float>0?days(row.float)+' de folga':'Programado';
const deltaDays=(base,end)=>base&&end?dayCount(base,end)-1:null;
function changeText(n,format){
  if(!Number.isFinite(n))return '—';
  return n===0?'Sem alteração':(n>0?'+ ':'− ')+format(Math.abs(n));
}

function Comparison({data,scenarios,scenarioId,onScenario,plan,planError}){
  const options=useMemo(()=>[undefined,...scenarios].map(option=>{
    const id=option?.id||'',name=option?.name||originalName;
    if(id===scenarioId)return {id,name,plan,error:planError};
    try{return {id,name,plan:buildVdcPlan(data,option)};}
    catch(e){return {id,name,error:e.message};}
  }),[data,scenarios,scenarioId,plan,planError]);
  const base=options[0].error?null:options[0].plan;
  const max=Math.max(1,...options.map(s=>s.plan?.duration||0));
  return <div className="vs-box vs-options">
    <div className="vs-compare-heading"><span>Alternativa</span><span>Prazo corrido</span><span>Entrega</span><span>Custo estimado</span></div>
    {options.map(o=>{
      const p=o.plan,active=o.id===scenarioId;
      return <button className="vs-compare" key={o.id} aria-pressed={active} onClick={()=>onScenario(o.id)}>
        <span><i/>{o.name}</span>
        {o.error?<small className="vs-warning">{o.error}</small>:<>
          <span>{days(p.duration)}<span className="vs-meter"><i style={{width:100*p.duration/max+'%'}}/></span></span>
          <span>{date(p.end)}<small>{o.id?changeText(deltaDays(base?.end,p.end),days):'Referência'}</small></span>
          <span>{currency(p.cost)}<small>{p.partial?'Orçamento parcial':o.id&&base&&!base.partial?changeText(Math.round((p.cost-base.cost)*100)/100,currency):'Total previsto'}</small></span>
        </>}
      </button>;
    })}
  </div>;
}

function Summary({plan,baseline}){
  return <div className="vs-summary">
    <div><span>Entrega calculada</span><b>{date(plan.end)}</b><small>{days(plan.duration)} · início em {date(plan.start)}</small></div>
    <div><span>{plan.partial?'Custo parcial':'Custo estimado'}</span><b>{currency(plan.cost)}</b><small>Restante de {currency(plan.remainingCost)}</small></div>
    <div><span>Pico de equipes</span><b>{plan.peakCrews}</b><small>{currency(plan.idleCost)} de espera</small></div>
    <div><span>Atividades críticas</span><b>{plan.criticalIds?.length||0}</b><small>{plan.conflicts?plan.conflicts+(plan.conflicts===1?' conflito de responsável':' conflitos de responsável'):'Sem sobreposição de responsável'}</small></div>
    {baseline&&<div className="vs-vs-base"><Flag size={15}/>Linha de base · {baseline.name} · entrega {date(baseline.end)} · diferença de prazo {changeText(deltaDays(baseline.end,plan.end),days)}
      {!plan.partial&&!baseline.partial&&' · diferença de custo '+changeText(Math.round((plan.cost-baseline.cost)*100)/100,currency)}</div>}
  </div>;
}

function Gantt({plan,current,choose,editing,changed}){
  const [zoom,scale]=useState(1),[onlyCritical,restrict]=useState(false);
  const rows=onlyCritical?plan.rows.filter(r=>r.critical):plan.rows;
  const axis=axisFor(plan.rows.filter(r=>!r.completed),plan.start,plan.end,zoom);
  const ref=useRef(null);
  const positions=new Map(rows.map((r,i)=>[r.id,i]));
  const links=[];
  const xStart=r=>Math.max(0,axis.offset(r.start));
  const xEnd=r=>Math.min(100,xStart(r)+(r.duration||0)*100/axis.days);
  if(axis)for(const [i,row] of rows.entries()){
    for(const id of row.predecessors){
      const index=positions.get(id),source=rows[index];
      if(!source||row.completed||source.completed)continue;
      const critical=source.critical&&row.critical&&dayCount(source.end,row.start)===2;
      if(row!==current&&source!==current&&(!critical||rows.length>60))continue;
      const start=xEnd(source)*10,end=xStart(row)*10,y0=index*48+24,y1=i*48+24;
      // A zero-lag successor starts at the exact x coordinate where its predecessor ends.
      const bend=y1>y0?y0+22:y0-22;
      links.push(<path key={id+'_'+row.id} d={'M'+start+' '+y0+' V'+bend+' H'+(end-6)+' V'+y1+' H'+end}
        stroke={critical?'#bd4d3e':'#59819a'} fill="none" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>);
    }
  }
  function resize(next){
    const el=ref.current,old=el?.scrollLeft||0;
    scale(next);
    requestAnimationFrame(()=>{if(el)el.scrollLeft=old*next/zoom;});
  }
  useEffect(()=>{
    const el=ref.current;
    if(!el||!current||!positions.has(current.id))return;
    const top=positions.get(current.id)*48;
    if(top<el.scrollTop||top+88>el.scrollTop+el.clientHeight)el.scrollTop=Math.max(0,top-44);
  },[current?.id,onlyCritical]);
  return <section className="vs-box">
    <div className="vs-line vs-pad">
      <h3>Sequência de execução</h3>
      <div className="vs-controls">
        <button className="vs-chip" aria-pressed={onlyCritical} onClick={()=>restrict(!onlyCritical)}><GitBranch/>Só caminho crítico</button>
        <button aria-label="Diminuir escala" className="vs-chip" disabled={zoom===1} onClick={()=>resize(zoom/2)}><Minus/></button>
        <button aria-label="Ajustar cronograma" className="vs-chip" onClick={()=>resize(1)}>{zoom}×</button>
        <button aria-label="Ampliar escala" className="vs-chip" disabled={zoom===8} onClick={()=>resize(zoom*2)}><Plus/></button>
      </div>
    </div>
    {axis&&!!rows.length?<div className="vs-scroll" ref={ref} tabIndex={0} role="region" aria-label="Gráfico de Gantt">
      <div style={{width:'calc(var(--vs-label) + (100% - var(--vs-label)) * '+zoom+')',minWidth:'calc(var(--vs-label) + '+(zoom*305)+'px)'}}>
        <div className="vs-head"><strong>Trecho e serviço</strong><div>{axis.ticks.map(t=><span key={t.date} style={{left:t.at+'%'}}>{t.label}</span>)}</div></div>
        <div className="vs-tracks">
          <div className="vs-gridlines">
            {axis.ticks.map(t=><i key={t.date} style={{left:t.at+'%'}}/>)}
            {!!links.length&&<svg viewBox={'0 0 1000 '+(rows.length*48)} preserveAspectRatio="none" aria-hidden="true">{links}</svg>}
          </div>
          {rows.map(row=>{
            const x=xStart(row),w=xEnd(row)-x;
            return <button className="vs-task" key={row.id} aria-pressed={row===current} onClick={()=>choose(row.id)}
              title={label(row)+' · '+date(row.start)+' a '+date(row.end)+' · '+stateOf(row)}>
              <span className="vs-task-name"><b>{changed.has(row.id)?'● ':''}{row.code} · {row.name}</b><small>{detail(row)} · {row.completed?'Concluído':days(row.duration)+' · '+stateOf(row)}</small></span>
              <span className="vs-task-dates">
                {row.completed?<span className="vs-finished">✓ Concluído · {date(row.end)}</span>:<>
                  {row.float>0&&<span className="vs-float" style={{left:(x+w)+'%',width:Math.min(100-x-w,100*row.float/axis.days)+'%'}}/>}
                  <span className={'vs-segment'+(row.critical?' critical':'')} style={{left:x+'%',width:w+'%'}}>
                    {w>18&&<b>{days(row.duration)}</b>}
                  </span>
                </>}
              </span>
            </button>;
          })}
        </div>
      </div>
    </div>:<p className="vs-pad">Nenhuma atividade neste filtro.</p>}
    <div className="vs-legend"><span><i/>Caminho crítico</span><span><i/>Com folga</span><span><i/>Folga total</span><small>{editing?'Selecione uma atividade para ajustar as premissas.':'Toque em uma linha para ver os vínculos e as datas.'}</small></div>
  </section>;
}

function Related({text,ids,byId,choose}){
  const rows=ids.map(id=>byId.get(id)).filter(Boolean);
  return <div className="vs-related"><b>{text}</b>
    {!rows.length?<span>Nenhuma</span>:rows.map(r=><button className="vs-chip" key={r.id} onClick={()=>choose(r.id)}>{r.code} · {detail(r)}</button>)}
  </div>;
}

function Activity({row,byId,choose}){
  return <div className="vs-read">
    <div className="vs-facts">
      <span>Início mais cedo<b>{date(row.earlyStart||row.start)}</b></span>
      <span>Fim mais cedo<b>{date(row.earlyEnd||row.end)}</b></span>
      <span>Início mais tarde<b>{date(row.lateStart)}</b></span>
      <span>Fim mais tarde<b>{date(row.lateEnd)}</b></span>
      <span>Folga total / livre<b>{row.completed?'—':days(row.float)+' / '+days(row.freeFloat)}</b></span>
      <span>Equipes<b>{row.crews}</b></span>
      <span>Ritmo por equipe<b>{qty(row.productivity)} {row.unit}/dia</b></span>
      <span>Custo {row.partial?'parcial':'total'}<b>{currency(row.cost)}</b></span>
    </div>
    <Related text="Anteriores" ids={row.predecessors} {...{byId,choose}}/>
    <Related text="Posteriores" ids={row.successors} {...{byId,choose}}/>
  </div>;
}

function Predecessors({rows,row,deltas,set}){
  const [query,search]=useState('');
  const selected=deltas.predecessors||row.predecessors;
  const available=new Set(rows.map(r=>r.id));
  const valid=selected.filter(id=>available.has(id));
  const matching=rows.filter(r=>r.id!==row.id&&[label(r),r.discipline].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="vs-before">
    <div className="vs-line"><h3>Concluir antes · {selected.length}</h3>
      <button disabled={!deltas.predecessors} className="text-button" onClick={()=>set({predecessors:undefined})}><RotateCcw size={15}/>Usar vínculos originais</button></div>
    {selected.length>valid.length&&<button className="vs-chip vs-red" onClick={()=>set({predecessors:valid})}>Remover vínculos ausentes ({selected.length-valid.length})</button>}
    <input placeholder="Buscar trecho ou atividade" type="search" aria-label="Buscar atividades anteriores" value={query} onChange={e=>search(e.target.value)}/>
    <div className="vs-checklist">
      {matching.map(r=><label key={r.id}><input type="checkbox" checked={selected.includes(r.id)} onChange={e=>set({predecessors:e.target.checked?[...selected,r.id]:selected.filter(x=>x!==r.id)})}/>
        <span>{label(r)}<small>{detail(r)} · {r.completed?'Concluído':date(r.end)}</small></span></label>)}
      {!matching.length&&<p>Sem outras atividades neste filtro.</p>}
    </div>
    <small>A produção começa após a última entrega selecionada. Os vínculos só mudam nesta alternativa.</small>
  </div>;
}

function Editor({row,base,deltas,rows,set}){
  const field=(key,title,placeholder,disabled=false)=><label>{title}
    <input type="text" inputMode={key==='duration'||key==='crews'?'numeric':'decimal'} autoComplete="off"
      value={deltas[key]??''} placeholder={placeholder??'0'} disabled={disabled} onChange={e=>set({[key]:e.target.value||undefined})}/></label>;
  const release=deltas.release===undefined?'base':deltas.release?'specific':'free';
  return <div className="vs-edit-grid">
    <div>
      <div className="vs-inputs">
        <label>Disponibilidade
          <select value={release} onChange={e=>set({release:e.target.value==='base'?undefined:e.target.value==='free'?'':row.release||today()})}>
            <option value="base">Usar plano vigente</option>
            <option value="free">Desde o início</option>
            <option value="specific">Definir data</option>
          </select>
        </label>
        {release==='specific'?<label>Liberar em<input type="date" value={deltas.release} onChange={e=>set({release:e.target.value})}/></label>:
          <span>Disponível a partir de<b>{date(row.release||row.start)}</b></span>}
        {field('crews','Equipes',base?.crews||1)}
        {field('productivity','Ritmo por equipe ('+(row.unit||'un')+'/dia)',base?.productivity==null?'Sem ritmo':qty(base.productivity),!!deltas.duration)}
        {field('duration','Duração fixa (dias)','Calcular pelo ritmo')}
        {field('dailyCost','Equipe extra (R$/dia)')}
        {field('idleRate','Equipe em espera (R$/dia)')}
        {field('mobilization','Mobilização (R$)')}
        {field('cost','Orçamento da atividade (R$)',base?.baseCost==null?'Não informado':currency(base.baseCost))}
      </div>
      <small>{deltas.duration?'A duração fixa prevalece sobre o ritmo. Limpe o campo para voltar a calcular.':'O ritmo considera a mesma produtividade para cada equipe.'} Campos vazios usam o plano vigente.</small>
    </div>
    <Predecessors key={row.id} {...{rows,row,deltas,set}}/>
  </div>;
}

function ActivityCard({plan,row,base,choose,editing,deltas,set,edit}){
  const index=new Map(plan.rows.map(r=>[r.id,r]));
  return <section className="vs-box vs-detail">
    <div className="vs-line">
      <div><h3>{label(row)}</h3><span>{detail(row)} · {row.responsible||'Sem responsável'} · {qty(row.remaining)} {row.unit} a executar</span></div>
      {!row.completed&&(editing?<button className="text-button" onClick={()=>set(null)} disabled={!Object.keys(deltas).length}><RotateCcw size={15}/>Restaurar atividade</button>:
        <button className="btn secondary" onClick={edit}><Pencil size={15}/>Simular ajustes</button>)}
    </div>
    <div className="vs-caption">
      <b className={row.critical?'vs-red':''}>{stateOf(row)}</b>
      <span>{date(row.start)} – {date(row.end)}</span>
      <span>{row.completed?'Execução aprovada':row.fixedDuration?'Duração fixa':row.rateSource}</span>
      {row.deadline&&<span className={!row.completed&&row.end>row.deadline?'vs-red':''}>Meta em {date(row.deadline)}</span>}
    </div>
    {!!row.warnings.length&&<div className="vs-warning">{row.warnings.join(' ')}</div>}
    {editing&&!row.completed?<Editor row={row} base={base} rows={plan.rows} {...{deltas,set}}/>:<Activity byId={index} {...{row,choose}}/>}
    <div className="vs-cost">
      <span>Orçamento <b>{currency(row.baseCost)}</b></span>
      <span>Equipes extras <b>{currency(row.crewCost)}</b></span>
      <span>Espera · {days(row.idleDays)} <b>{currency(row.idleCost)}</b></span>
      <span>Mobilização <b>{currency(row.mobilization)}</b></span>
      <span>Total {row.partial?'parcial':''} <b>{currency(row.cost)}</b></span>
    </div>
  </section>;
}

function suggestName(list,source){
  const prefix=source?source.name.slice(0,100)+' · cópia':'Alternativa';
  let n=1;
  while(list.some(s=>s.name===prefix+' '+n))n++;
  return prefix+' '+n;
}

export default function VdcScenarios({data,onSave,onAction,plan,planError,scenarioId='',onScenario,onBaseline,initial,onDirty}){
  const list=data.vdc?.scenarios||blank,baseline=data.vdc?.baseline;
  const source=list.find(s=>s.id===scenarioId);
  const [draft,update]=useState(null),[deleting,remove]=useState(false);
  const [busy,saving]=useState(false),[message,report]=useState('');
  const [focus,select]=useState(initial?.sectionId||initial?.areaId);
  const [expanded,expand]=useState(false);
  const editing=!!draft;
  const reportChange=useRef(onDirty),last=useRef(null),panel=useRef(null);
  reportChange.current=onDirty;
  useEffect(()=>()=>reportChange.current?.(false),[]);
  const baseRows=useMemo(()=>{
    if(!editing||!source)return plan.rows;
    try{return buildVdcPlan(data).rows;}catch{return plan.rows;}
  },[data,editing,source,plan]);
  const result=useMemo(()=>{
    if(!draft)return {plan,error:planError};
    try{
      const scenario=normalizeScenario(draft);
      return {plan:buildVdcPlan(data,scenario),scenario};
    }catch(e){return {plan:last.current||plan,error:e.message};}
  },[data,draft,plan,planError]);
  useEffect(()=>{if(!result.error)last.current=result.plan;},[result]);
  const preview=result.plan,rows=preview.rows;
  const current=rows.find(r=>r.id===focus)||rows.find(r=>r.areaId===focus)||rows.find(r=>r.critical)||rows[0];
  const changed=new Set(Object.keys(draft?.overrides||source?.overrides||{}));
  function begin(type){
    const clone=type==='copy'||type==='edit'?source:null;
    const fresh={id:uid(),name:suggestName(list,clone),overrides:{}};
    if(type==='recover')fresh.overrides=Object.fromEntries(plan.rows.map(r=>[r.id,{predecessors:[]}]));
    onDirty?.(true);report('');last.current=plan;select(current?.id);
    update(clone?{...clone,...(type==='copy'?{id:fresh.id,name:fresh.name}:{})}:fresh);
    requestAnimationFrame(()=>panel.current?.scrollIntoView({block:'start'}));
  }
  function close(){
    onDirty?.(false);update(null);report('');remove(false);
  }
  async function apply(){
    if(busy)return;
    saving(true);report('');
    try{
      const next=result.scenario;
      if(!deleting&&(!next||result.error))throw Error(result.error||'Confira as premissas.');
      if(!deleting&&list.some(s=>s.id!==next.id&&s.name.trim().toLocaleLowerCase('pt-BR')===next.name.toLocaleLowerCase('pt-BR')))
        throw Error('Já existe um cenário com este nome.');
      const scenarios=deleting?list.filter(x=>x.id!==source.id):list.some(x=>x.id===next.id)?list.map(x=>x.id===next.id?next:x):[...list,next];
      validateScenarios(scenarios);
      await onSave({...data,vdc:{...data.vdc,scenarios}},deleting?'Cenário excluído · '+source.name:'Cenário salvo · '+next.name);
      close();onScenario(deleting?'':next.id);
    }catch(e){report(e.message);}
    finally{saving(false);}
  }
  function set(patch){
    report('');update(d=>changeOverride(d,current.id,patch));
  }
  if(!rows.length&&!planError)return <div className="vs-root"><div className="vs-box vs-pad">
    <p>Defina os trechos em Quantitativos para comparar prazos, equipes e custos.</p>
    <button className="btn primary" onClick={()=>onAction({type:'define'})}>Definir trecho</button>
  </div></div>;
  const chosen=draft?.name||source?.name||originalName;
  const editingExisting=draft&&source?.id===draft.id;
  return <section className="vs-root" inert={busy&&!deleting||undefined} aria-label="Cenários e caminho crítico">
    <div className="vs-line" ref={panel}>
      <h2>{editing?editingExisting?'Editar cenário':'Criar cenário':'Comparar cenários'}</h2>
      {!editing&&<div className="vs-controls">
        {source&&<>
          <button className="vs-chip" onClick={()=>begin('edit')}><Pencil/>Editar</button>
          <button className="vs-chip" disabled={list.length>=25} onClick={()=>begin('copy')}><Copy/>Duplicar</button>
          <button className="vs-chip vs-red" aria-label="Excluir cenário" onClick={()=>{report('');remove(true);}}><Trash2/></button>
        </>}
        <button className="btn primary" disabled={list.length>=25||!rows.length} onClick={()=>begin(planError?'recover':'new')}>
          <Plus size={16}/>{planError?'Recriar sem vínculos':'Novo cenário'}</button>
      </div>}
    </div>
    {!editing&&<>
      <Comparison {...{data,scenarios:list,scenarioId,onScenario,plan,planError}}/>
      {list.length>=25&&<div className="vs-warning">Limite de 25 cenários. Remova uma alternativa antes de criar outra.</div>}
    </>}
    {editing&&<div className="vs-box vs-edit-start">
      <label>Nome do cenário<input autoComplete="off" maxLength={120} value={draft.name} onChange={e=>{report('');update({...draft,name:e.target.value});}}/></label>
      <label>Início da simulação<input type="date" min={today()} value={draft.start||''} onChange={e=>update({...draft,start:e.target.value})}/></label>
      <div className="vs-controls">
        <button className="btn secondary" disabled={busy} onClick={close}><X size={15}/>Cancelar</button>
        <button className="btn primary" disabled={busy||!draft.name.trim()||!!result.error} onClick={apply}><Save size={15}/>{busy?'Salvando…':'Salvar cenário'}</button>
      </div>
      <small>Altere as premissas por atividade abaixo. O plano vigente e as medições ficam preservados. Início em branco ou no passado usa a data de hoje.</small>
      {planError&&!editingExisting&&<div className="vs-warning">A alternativa será recriada sem vínculos originais. Confira a sequência antes de salvar.</div>}
    </div>}
    {message&&!deleting&&<div className="form-error" role="alert">{message}</div>}
    {!!result.error&&<div className="vs-warning" role="alert"><TriangleAlert size={16}/> {result.error} {editing?'Mantida a última prévia calculável.':'A visualização de recuperação desconsidera os vínculos.'}</div>}
    {!!rows.length&&<>
      <Summary plan={preview} baseline={baseline}/>
      <div className="vs-line">
        <div><b>{chosen}</b> · {rows.length} {rows.length===1?'atividade':'atividades'} · {changed.size} {changed.size===1?'ajuste':'ajustes'}</div>
        <div className="vs-controls">
          <button className="vs-chip" disabled={!!result.error} onClick={()=>download('cronograma-vdc-'+today()+'.csv',ganttCSV(chosen,preview),'text/csv;charset=utf-8')}><Download/>CSV</button>
          {!editing&&<button className="vs-chip" disabled={!!result.error} onClick={()=>onBaseline()}><Flag/>Adotar como linha de base</button>}
        </div>
      </div>
      <Gantt plan={preview} current={current} choose={select} editing={editing} changed={changed}/>
      <div className="vs-selector"><label>Atividade em foco<select value={current.id} onChange={e=>select(e.target.value)}>
        {rows.map(r=><option key={r.id} value={r.id}>{label(r)}</option>)}
      </select></label>
        {editing&&<span>{changed.has(current.id)?'Com ajustes':'Premissas originais'}</span>}
      </div>
      <ActivityCard base={baseRows.find(r=>r.id===current.id)} {...{plan:preview,row:current,choose:select,editing,set}} deltas={value(draft?.overrides,current.id)||{}} edit={()=>begin(source?'edit':planError?'recover':'new')}/>
      {editing&&<div className="vs-line">
        <div role="status" className={result.error||message?'vs-red':''}>{result.error||message||'Previsão de entrega em '+date(preview.end)+' · '+currency(preview.cost)}</div>
        <div className="vs-controls">
          <button className="btn secondary" disabled={busy} onClick={close}>Descartar alterações</button>
          <button className="btn primary" disabled={busy||!draft.name.trim()||!!result.error} onClick={apply}>Salvar alterações</button>
        </div>
      </div>}
    </>}
    <details className="vs-box vs-method" open={expanded} onToggle={e=>expand(e.currentTarget.open)}>
      <summary>Como interpretar o cálculo{preview.warnings?.length?' · '+preview.warnings.length+(preview.warnings.length===1?' aviso':' avisos'):''}</summary>
      <p>O caminho crítico reúne atividades com folga zero. O saldo desconta a execução aprovada. A previsão usa dias corridos e produtividade linear por equipe, sem nivelar a disponibilidade de equipes e máquinas. Restrições sem data de solução exigem verificação.</p>
      <p>A diária adicional incide sobre as equipes além da primeira durante a produção. A espera conta os dias entre a disponibilidade e a liberação pelos vínculos, por equipe. A mobilização é somada uma vez. Confira possíveis sobreposições com o orçamento de origem.</p>
      {!!preview.warnings?.length&&<ul>{preview.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}
    </details>
    {deleting&&source&&<Modal title="Excluir cenário?" onClose={()=>!busy&&close()}>
      <p>A alternativa “{source.name}” será excluída. A programação da obra e as linhas de base salvas permanecem disponíveis.</p>
      {baseline?.scenarioId===source.id&&<p>Esta alternativa originou a linha de base vigente. O registro aprovado mantém seus valores e datas.</p>}
      {message&&<p className="form-error" role="alert">{message}</p>}
      <div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={close}>Cancelar</button>
        <button className="btn danger" disabled={busy} onClick={apply}>Confirmar exclusão</button></div>
    </Modal>}
  </section>;
}
