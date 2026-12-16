import React,{useMemo,useState} from 'react';
import {ArrowUpRight,ChevronRight,ChevronLeft,Activity,ClipboardCheck,Wallet,CalendarClock,AlertTriangle,Clock3,FileStack,ClipboardList,HardHat,Package,Check,Map as MapIcon,ArrowRight} from 'lucide-react';
import {today,money,quantityText as num} from './model.js';
import {shiftDay,weeklySchedule} from './schedule.js';
import {productionSummary} from './operations.js';
import Plan from './Plan.jsx';
import {serviceLabel} from './serviceLabel.js';
import {areaCount} from './areaSchema.js';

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
function Priorities({summary:s,act}){
 const items=[];
 const single=(list,type)=>({type,id:list[0].id,sectionId:list[0].id});
 if(s.overdue.length)items.push([Clock3,'Prazo vencido',serviceLabel(s.overdue[0]),s.overdue.length,'red',single(s.overdue,'section')]);
 if(s.blocked.length)items.push([AlertTriangle,s.blocked.length===1?'Serviço bloqueado':'Serviços bloqueados',[serviceLabel(s.blocked[0]),s.blocked[0].blockReason].filter(Boolean).join(' · '),s.blocked.length,'red',single(s.blocked,'section')]);
 if(s.pending.length)items.push([ClipboardList,'Medições a conferir','Aprovar ou rejeitar no diário de obra',s.pending.length,'amber',{type:'diary',filter:'Aguardando'}]);
 if(s.review.length)items.push([FileStack,'Quantidades a conferir','Validar a meta e a unidade do serviço',s.review.length,'amber',single(s.review,'takeoff')]);
 const over=s.week.rows.filter(r=>!r.complete&&!r.blocked&&(r.overCapacity||r.late));
 if(over.length)items.push([CalendarClock,'Rever programação',serviceLabel(over[0].section),over.length,'amber',{type:'schedule',id:over[0].id}]);
 const short=s.week.rows.filter(r=>r.shortage&&!r.complete);
 if(short.length)items.push([Package,'Possível falta de material',short.length===1?serviceLabel(short[0].section):'Conferir estoque por compromisso',short.length,'blue',{type:'schedule',filter:'Falta de material'}]);
 if(s.unpriced.length)items.push([Wallet,'Serviços sem orçamento','Cadastrar recursos e preços',s.unpriced.length,'blue',single(s.unpriced,'resource')]);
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
export default function Operations({data,onAction:act,background}){
 const asOf=today();
 const [weekOf,setWeek]=useState(asOf);
 const summary=useMemo(()=>productionSummary(data,asOf),[data,asOf]);
 const selectedWeek=useMemo(()=>weekOf===asOf?summary.week:weeklySchedule(data,asOf,weekOf),[data,summary,asOf,weekOf]);
 const {week,progress,covered,actual,budget,forecast,byDiscipline,unpriced}=summary;
 const sections=data.sections.length,areas=areaCount(data);
 const tally=areas+(areas===1?' trecho':' trechos')+' · '+sections+(sections===1?' serviço':' serviços');
 if(!sections)return <div className="op-welcome">
   {[[FileStack,'01','Trazer os projetos','Comece pelo urbanístico. Confira a escala, as camadas e a sobreposição das redes.','import'],
     [MapIcon,'02',areas?'Definir outro trecho':'Definir trecho','Selecione os objetos do projeto na planta ou na lista e dê um nome ao trecho.','define'],
     areas?[CalendarClock,'03','Adicionar serviço',tally+'. Escolha um trecho para definir a meta e o responsável.','sections']:
     [CalendarClock,'03','Programar a execução','Depois de definir o trecho, adicione os serviços e programe as metas da equipe.','schedule']].map(([Icon,n,title,detail,type])=>
     <button key={n} className="op-panel" onClick={()=>act({type})}><Icon size={24}/><b>{n}</b><h2>{title}</h2><p>{detail}</p><ArrowUpRight size={20}/></button>)}
   </div>;
 return <div className="operations">
   <div className="op-kpis">
    <Indicator primary icon={Activity} label="Avanço físico" amount={pct(progress)} hint={covered===sections?'Ponderado pelo orçamento':covered+' de '+sections+' serviços com peso válido'} onClick={()=>act({type:'sections'})}/>
    <Indicator icon={ClipboardCheck} label="Plano cumprido" amount={pct(week.ppc)} hint={week.closed?week.closed===1?week.met+' de 1 compromisso encerrado':week.met+' de '+week.closed+' metas encerradas na semana':'Sem metas encerradas nesta semana'} onClick={()=>act({type:'schedule'})}/>
    <Indicator icon={Wallet} label="Custo incorrido" amount={money(actual)} hint={budget?'Orçamento '+(unpriced.length?'parcial ':'')+money(budget):'Sem orçamento cadastrado'} onClick={()=>act({type:'costs'})}/>
    <Indicator icon={HardHat} label="Frentes em execução" amount={summary.active.length+' / '+sections} hint={summary.blocked.length+(summary.blocked.length===1?' bloqueada · ':' bloqueadas · ')+summary.overdue.length+' em atraso'} onClick={()=>act({type:'sections'})} danger={summary.overdue.length>0}/>
   </div>
   <div className="op-work"><Week week={selectedWeek} act={act} asOf={asOf} setWeek={setWeek}/><Priorities summary={summary} act={act}/></div>
   <div className="op-work op-bottom">
    <section className="op-panel"><div className="op-title"><h2>Avanço por disciplina</h2><button className="op-open" onClick={()=>act({type:'costs'})}>Custos <ArrowRight size={15}/></button></div>
     <div className="op-discipline op-labels"><span>Disciplina</span><span>Avanço físico</span><span>Incorrido</span></div>
     {byDiscipline.map(d=><button className="op-discipline" key={d.name} onClick={()=>act({type:'sections',discipline:d.name})}>
       <span>{d.name}{d.coverage<d.count&&<small>Peso em {d.coverage}/{d.count} serviços</small>}</span><span><i><i style={{width:(d.progress||0)+'%'}}/></i>{pct(d.progress)}</span><span>{money(d.actual)}</span>
     </button>)}
     <div className="op-base"><span>{unpriced.length?'Previsão parcial':'Previsão final'}</span><b>{budget?money(forecast):'—'}</b></div>
    </section>
    <section className="op-panel op-plan"><div className="op-title"><h2>Planta da obra</h2><button className="op-open" onClick={()=>act({type:'sections'})}>{tally}</button><button className="op-open" onClick={()=>act({type:'map'})}>Ampliar <ArrowUpRight size={16}/></button></div>
      <Plan compact data={data} onSelect={sectionId=>act({type:'map',sectionId})} background={background}/>
    </section>
   </div>
 </div>;
}
