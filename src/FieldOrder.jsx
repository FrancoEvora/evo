import {serviceLabel} from './serviceLabel.js';
import React,{useMemo,useState} from 'react';
import {
  AlertTriangle, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight,
  CalendarPlus, ClipboardCheck, FileText, ListChecks, MapPinned, Navigation, Package, PenLine, ArrowUpRight, Printer, UserRound
} from 'lucide-react';
import {today} from './model.js';
import {shiftDay} from './schedule.js';
import {goalPercent} from './commitmentGoal.js';
import {fieldOrder} from './fieldOrder.js';
import {areaRows} from './workAreas.js';
import './fieldOrder.css';

const days = ['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'];
const status = {
  blocked:'Impedimento',complete:'Meta aprovada',review:'A conferir',late:'Prazo vencido',
  replan:'Rever plano',due:'Vence hoje',scheduled:'Programada'
};
const fullDate = day => day.split('-').reverse().join('/');
const shortDate = day => fullDate(day).slice(0,5);
const number = new Intl.NumberFormat('pt-BR',{maximumFractionDigits:4});
const qty = (n,unit) => n==null ? '—' : (n>0 && n<0.0001 ? '< 0,0001' : number.format(n))+' '+unit;

function Resources({row,onAction}) {
  const [open,setOpen] = useState(false);
  const {resources,needsAttention} = row;
  return <div className="fo-resources">
    <div className="fo-resource-bar">
      {resources.length ? <button className="fo-expander" onClick={()=>setOpen(!open)} aria-expanded={open}>
        <Package size={16}/>Recursos do serviço ({resources.length})
        {needsAttention>0 && <small>{needsAttention} a conferir</small>}
        <ChevronDown size={15}/>
      </button> : <span>Sem recursos de campo cadastrados</span>}
      <button className="fo-link" onClick={()=>onAction({type:'resource',sectionId:row.sectionId})}>
        {resources.length?'Abrir lista':'Planejar'}<ArrowUpRight size={15}/>
      </button>
    </div>
    {resources.length>0 && <div className={open?'':'fo-folded'}>
      <table aria-label={'Recursos de '+serviceLabel(row.section)}>
        <thead><tr><th>Recurso</th><th>Saldo do serviço</th><th>Estoque</th><th>A cobrir</th></tr></thead>
        <tbody>{resources.map(r=><tr key={r.id}>
          <td>
            <button className="fo-resource-name" onClick={()=>onAction({type:'resource',id:r.id,sectionId:row.sectionId})}
              aria-label={'Editar recurso '+r.name}>{r.name}<PenLine size={11}/></button>
            <small>{[r.category,r.stage].filter(Boolean).join(' · ')}</small>
            {r.warning && <small className="fo-warning">{r.warning}</small>}
          </td>
          <td>{qty(r.balance,r.unit)}</td>
          <td>{qty(r.reserved,r.unit)}</td>
          <td className={r.gap>1e-7?'fo-warning':''}>{qty(r.gap,r.unit)}</td>
        </tr>)}</tbody>
      </table>
      <p className="fo-consumption">O saldo desconta o consumo do serviço. A quantidade a cobrir também desconta o estoque reservado.</p>
    </div>}
  </div>;
}

function Order({row,onAction,area,focused}) {
  const {section,sectionId,unit,state} = row;
  const areaId=area?.id||section.areaId||sectionId;
  const open = type=>onAction({type,sectionId,areaId});
  const plan = {type:'schedule',id:row.id,sectionId};
  const edit = {type:'section',id:sectionId,sectionId};
  const location = section.street || (!section.areaId && section.discipline);
  const sectionBlocked = section.blocked || section.needsQuantityReview;
  const fix = row.blocked ? 'Ver impedimento' : row.late || state==='replan' ? 'Reprogramar' : 'Ver compromisso';
  return <article className={'fo-order'+(focused?' fo-focused':'')} aria-label={serviceLabel(section)}>
    <div className="fo-head">
      <div><h2>{area&&<span className="fo-code">{area.code}</span>}{serviceLabel(section)}</h2>{location && <p>{location}</p>}</div>
      <div className="fo-owner"><UserRound size={16}/>{row.responsible}</div>
      <span className={'fo-state fo-'+state}>{row.complete && <Check size={14}/>}{status[state]}</span>
    </div>
    <div className="fo-body">
      <div className="fo-period">
        <strong>{row.start===row.end ? fullDate(row.start) : shortDate(row.start)+' a '+fullDate(row.end)}</strong>
        <span>Lançado no dia <b>{qty(row.reportedToday,unit)}</b></span>
        <button className="fo-link" onClick={()=>onAction(row.blocked && sectionBlocked ? edit : plan)}>
          <CalendarDays size={15}/>{fix}
        </button>
      </div>
      <dl className="fo-measures">
        <div><dt>Meta do período</dt><dd>{qty(row.quantity,unit)} <small>({goalPercent(row.quantity,section.target)} do serviço)</small></dd></div>
        <div><dt>Aprovado</dt><dd>{qty(row.approved,unit)}</dd></div>
        <div><dt>A conferir</dt><dd className={row.pending>0?'fo-warning':''}>{qty(row.pending,unit)}</dd></div>
        <div><dt>Falta executar</dt><dd>{qty(row.remaining,unit)}</dd></div>
      </dl>
      <div className="fo-actions">
        <div className="fo-locate">
          <button className="fo-btn" onClick={()=>open('sheets')}><FileText size={17}/>Prancha PDF</button>
          <button className="fo-btn" onClick={()=>open('map')}><MapPinned size={17}/>Planta</button>
          <button className="fo-btn fo-guide" onClick={()=>open('vision')}><Navigation size={17}/>Guiar no local</button>
        </div>
        {(row.pending>0||row.canReport)&&<div className="fo-report">
          {row.pending>0 && <button className={'fo-btn'+(row.canReport?'':' fo-primary')} onClick={()=>onAction({type:'diary',sectionId,filter:'Aguardando'})}>
            <ClipboardCheck size={16}/>Conferir medição
          </button>}
          {row.canReport && <button className="fo-btn fo-primary" onClick={()=>onAction({type:'entry',sectionId,team:row.responsible})}>
            <PenLine size={16}/>Registrar execução
          </button>}
        </div>}
      </div>
      {row.note && <p className="fo-note">{row.note}</p>}
      {row.alerts.length>0 && <div className={'fo-alert'+(row.blocked?' fo-danger':'')}>
        <AlertTriangle size={16}/><div>{row.alerts.map((alert,i)=><p key={i}>{alert}</p>)}</div>
      </div>}
      <Resources row={row} onAction={onAction}/>
      <div className="fo-print fo-check">
        <span>{row.blocked?'Providência _______________________':'Executado no dia __________________ '+unit}</span>
        <span>Conferência _______________________</span>
        <span>Observações</span>
      </div>
    </div>
  </article>;
}

function DayAreas({areas,day,owner,onAction}) {
  return <section className="fo-areas" aria-label="Trechos do cronograma">
    <div className="fo-area-heading">
      <h2>Previsões de {fullDate(day)} · {areas.length}</h2>
      {owner && <span>O filtro de responsável se aplica às frentes de serviço.</span>}
    </div>
    <ol>
      {areas.map(a=><li key={a.id} value={a.position}>
        <span className="fo-position" aria-label={'Posição '+a.position}>{a.position}º</span>
        <div>
          <strong>{a.code} · {a.name}</strong>
          <small>{[a.street && a.street!==a.name && a.street,
            a.selection && qty(a.selection.base,a.selection.baseUnit),
            a.services.length ? a.services.length+(a.services.length===1?' serviço':' serviços') : 'Sem serviço cadastrado'
          ].filter(Boolean).join(' · ')}</small>
        </div>
        <div className="fo-area-actions">
          <button className="fo-link" aria-label={'Localizar '+a.name+' na planta'} onClick={()=>onAction({type:'areaMap',id:a.id})}>
            <MapPinned size={15}/>Planta
          </button>
          {a.services.length>0&&<button className="fo-link" aria-label={'Programar serviços de '+a.name}
            onClick={()=>onAction({type:'schedule',areaId:a.id,day})}><CalendarPlus size={15}/>Programar</button>}
          <button className="fo-link" aria-label={'Abrir serviços de '+a.name} onClick={()=>onAction({type:'sections',id:a.id})}>
            {a.services.length?'Serviços':'Abrir trecho'}<ArrowUpRight size={15}/>
          </button>
        </div>
      </li>)}
    </ol>
  </section>;
}

export default function FieldOrder({data,onAction,date,onDateChange,sectionId,areaId}) {
  const [owner,setOwner] = useState('');
  const [showWeek,toggleWeek] = useState(false);
  const [openDay,toggleAreas] = useState('');
  const now = today(), day = date || now;
  const {people,week,areas,orders} = useMemo(()=>fieldOrder(data,day,now,owner),[data,day,now,owner]);
  // An order may span several days, even if the area's forecast is elsewhere.
  const byService=useMemo(()=>{
    const index=new Map();
    for(const area of areaRows(data))for(const service of area.services)index.set(service.id,area);
    return index;
  },[data]);
  const focused=orders.find(r=>sectionId?r.sectionId===sectionId:areaId&&byService.get(r.sectionId)?.id===areaId);
  const goPlan = ()=>onAction({type:'schedule',day,areaId:focused?byService.get(focused.sectionId)?.id:areas.length===1?areas[0].id:undefined});
  const expanded=openDay===day;
  const nextDay=!orders.length&&week.find(d=>d.day>day&&d.total>0)?.day;
  return <div className="field-order">
    <div className="fo-controls">
      <div className="fo-toolbar">
        <div className="fo-dates">
          <button className="fo-btn" aria-label="Dia anterior" onClick={()=>onDateChange(shiftDay(day,-1))}><ChevronLeft size={17}/></button>
          <label className="fo-date">
            <input aria-label="Data da ordem" type="date" lang="pt-BR" value={day}
              onChange={e=>{if(e.target.value)onDateChange(e.target.value);}}/>
            <span aria-hidden="true">{fullDate(day)}</span>
          </label>
          <button className="fo-btn" aria-label="Próximo dia" onClick={()=>onDateChange(shiftDay(day,1))}><ChevronRight size={17}/></button>
          <button className="fo-btn" onClick={()=>onDateChange(now)}>Hoje</button>
        </div>
        <button className="fo-btn fo-toggle-week" aria-expanded={showWeek} onClick={()=>toggleWeek(!showWeek)}>
          Semana <ChevronDown size={15}/>
        </button>
        <select aria-label="Responsável da ordem" value={owner} onChange={e=>setOwner(e.target.value)}>
          <option value="">Toda a equipe</option>
          {owner && !people.includes(owner) && <option value={owner}>{owner}</option>}
          {people.map(name=><option key={name}>{name}</option>)}
        </select>
        <button className="fo-btn fo-print-button" disabled={!orders.length&&!areas.length} aria-label="Imprimir / PDF"
          title="Imprimir a ordem do dia ou salvar em PDF"
          onClick={()=>window.MannyAndroid?.printDocument?window.MannyAndroid.printDocument():window.print()}>
          <Printer size={16}/><span>Imprimir / PDF</span>
        </button>
      </div>
      {showWeek&&<div className="fo-week" aria-label="Previsões e ordens por dia">
        {week.map(({day:d,total,areaCount},i)=><button key={d} onClick={()=>onDateChange(d)} aria-pressed={d===day}
          aria-label={days[i]+' '+fullDate(d)+' · '+areaCount+(areaCount===1?' previsão':' previsões')+' · '+total+' '+(total===1?'ordem':'ordens')}>
          <span>{days[i]} <b>{d.slice(-2)}</b></span>
          <small>{total} {total===1?'ordem':'ordens'}</small>
          <small>{areaCount} {areaCount===1?'trecho':'trechos'}</small>
        </button>)}
      </div>}
    </div>
    <div className="fo-print fo-title"><strong><img src="/icon.svg" alt="" width="24" height="24"/>Manny Obras · Ordem do dia</strong><strong>{fullDate(day)}</strong>
      <span>{data.name}{data.demo?' · Demonstração':''}</span>{orders.length>0 && <span>{owner || 'Todos os responsáveis'}</span>}
    </div>
    {orders.length ? <>
      <div className="fo-caption">
        <b role="status">{orders.length} {orders.length===1?'ordem':'ordens'} {day===now?'para hoje':'em '+fullDate(day)}</b>
        {areas.length>0&&<button className="fo-link" aria-expanded={expanded} onClick={()=>toggleAreas(expanded?'':day)}>
          {areas.length} {areas.length===1?'trecho previsto':'trechos previstos'} <ChevronDown size={15}/>
        </button>}
        <button className="fo-link" onClick={goPlan}><CalendarPlus size={16}/>Planejamento</button>
      </div>
      {areas.length>0&&<div className={expanded?'':'fo-folded'}><DayAreas {...{areas,day,owner,onAction}}/></div>}
      <div className="fo-stack">
        {orders.map(row=><Order key={row.id} row={row} area={byService.get(row.sectionId)} focused={row===focused} onAction={onAction}/>)}
      </div>
      <p className="fo-explain">Posição em {fullDate(now)}. A quantidade lançada inclui medições a conferir.</p>
    </> : <>
      <div className={'fo-empty'+(areas.length?' fo-no-orders':'')}>
        {!areas.length && <ListChecks size={30}/>}
        <h2>{owner?'Sem ordens para este responsável':areas.length?'Há previsão de trecho, mas falta programar o serviço':'Sem ordens para '+fullDate(day)}</h2>
        {!areas.length && <p>{owner?'Troque o responsável ou consulte a semana.':'No planejamento, escolha o trecho e confirme data, meta e equipe para gerar uma ordem.'}</p>}
        {owner && <button className="fo-btn" onClick={()=>setOwner('')}>Mostrar todos</button>}
        {nextDay&&<button className="fo-btn" onClick={()=>onDateChange(nextDay)}>Ver ordens de {shortDate(nextDay)}<ChevronRight size={16}/></button>}
        <button className="fo-btn fo-primary" onClick={goPlan}><CalendarDays size={16}/>Abrir planejamento</button>
      </div>
      {areas.length>0&&<DayAreas {...{areas,day,owner,onAction}}/>}
    </>}
  </div>;
}
