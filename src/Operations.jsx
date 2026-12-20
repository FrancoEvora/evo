import React,{useMemo,useState} from 'react';
import {ArrowUpRight,ChevronRight,ChevronLeft,Activity,ClipboardCheck,Wallet,CalendarClock,AlertTriangle,Clock3,FileStack,ClipboardList,HardHat,Package,Check,Map as MapIcon,ArrowRight} from 'lucide-react';
import {today,money,exactMoney,quantityText as num} from './model.js';
import {shiftDay,weeklySchedule} from './schedule.js';
import {productionSummary} from './operations.js';
import Plan from './Plan.jsx';
import {serviceLabel} from './serviceLabel.js';
import {areaRows} from './workAreas.js';
import {estimateAreas} from './areaBudget.js';
import Consumption from './Consumption.jsx';
import './operationsAreas.css';

const pct=n=>n==null?'—':num(Math.round(n*10)/10)+'%';
const when=(day,opts={day:'numeric',month:'short'})=>new Date(day+'T12:00:00Z').toLocaleDateString('pt-BR',{timeZone:'UTC',...opts}).replaceAll('.','');
const shortName=day=>when(day,{weekday:'short'});
function Indicator({icon:Icon,label,amount,hint,onClick,primary=false,danger=false}){
 return <button className={'op-kpi'+(primary?' op-main':'')+(danger?' op-danger':'')} onClick={onClick}>
   <span><Icon size={17} strokeWidth={1.9}/>{label}<ArrowUpRight className="op-link" size={14}/></span>
   <strong>{amount}</strong><small>{hint}</small>
 </button>;
}
function Task({row,week,asOf,act}){
 const state=row.complete?'done':row.blocked||row.late?'issue':row.start>asOf?'next':'now';
 const start=Math.max(0,week.days.indexOf(row.start));
 const end=row.end>week.end?7:week.days.indexOf(row.end)+1;
 const info=row.complete?'Concluído':row.blocked?'Bloqueado':row.late?'Em atraso':state==='next'?'Previsto':'Programado';
 const label=serviceLabel(row.section);
 return <button className="ops-line" title={label+' · '+info+' · '+row.responsible} onClick={()=>act({type:'schedule',id:row.id})}>
  <span className="op-row-name"><b style={row.section.areaId?{whiteSpace:'normal',overflowWrap:'anywhere'}:undefined}>{label}</b><small>{row.responsible} · {num(row.approved)} / {num(row.quantity)} {row.unit}</small></span>
  <span className="op-track">
    {week.days.map((d,i)=><i key={d} className={d===asOf?'this-day':''} style={{gridColumn:i+1}}/>)}
    <span className={'op-segment '+state} style={{gridColumn:(start+1)+' / span '+(end-start)}} aria-label={info}>
      {row.complete?<Check size={13}/>:state==='issue'?<AlertTriangle size={12}/>:<span>{pct(Math.min(100,row.approved/row.quantity*100))}</span>}
    </span>
  </span>
 </button>;
}
function Week({week,act,setWeek,asOf}){
 const [more,setMore]=useState(false);
 return <section className="op-panel op-week">
  <div className="op-title"><h2>Produção da semana</h2><div className="op-arrows">
    <button aria-label="Semana anterior" onClick={()=>setWeek(shiftDay(week.start,-7))}><ChevronLeft size={16}/></button>
    <button title="Voltar à semana atual" onClick={()=>setWeek(asOf)}>{when(week.start)} – {when(week.end)}</button>
    <button aria-label="Próxima semana" onClick={()=>setWeek(shiftDay(week.start,7))}><ChevronRight size={16}/></button>
  </div></div>
  {week.total?<><div className="ops-grid"><div className="ops-line op-dates"><span>Serviço e meta</span><div className="op-track">
    {week.days.map(day=><span key={day} className={day===asOf?'this-day':''}>{shortName(day)}<b>{day.slice(-2)}</b></span>)}
  </div></div>
  {week.rows.slice(0,more?undefined:7).map(row=><Task key={row.id} {...{row,week,act,asOf}}/>)}</div>
  {week.total>7&&<button className="op-more" onClick={()=>setMore(!more)}>{more?'Recolher':('Ver os '+week.total+' compromissos')}</button>}
  <div className="op-base"><div className="op-key"><span>Programado</span><span>Concluído</span><span>Restrição ou atraso</span></div>
    <button className="op-open" onClick={()=>act({type:'schedule',day:week.start})}>Planejamento <ArrowRight size={14}/></button></div></>
    :<div className="op-empty"><CalendarClock size={25}/><h3>Semana sem programação</h3><p>Defina a equipe, a meta física e a data de cada serviço.</p><button className="btn secondary" onClick={()=>act({type:'schedule',day:week.start})}>Planejar serviços</button></div>}
 </section>;
}
function Priorities({summary:s,estimate,act}){
 const items=[];
 const single=(list,type)=>({type,id:list[0].id,sectionId:list[0].id});
 if(s.overdue.length)items.push([Clock3,'Prazo vencido',serviceLabel(s.overdue[0]),s.overdue.length,'red',single(s.overdue,'section')]);
 if(s.blocked.length)items.push([AlertTriangle,s.blocked.length===1?'Serviço bloqueado':'Serviços bloqueados',[serviceLabel(s.blocked[0]),s.blocked[0].blockReason].filter(Boolean).join(' · '),s.blocked.length,'red',single(s.blocked,'section')]);
 if(s.pending.length)items.push([ClipboardList,'Registros a conferir','Aprovar ou rejeitar no diário de obra',s.pending.length,'amber',{type:'diary',filter:'Aguardando'}]);
 if(s.review.length)items.push([FileStack,'Quantidades a conferir','Validar a meta e a unidade do serviço',s.review.length,'amber',single(s.review,'takeoff')]);
 const over=s.week.rows.filter(r=>!r.complete&&!r.blocked&&(r.overCapacity||r.late));
 if(over.length)items.push([CalendarClock,'Rever programação',serviceLabel(over[0].section),over.length,'amber',{type:'schedule',id:over[0].id}]);
 const short=s.week.rows.filter(r=>r.shortage&&!r.complete);
 if(short.length)items.push([Package,'Possível falta de material',short.length===1?serviceLabel(short[0].section):'Conferir estoque por compromisso',short.length,'blue',{type:'schedule',filter:'Falta de material'}]);
 const gaps=estimate.rows.filter(row=>row.services.length&&!row.complete);
 if(gaps.length)items.push([Wallet,'Orçamento incompleto','Conferir preços e recursos dos trechos',gaps.length,'blue',{type:'budget',areaId:gaps[0].area.id}]);
 if(s.uncovered.length)items.push([HardHat,'Sem programação futura',serviceLabel(s.uncovered[0]),s.uncovered.length,'blue',single(s.uncovered,'schedule')]);
 const due=s.week.rows.filter(r=>r.dueToday);
 const live=s.week.rows.filter(r=>r.start<=today()&&r.end>=today()&&!r.complete);
 const owners=new Set(live.map(r=>r.responsible)).size;
 return <section className="op-panel op-priorities"><div className="op-title"><h2>Ações prioritárias</h2></div>
   {items.map(([Icon,title,detail,amount,tone,action])=><button key={title} onClick={()=>act(action)} className={'op-todo '+tone}>
     <span><Icon size={18}/></span><span><b>{title}</b><small>{detail}</small></span><strong>{amount}</strong><ChevronRight size={15}/>
   </button>)}
   {!items.length&&<div className="op-empty"><ClipboardCheck size={23}/>Sem pendências identificadas nos registros.</div>}
   {!!live.length&&<div className="op-handover">
     <b>Hoje em campo</b>
     <p>{live.length===1?'1 frente em aberto':live.length+' frentes em aberto'} · {owners===1?'1 responsável':owners+' responsáveis'}</p>
     {!!due.length&&<button onClick={()=>act({type:'schedule',id:due[0].id})}>
       <Clock3 size={15}/><span><b>{serviceLabel(due[0].section)}</b><small>{due[0].remaining>0?'Falta executar '+num(due[0].remaining)+' '+due[0].unit:'Conferir medição'} · vence hoje</small></span><ChevronRight size={15}/>
     </button>}
   </div>}
   <div className="op-base"><button className="op-open" onClick={()=>act({type:'order'})}>Preparar ordem do dia <ArrowRight size={15}/></button></div>
 </section>;
}
function AreaOverview({areas,estimate,asOf,act}){
 // Show upcoming dates first. Stable sorting keeps the project sequence on
 // each date, including stretches that have no service or weekly commitment.
 const next=areas.filter(a=>a.date>=asOf).sort((a,b)=>a.date.localeCompare(b.date));
 const pending=areas.filter(a=>!a.date);
 const rows=next.length?next:pending.length?pending:areas.slice().sort((a,b)=>b.date.localeCompare(a.date));
 const title=next.length?'Próximos trechos':pending.length?'Trechos sem data':'Últimas datas do cronograma';
 const priced=estimate.total!=null&&estimate.rows.some(row=>row.amount!=null);
 const hint=estimate.complete?'Todos os trechos orçados':
   estimate.pending+(estimate.pending===1?' trecho com orçamento pendente':' trechos com orçamento pendente');
 const schedule=a=>act({type:'schedule',areaId:a.id});
 return <div className="op-work op-area-overview">
   <section className="op-panel op-agenda">
     <div className="op-title">
       <h2>{title}</h2>
       <button className="op-open" onClick={()=>schedule(rows[0])}>Planejamento <ArrowRight size={15}/></button>
     </div>
     {rows.slice(0,4).map(a=><div className="op-agenda-line" key={a.id}>
       <button className="op-agenda-slot" onClick={()=>schedule(a)} aria-label={'Planejar '+a.code+' · '+a.name+(a.date?' em '+a.date.split('-').reverse().join('/'):'')}>
         <span className="op-sequence">{a.position}º</span>
         <span><b>{a.code} · {a.name}</b><small>{[
           a.selection && num(a.selection.base)+' '+a.selection.baseUnit,
           a.services.length?a.services.length+(a.services.length===1?' serviço':' serviços'):'Sem serviço'
         ].filter(Boolean).join(' · ')}</small></span>
         {a.date?<time dateTime={a.date}>{a.date===asOf?'Hoje':a.date.split('-').reverse().join('/')}</time>:<span>Definir data</span>}
       </button>
       <button className="op-open" title="Ver na planta" aria-label={'Localizar '+a.name+' na planta'} onClick={()=>act({type:'areaMap',id:a.id})}><MapIcon size={17}/></button>
     </div>)}
     <div className="op-base">
       <span>{areas.length-pending.length} de {areas.length} {areas.length===1?'trecho com data':'trechos com data'}</span>
       {pending.length>0?<button className="op-open" onClick={()=>schedule(pending[0])}>Definir datas <ArrowRight size={14}/></button>:
         <button className="op-open" onClick={()=>act({type:'order'})}>Ordem do dia <ArrowRight size={14}/></button>}
     </div>
   </section>
   <section className="op-panel op-area-budget">
     <div className="op-title"><h2>Orçamento estimado</h2><Wallet size={18}/></div>
     <div className="op-estimate">
       <strong>{priced?exactMoney(estimate.total):'—'}</strong>
       <span>{priced&&!estimate.complete?'Parcial · ':''}{hint}</span>
     </div>
     <div className="op-base">
       <button className="op-open" onClick={()=>act({type:'budget'})}>{priced?'Ver orçamento':'Orçar trechos'} <ArrowRight size={15}/></button>
     </div>
   </section>
 </div>;
}

export default function Operations({data,onAction:act,background}){
 const asOf=today();
 const [weekOf,setWeek]=useState(asOf);
 const summary=useMemo(()=>productionSummary(data,asOf),[data,asOf]);
 const selectedWeek=useMemo(()=>weekOf===asOf?summary.week:weeklySchedule(data,asOf,weekOf),[data,summary,asOf,weekOf]);
 const {week,progress,covered,actual,budget,forecast,byDiscipline,unpriced}=summary;
 const catalog=useMemo(()=>areaRows(data),[data]);
 const estimate=useMemo(()=>estimateAreas(data),[data]);
 const sections=data.sections.length,areas=catalog.length;
 const tally=areas+(areas===1?' trecho':' trechos')+' · '+sections+(sections===1?' serviço':' serviços');
 const consumption=<Consumption data={data} estimate={estimate} act={act}/>;
 if(!areas)return <div className="operations">
   {consumption}
   <div className="op-welcome">
   {[[FileStack,'01','Trazer os projetos','Comece pelo urbanístico. Confira a escala, as camadas e a sobreposição das redes.','import'],
     [MapIcon,'02','Definir trecho','Selecione os objetos do projeto na planta ou na lista e dê um nome ao trecho.','define'],
     [CalendarClock,'03','Programar a execução','Ordene os trechos, confira a meta e a equipe e confirme a ordem para o dia.','schedule']].map(([Icon,n,title,detail,type])=>
     <button key={n} className="op-panel" onClick={()=>act({type})}><Icon size={24}/><b>{n}</b><h2>{title}</h2><p>{detail}</p><ArrowUpRight size={20}/></button>)}
   </div>
 </div>;
 return <div className="operations">
   {sections>0&&<div className="op-kpis">
    <Indicator primary icon={Activity} label="Avanço físico" amount={pct(progress)} hint={covered===sections?'Ponderado pelo valor dos recursos':covered+' de '+sections+' serviços com peso válido'} onClick={()=>act({type:'sections'})}/>
    <Indicator icon={ClipboardCheck} label="Plano cumprido" amount={pct(week.ppc)} hint={week.closed?week.closed===1?week.met+' de 1 compromisso encerrado':week.met+' de '+week.closed+' metas encerradas na semana':'Sem metas encerradas nesta semana'} onClick={()=>act({type:'schedule'})}/>
    <Indicator icon={Wallet} label="Despesas registradas" amount={money(actual)} hint={budget?'Recursos orçados · '+money(budget):'Sem recursos orçados'} onClick={()=>act({type:'costs'})}/>
    <Indicator icon={HardHat} label="Frentes em execução" amount={summary.active.length+' / '+sections} hint={summary.blocked.length+(summary.blocked.length===1?' bloqueada · ':' bloqueadas · ')+summary.overdue.length+(summary.overdue.length===1?' serviço vencido':' serviços vencidos')} onClick={()=>act({type:'sections'})} danger={summary.overdue.length>0}/>
   </div>}
   {consumption}
   <AreaOverview areas={catalog} estimate={estimate} asOf={asOf} act={act}/>
   {sections>0&&<div className="op-work"><Week week={selectedWeek} act={act} asOf={asOf} setWeek={setWeek}/><Priorities summary={summary} estimate={estimate} act={act}/></div>}
   <div className="op-work op-bottom">
    {sections>0?<section className="op-panel"><div className="op-title"><h2>Avanço por disciplina</h2><button className="op-open" onClick={()=>act({type:'costs'})}>Custos <ArrowRight size={15}/></button></div>
     <div className="op-discipline op-labels"><span>Disciplina</span><span>Avanço físico</span><span>Incorrido</span></div>
     {byDiscipline.map(d=><button className="op-discipline" key={d.name} onClick={()=>act({type:'sections',discipline:d.name})}>
       <span>{d.name}{d.coverage<d.count&&<small>Peso em {d.coverage}/{d.count} serviços</small>}</span><span><i><i style={{width:(d.progress||0)+'%'}}/></i>{pct(d.progress)}</span><span>{money(d.actual)}</span>
     </button>)}
     <div className="op-base"><span>{unpriced.length?'Previsão parcial dos serviços':'Previsão dos serviços'}</span><b>{budget?money(forecast):'—'}</b></div>
    </section>:<section className="op-panel">
      <div className="op-title"><h2>Serviços por trecho</h2></div>
      <div className="op-empty"><HardHat size={22}/>
        <p>Selecione um dos trechos definidos para cadastrar o primeiro serviço e sua meta de execução.</p>
        <button className="btn secondary" onClick={()=>act({type:'sections'})}>Abrir trechos <ArrowRight size={15}/></button>
      </div>
    </section>}
    <section className="op-panel op-plan"><div className="op-title"><h2>Planta da obra</h2><button className="op-open" onClick={()=>act({type:'sections'})}>{tally}</button><button className="op-open" onClick={()=>act({type:'map'})}>Ampliar <ArrowUpRight size={16}/></button></div>
      <Plan compact data={data} onSelect={sectionId=>act({type:'map',sectionId})} background={background}/>
    </section>
   </div>
 </div>;
}
