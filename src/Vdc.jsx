import React,{useState,useMemo,useEffect,useRef,lazy,Suspense} from 'react';
import {Boxes,Box,CalendarRange,ChartNoAxesCombined,CalendarCheck,Wallet,Users,GitBranch,ClipboardCheck,History,Flag,ArrowUpRight,Download,ArrowRight,TriangleAlert,Settings2,ScanLine} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {today,money,exactMoney,download,quantityText} from './model.js';
import {dateLabel} from './projectStore.js';
import {buildVdcPlan,recoverVdcPlan} from './vdcPlan.js';
import {adoptBaseline,compareBase} from './vdcCore.js';
import {activityLabel,displayDate as date,ganttCSV} from './vdcScenarioTools.js';
import {buildCashFlow} from './vdcCash.js';
import {recordSummary} from './vdcRecords.js';
import './vdc.css';
import ApplyDialog,{ApplyReceipt} from './vdcApplyDialog.jsx';

const Model=lazy(()=>import('./VdcModel.jsx')),Scenarios=lazy(()=>import('./VdcScenarios.jsx'));
const Cash=lazy(()=>import('./VdcCash.jsx')),Records=lazy(()=>import('./VdcRecords.jsx'));
const Production=lazy(()=>import('./VdcProduction.jsx')),HistoryPanel=lazy(()=>import('./VdcHistory.jsx'));
const tabs=[
  ['home','Visão geral',ChartNoAxesCombined],['model','Modelo 3D',Box],
  ['scenarios','Cenários e caminho crítico',GitBranch],['production','Produção',Users],
  ['cash','Fluxo de caixa',Wallet],['records','Decisões e qualidade',ClipboardCheck],
  ['history','Histórico',History],['bases','Linhas de base',Flag]];
const sign=x=>x>0?'+'+x:String(x);
const dday=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
const cashFmt=value=>value==null?'—':money(value);
const counted=(n,noun)=>n+' '+noun+(n===1?'':'s');

function settingsFor(data,active){
  try{return {plan:buildVdcPlan(data,active)};}
  catch(e){
    try{return {plan:{...recoverVdcPlan(data),invalid:true},planError:e.message};}
    catch{return {plan:{rows:[],invalid:true,warnings:[],criticalIds:[]},planError:e.message};}
  }
}
function Card({label,value,note,icon:Icon,go,danger}){
  return <button className={'vc-kpi'+(danger?' at-risk':'')} onClick={go}>
    <span><Icon size={16}/>{label}<ArrowUpRight size={16}/></span><b>{value}</b><small>{note}</small>
  </button>;
}
function Home({data,plan,scenarioId,onScenario,onAction,onEdit,baseline}){
  const goals=data.vdc?.goals||{},v=data.vdc||{},checks=recordSummary(data);
  const open=plan.rows.filter(r=>!r.completed);
  const byId=new Map(plan.rows.map(r=>[r.id,r]));
  const alternatives=useMemo(()=>[null,...(data.vdc?.scenarios||[])].map(s=>{
    try{
      const p=(s?.id||'')===scenarioId?plan:buildVdcPlan(data,s);
      const out=buildCashFlow(data,p,{period:'month'});
      return {id:s?.id||'',name:s?.name||'Plano vigente',end:p.end,duration:p.duration,cost:p.cost,partial:p.partial,
        peak:p.peakCrews,need:out.totals.need,lowDate:out.totals.lowDate,missing:out.partial};
    }catch(err){return {id:s?.id||'',name:s?.name||'Plano vigente',error:err.message};}
  }),[data,scenarioId,plan]);
  const choice=alternatives.find(a=>a.id===scenarioId)||alternatives[0];
  const focus=(tab,extra)=>onAction({type:'vdc',tab,...extra});
  const slippage=goals.deadline&&dday(plan.end,goals.deadline);
  const recordIndex=new Map();
  for(const r of v.records||[])if(r.status!=='approved'&&r.areaId){
    const key=r.sectionId||r.areaId;
    if(!recordIndex.has(key))recordIndex.set(key,r);
  }
  const concerns=open.map(r=>{
    const pred=r.predecessors.map(k=>byId.get(k)).filter(s=>s&&!s.completed);
    const issue=recordIndex.get(r.id)||recordIndex.get(r.areaId);
    const stock=r.resources?.filter(s=>s.shortage>0)||[];
    const flags=[r.blocked&&'Impedimento registrado',issue&&issue.title,pred.length>0&&'Aguarda '+pred.map(s=>s.code).join(', '),
      r.overbooked&&'Equipe em mais de uma frente',r.estimated&&'Prazo provisório',!!stock.length&&'Conferir estoque'];
    return {r,issue,flags:flags.filter(Boolean)};
  }).filter(f=>f.flags.length).sort((a,b)=>Number(b.r.critical)-Number(a.r.critical)||a.r.start.localeCompare(b.r.start));
  const [more,expand]=useState(false);
  if(!plan.rows.length)return <div className="vc-pane"><h2>Defina o primeiro trecho</h2>
    <p>Escolha os desenhos da obra, confira as medidas e vincule os serviços em Quantitativos. O modelo 3D também pode ser aberto antes de cadastrar as metas.</p>
    <div className="vc-buttons"><button className="btn primary" onClick={()=>onAction({type:'projects'})}>Projetos e arquivos</button>
      <button className="btn secondary" onClick={()=>onAction({type:'define'})}>Definir trecho</button></div></div>;
  return <>
    <div className="vc-cards">
      <Card icon={CalendarRange} label="Entrega projetada" value={date(plan.end)} danger={slippage>0}
        note={(plan.duration===1?'1 dia restante':plan.duration+' dias restantes')+(goals.deadline?' · '+(slippage===0?'Na data da meta':Math.abs(slippage)+' d '+(slippage>0?'após a meta':'antes da meta')):'')} go={()=>focus('scenarios')}/>
      <Card icon={Wallet} label="Custo projetado" value={cashFmt(plan.cost)} danger={goals.budget!=null&&plan.cost>goals.budget}
        note={(plan.partial?'Parcial · ':'')+cashFmt(plan.remainingCost)+' a executar'} go={()=>focus('cash')}/>
      <Card icon={ChartNoAxesCombined} label="Déficit máximo" danger={choice.need>0} value={cashFmt(choice.need)}
        note={choice.error?'Confira as premissas financeiras':!v.cash?'Informe o saldo inicial':choice.need?'Em '+date(choice.lowDate)+(choice.missing?' · parcial':''):'Sem déficit no período'} go={()=>focus('cash')}/>
      <Card icon={Users} label="Pico de equipes" value={plan.peakCrews+(goals.crews?' / '+goals.crews:'')} danger={goals.crews&&plan.peakCrews>goals.crews}
        note={plan.conflicts?counted(plan.conflicts,'conflito')+' de alocação':plan.crewDays+' equipes-dia'} go={()=>focus('production')}/>
    </div>
    <div className="vc-overview">
      <section className="vc-pane vc-highlight">
        <div className="vc-between"><h2><GitBranch size={17}/>Atividades críticas</h2><button className="vc-link" onClick={()=>focus('scenarios')}>Ver Gantt <ArrowRight size={15}/></button></div>
        <p>Sem folga no cenário atual. Toque em uma atividade para conferir o prazo e os vínculos.</p>
        {!plan.criticalIds.length&&<p>Sem saldo crítico para executar.</p>}
        <div className="vc-bars">{plan.criticalIds.map(id=>{
          const r=byId.get(id),width=100*r.duration/Math.max(1,plan.duration),left=100*dday(r.start,plan.start)/Math.max(1,plan.duration);
          return <button key={id} onClick={()=>focus('scenarios',r)}>
            <span title={activityLabel(r)}>{r.code} · {r.name}{r.service&&r.service!==r.name?' · '+r.service:''}</span>
            <span className="vc-track"><i style={{width:width+'%',left:left+'%'}}/></span>
            <span>{r.duration} d</span></button>;
        })}</div>
        <div className="vc-between vc-faint"><small>{date(plan.start)}</small><small>{date(plan.end)}</small></div>
      </section>
      <section className="vc-pane">
        <div className="vc-between"><h2>Metas da obra</h2><button className="vc-link" onClick={onEdit}><Settings2 size={16}/>Editar metas</button></div>
        <dl className="vc-metrics">
          <div><dt>Prazo de entrega</dt><dd>{date(goals.deadline)}</dd></div>
          <div><dt>Orçamento máximo</dt><dd>{cashFmt(goals.budget)}</dd></div>
          <div><dt>Equipes disponíveis</dt><dd>{goals.crews??'—'}</dd></div>
          <div><dt>Linha de base</dt><dd>{baseline?.name||'Sem aprovação'}</dd></div>
        </dl>
        <button className="vc-link" onClick={()=>focus('bases')}>{baseline?'Comparar com a base':'Definir linha de base'} <ArrowRight size={15}/></button>
      </section>
    </div>
    <section className="vc-pane">
      <div className="vc-between"><h2>Alternativas de execução</h2><button className="vc-link" onClick={()=>focus('scenarios')}>Editar cenários <ArrowRight size={15}/></button></div>
      <div className="vc-table"><table><thead><tr><th>Cenário</th><th>Entrega</th><th>Dias</th><th>Pico de equipes</th><th>Custo total</th><th>Déficit máximo</th></tr></thead><tbody>
        {alternatives.map(a=><tr key={a.id} className={a.id===scenarioId?'vc-current':''}>
          <td><button onClick={()=>onScenario(a.id)} aria-pressed={a.id===scenarioId}>{a.name}</button></td>
          {a.error?<td colSpan={5}>Confira as premissas · {a.error}</td>:<>
            <td>{date(a.end)}</td><td>{a.duration}</td><td>{a.peak}</td><td>{cashFmt(a.cost)}{a.partial?' *':''}</td><td>{cashFmt(a.need)}{a.missing?' *':''}</td></>}
        </tr>)}
      </tbody></table></div>
      <p>Selecione uma alternativa para comparar a execução e o caixa. Use Aplicar ao planejamento para revisar as ordens antes de confirmar. {alternatives.some(a=>a.partial||a.missing)&&'* Valores parciais. Confira preços, datas e saldo de abertura.'}</p>
    </section>
    <section className="vc-pane">
      <div className="vc-between"><h2>Antes de liberar as frentes</h2><button className="vc-link" onClick={()=>focus('records')}>{checks.open} registros em aberto · {checks.overdue} em atraso <ArrowRight size={15}/></button></div>
      {!concerns.length&&<p>Não há restrições identificadas nas atividades em aberto. A liberação de campo cabe à engenharia.</p>}
      {concerns.slice(0,more?undefined:5).map(({r,issue,flags})=><button key={r.id} className="vc-constraint"
        onClick={()=>focus(issue?'records':r.overbooked?'production':'scenarios',{sectionId:r.sectionId,areaId:r.areaId,recordTab:issue?.type})}>
        <b>{activityLabel(r)}</b><span>{flags.join(' · ')}</span><ArrowRight size={14}/></button>)}
      {concerns.length>5&&<button className="vc-link" onClick={()=>expand(!more)}>{more?'Recolher':'Ver todas as frentes ('+concerns.length+')'}</button>}
      <div className="vc-buttons"><button onClick={()=>onAction({type:'clashes'})}>Interferências</button>
        <button onClick={()=>focus('records',{recordTab:'quality'})}>Inspeções e ensaios</button>
        <button onClick={()=>focus('records',{recordTab:'survey'})}>As built · {checks.surveyed}</button>
        <button onClick={()=>onAction({type:'vision',demoTest:data.demo})}><ScanLine size={16}/> {data.demo?'Testar realidade aumentada':'Abrir Manny Vision'}</button></div>
    </section>
  </>;
}

function Baselines({data,plan,onBaseline}){
  const [pick,select]=useState('');
  const versions=[data.vdc?.baseline,...(data.vdc?.history||[])].filter(Boolean);
  const ref=versions.find(b=>b.id===pick)||versions[0];
  if(!ref)return <section className="vc-pane"><h2>Referência de prazo e custo</h2>
    <p>A linha de base guarda uma referência de comparação sem emitir ordens de serviço. A referência guarda as datas, as dependências, as metas e os custos da estratégia escolhida.</p>
    <button className="btn primary" onClick={onBaseline} disabled={plan.invalid||!plan.rows.length}>Definir linha de base</button></section>;
  const diff=compareBase(plan,ref);
  return <section className="vc-pane">
    <div className="vc-between"><h2>Linha de base e revisões</h2>
      <button className="btn secondary" onClick={()=>download('linha-de-base-'+ref.asOf+'.csv',ganttCSV(ref.name,ref),'text/csv;charset=utf-8')}><Download size={15}/>Exportar base</button></div>
    <label className="vc-field">Referência para comparação
      <select value={ref.id} onChange={e=>select(e.target.value)}>{versions.map((b,i)=><option key={b.id} value={b.id}>{i===0?'Oficial':'Histórica'} · {b.name} · {dateLabel(b.approvedAt)}</option>)}</select></label>
    <p>Aprovação de {ref.author} em {dateLabel(ref.approvedAt)}. Término em {date(ref.end)}. Orçamento {ref.partial?'parcial ':''}de {exactMoney(ref.cost)}. {ref.note}</p>
    {plan.invalid?<p role="alert">Revise o plano para comparar os desvios.</p>:<>
    <div className="vc-changes"><b>{sign(diff.days)} dias</b><b>{diff.cost>0?'+':''}{exactMoney(diff.cost)}</b>
      <span>{diff.added} incluídas · {diff.removed} removidas</span></div>
    <small>Diferenças do cenário selecionado em relação à referência. {plan.partial||ref.partial?'Custos parciais.':''}</small>
    <div className="vc-table"><table><thead><tr><th>Atividade</th><th>Entrega de base</th><th>Entrega no cenário</th><th>Desvio</th><th>Avanço aprovado</th><th>Desvio de custo</th></tr></thead>
      <tbody>{diff.rows.map(({row,was,difference,cost})=><tr key={(row||was).id}>
        <td>{activityLabel(row||was)}</td><td>{date(was?.end)}</td><td>{date(row?.end)}</td>
        <td>{!was?'Incluída':!row?'Removida':sign(difference)+' d'}</td><td>{row?quantityText(row.actualPct)+'%':'—'}</td><td>{exactMoney(cost)}</td>
      </tr>)}</tbody></table></div></>}
  </section>;
}

function Setup({goalsOnly,data,author,revision,scenario,plan,onSave,close}){
  const goals=data.vdc?.goals||{};
  const [name,setName]=useState(scenario?.name||'Plano vigente'),[note,setNote]=useState('');
  const [draft,edit]=useState(goals);
  const [busy,wait]=useState(false),[error,warn]=useState('');
  const warnings=[...plan.warnings];
  if(goals.crews&&plan.peakCrews>goals.crews)warnings.push('O pico exige '+plan.peakCrews+' equipes. Há '+goals.crews+' disponíveis.');
  if(goals.budget!=null&&plan.cost>goals.budget)warnings.push('O cenário supera o orçamento em '+money(plan.cost-goals.budget)+'.');
  if(goals.deadline&&goals.deadline<plan.end)warnings.push('O término previsto ultrapassa o prazo de entrega.');
  if(plan.rows.some(r=>r.blocked))warnings.push('Há impedimentos registrados. A projeção pressupõe que sejam resolvidos.');
  const update=k=>e=>edit({...draft,[k]:e.target.value});
  const amount=x=>x==null||x===''?null:Number(x);
  async function submit(e){
    e.preventDefault();wait(true);warn('');
    try{
      if(goalsOnly)await onSave({...data,vdc:{...data.vdc,goals:{deadline:draft.deadline||'',budget:amount(draft.budget),crews:amount(draft.crews)}}},'Metas de gestão atualizadas');
      else await onSave(adoptBaseline(data,plan,scenario,{name,note,author,revision}),'Linha de base aprovada · '+name);
      close(!goalsOnly);
    }catch(e){warn(e.message);}finally{wait(false);}
  }
  return <Modal title={goalsOnly?'Metas da obra':'Aprovar linha de base'} onClose={()=>{if(!busy)close(false);}}>
    <form className="vc-form" onSubmit={submit}>{goalsOnly?<>
      <label className="vc-field">Data limite de entrega<input type="date" value={draft.deadline||''} onChange={update('deadline')}/></label>
      <label className="vc-field">Orçamento máximo (R$)<input type="number" min="0" step="0.01" value={draft.budget??''} onChange={update('budget')}/></label>
      <label className="vc-field">Equipes simultâneas disponíveis<input type="number" min="1" step="1" value={draft.crews??''} onChange={update('crews')}/></label>
      <p>Deixe em branco os limites que ainda não foram estabelecidos.</p>
    </>:<>
      <b>{scenario?.name||'Plano vigente'} · {plan.duration} dias · {exactMoney(plan.cost)}</b>
      <p>Esta referência guarda {plan.rows.length} atividades com entrega projetada para {date(plan.end)}. As ordens atuais serão mantidas. Para criar ou revisar ordens, escolha um cenário e use <b>Aplicar ao planejamento</b>.</p>
      {!!warnings.length&&<ul className="vc-alert">{[...new Set(warnings)].map(w=><li key={w}>{w}</li>)}</ul>}
      <label className="vc-field">Nome da linha de base<input value={name} required maxLength={120} onChange={e=>setName(e.target.value)}/></label>
      <label className="vc-field">Justificativa e premissas<textarea rows={3} maxLength={1200} value={note} onChange={e=>setNote(e.target.value)}/></label>
    </>}
      {error&&<p className="vc-alert" role="alert">{error}</p>}
      <div className="vc-buttons"><button className="btn secondary" type="button" disabled={busy} onClick={()=>close(false)}>Cancelar</button>
        <button className="btn primary" disabled={busy||(!goalsOnly&&!name.trim())}>{busy?'Salvando…':goalsOnly?'Salvar metas':'Confirmar aprovação'}</button></div>
    </form>
  </Modal>;
}

export default function Vdc({data,onSave,onAction:external,initial,author,context,onDirty,projects,loadHistory,revision}){
  const [route,show]=useState(initial||{}),[version,bump]=useState(0);
  const tab=tabs.some(t=>t[0]===route.tab)?route.tab:'home';
  const [selection,pick]=useState(''),[setup,open]=useState('');
  const [receipt,applied]=useState(null);
  const [dirty,mark]=useState(false),[notice,report]=useState(''),top=useRef();
  const baseline=data.vdc?.baseline;
  const scenario=data.vdc?.scenarios?.find(s=>s.id===selection),scenarioId=scenario?.id||'';
  const asOf=today();
  const {plan,planError}=useMemo(()=>settingsFor(data,scenario),[data,scenario,asOf]);
  useEffect(()=>{onDirty(dirty||!!setup);return ()=>onDirty(false);},[dirty,setup,onDirty]);
  useEffect(()=>{if(!dirty)report('');},[dirty]);
  function move(request){
    report('');show(request);bump(k=>k+1);window.scrollTo(0,0);
  }
  function go(action){
    if(dirty){report('Salve ou cancele a edição aberta antes de trocar de tela.');top.current?.scrollIntoView();return;}
    if(action.type==='vdc')move(action);else external(action);
  }
  const onBaseline=()=>{if(!dirty&&plan.rows.length&&!plan.invalid)open('base');};
  async function finishApplication(result){
    if(result){
      await onSave(result.next,result.action);
      applied(result.receipt);pick('');move({tab:'home'});
    }
    open('');
  }
  const props={data,onSave,onAction:go,initial:route,plan,scenario,scenarioId,baseline,onDirty:mark,author,context};
  const invalid=plan.invalid&&['home','cash','production','history'].includes(tab);
  return <div className="vc-main" ref={top}>
    <div className="vc-heading">
      <div><h1><Boxes size={27}/>Manny VDC</h1><small>{data.demo?'Demonstração · Dados fictícios':data.name} · {date(asOf)}</small></div>
      <label className="vc-source">Cenário em análise<select aria-label="Cenário em análise" disabled={dirty} value={scenarioId} onChange={e=>pick(e.target.value)}>
        <option value="">Plano vigente</option>
        {(data.vdc?.scenarios||[]).map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select></label>
      <button className="btn secondary" disabled={dirty||!plan.rows.length||plan.invalid} onClick={onBaseline}><Flag size={15}/>{baseline?'Nova linha de base':'Aprovar linha de base'}</button>
      {scenario&&<button className="btn primary" disabled={dirty||plan.invalid||!plan.rows.some(r=>!r.completed)}
        onClick={()=>open('apply')}><CalendarCheck size={16}/>Aplicar ao planejamento</button>}
    </div>
    {receipt&&<ApplyReceipt receipt={receipt} onAction={go} close={()=>applied(null)}/>}
    <nav className="vc-tabs" aria-label="Módulos VDC">{tabs.map(([k,text,Icon])=><button key={k} aria-pressed={tab===k} onClick={()=>{if(k!==tab)go({type:'vdc',tab:k});}}><Icon size={16}/><span>{text}</span></button>)}</nav>
    {(notice||planError)&&<p role="alert" className="vc-alert"><TriangleAlert size={16}/>{notice||planError}</p>}
    {invalid?<div className="vc-pane"><p>Revise as premissas e os vínculos entre serviços para recalcular a projeção.</p>
      <button className="btn primary" onClick={()=>move({tab:'scenarios'})}>Revisar cenários</button></div>:
    <Suspense key={version} fallback={<div className="vc-pane" role="status">Carregando {tabs.find(t=>t[0]===tab)[1]}…</div>}>
      {tab==='home'&&<Home {...props} onScenario={pick} onEdit={()=>open('goals')}/>}
      {tab==='model'&&<Model {...props}/>}
      {tab==='scenarios'&&<Scenarios {...props} {...{planError,onBaseline}} onScenario={pick}/>}
      {tab==='cash'&&<Cash {...props}/>}
      {tab==='production'&&<Production {...props}/>}
      {tab==='records'&&<Records {...props} initial={{...route,tab:route.recordTab}}/>}
      {tab==='history'&&<HistoryPanel {...props} projects={projects} loadHistory={loadHistory} onUse={id=>{mark(false);pick(id);move({tab:'scenarios'});}}/>}
      {tab==='bases'&&<Baselines {...props} onBaseline={onBaseline}/>}
    </Suspense>}
    {setup==='apply'&&<ApplyDialog {...{data,scenarioId}} close={finishApplication}/>}
    {setup&&setup!=='apply'&&<Setup {...props} revision={revision} goalsOnly={setup==='goals'} close={adopted=>{open('');if(adopted)move({tab:'bases'});}}/>}
  </div>;
}
