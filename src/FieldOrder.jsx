import {serviceLabel} from './serviceLabel.js';
import React,{useMemo,useState} from 'react';
import {
  AlertTriangle, CalendarDays, Check, ChevronDown, ChevronLeft, ChevronRight,
  ClipboardCheck, ListChecks, MapPinned, Package, PenLine, ArrowUpRight, Printer, UserRound
} from 'lucide-react';
import {today} from './model.js';
import {shiftDay} from './schedule.js';
import {goalPercent} from './commitmentGoal.js';
import {fieldOrder} from './fieldOrder.js';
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
  const [open,setOpen] = useState(true);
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
    </div>}
  </div>;
}

function Order({row,onAction}) {
  const {section,sectionId,unit,state} = row;
  const plan = {type:'schedule',id:row.id,sectionId};
  const edit = {type:'section',id:sectionId,sectionId};
  const location = section.street || (!section.areaId && section.discipline);
  const sectionBlocked = section.blocked || section.needsQuantityReview;
  const fix = row.blocked ? 'Ver impedimento' : row.late || state==='replan' ? 'Reprogramar' : 'Ver compromisso';
  return <article className="fo-order">
    <div className="fo-head">
      <div><h2>{serviceLabel(section)}</h2>{location && <p>{location}</p>}</div>
      <div className="fo-owner"><UserRound size={16}/>{row.responsible}</div>
      <span className={'fo-state fo-'+state}>{row.complete && <Check size={14}/>}{status[state]}</span>
    </div>
    <div className="fo-body">
      <div className="fo-period">
        <strong>{row.start===row.end ? fullDate(row.start) : shortDate(row.start)+' a '+fullDate(row.end)}</strong>
        <span>Informado no dia <b>{qty(row.reportedToday,unit)}</b></span>
      </div>
      <dl className="fo-measures">
        <div><dt>Meta do período</dt><dd>{qty(row.quantity,unit)} <small>({goalPercent(row.quantity,section.target)} do serviço)</small></dd></div>
        <div><dt>Aprovado</dt><dd>{qty(row.approved,unit)}</dd></div>
        <div><dt>A conferir</dt><dd className={row.pending>0?'fo-warning':''}>{qty(row.pending,unit)}</dd></div>
        <div><dt>Falta executar</dt><dd>{qty(row.remaining,unit)}</dd></div>
      </dl>
      {row.note && <p className="fo-note">{row.note}</p>}
      {row.alerts.length>0 && <div className={'fo-alert'+(row.blocked?' fo-danger':'')}>
        <AlertTriangle size={16}/><div>{row.alerts.map((alert,i)=><p key={i}>{alert}</p>)}</div>
      </div>}
      <div className="fo-actions">
        {(section.points?.length>1 || section.areaId || section.takeoff) && <button className="fo-link" onClick={()=>onAction({type:'map',sectionId})}>
          <MapPinned size={16}/>Planta
        </button>}
        <button className="fo-link" onClick={()=>onAction(row.blocked && sectionBlocked ? edit : plan)}>
          <CalendarDays size={16}/>{fix}
        </button>
        {row.pending>0 && <button className="fo-btn" onClick={()=>onAction({type:'diary',sectionId,filter:'Aguardando'})}>
          <ClipboardCheck size={16}/>Conferir medição
        </button>}
        {row.canReport && <button className="fo-btn fo-primary" onClick={()=>onAction({type:'entry',sectionId,team:row.responsible})}>
          <PenLine size={16}/>Registrar execução
        </button>}
      </div>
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
      <h2>Trechos de {fullDate(day)} · {areas.length}</h2>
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
          <button className="fo-link" aria-label={'Abrir serviços de '+a.name} onClick={()=>onAction({type:'sections',id:a.id})}>
            {a.services.length?'Serviços':'Abrir trecho'}<ArrowUpRight size={15}/>
          </button>
        </div>
      </li>)}
    </ol>
  </section>;
}

export default function FieldOrder({data,onAction,date,onDateChange}) {
  const [owner,setOwner] = useState('');
  const now = today(), day = date || now;
  const {people,week,areas,orders} = useMemo(()=>fieldOrder(data,day,now,owner),[data,day,now,owner]);
  const goPlan = ()=>onAction({type:'schedule',day,areaId:areas[0]?.id});
  return <div className="field-order">
    <div className="fo-controls">
      <div className="fo-toolbar">
        <div className="fo-dates">
          <button className="fo-btn" aria-label="Dia anterior" onClick={()=>onDateChange(shiftDay(day,-1))}><ChevronLeft size={17}/></button>
          <input aria-label="Data da ordem" type="date" value={day} onChange={e=>{if(e.target.value)onDateChange(e.target.value);}}/>
          <button className="fo-btn" aria-label="Próximo dia" onClick={()=>onDateChange(shiftDay(day,1))}><ChevronRight size={17}/></button>
          <button className="fo-btn" onClick={()=>onDateChange(now)}>Hoje</button>
        </div>
        <select aria-label="Responsável da ordem" value={owner} onChange={e=>setOwner(e.target.value)}>
          <option value="">Toda a equipe</option>
          {owner && !people.includes(owner) && <option value={owner}>{owner}</option>}
          {people.map(name=><option key={name}>{name}</option>)}
        </select>
        <button className="fo-btn fo-primary" disabled={!orders.length&&!areas.length} onClick={()=>window.MannyAndroid?.printDocument?window.MannyAndroid.printDocument():window.print()}>
          <Printer size={16}/>Imprimir / PDF
        </button>
      </div>
      <div className="fo-week" aria-label="Trechos e frentes por dia">
        {week.map(({day:d,total,areaCount},i)=><button key={d} onClick={()=>onDateChange(d)} aria-pressed={d===day}
          aria-label={days[i]+' '+fullDate(d)+' · '+areaCount+(areaCount===1?' trecho':' trechos')+' · '+total+' '+(total===1?'frente':'frentes')}>
          <span>{days[i]} <b>{d.slice(-2)}</b></span>
          <small>{areaCount} {areaCount===1?'trecho':'trechos'}</small>
          <small>{total} {total===1?'frente':'frentes'}</small>
        </button>)}
      </div>
    </div>
    <div className="fo-print fo-title"><strong><img src="/icon.svg" alt="" width="24" height="24"/>Manny Obras · Ordem do dia</strong><strong>{fullDate(day)}</strong>
      <span>{data.name}{data.demo?' · Demonstração':''}</span>{orders.length>0 && <span>{owner || 'Todos os responsáveis'}</span>}
    </div>
    {areas.length>0 && <DayAreas {...{areas,day,owner,onAction}}/>}
    {orders.length ? <>
      <div className="fo-caption" role="status">
        <b>{orders.length} {orders.length===1?'frente programada':'frentes programadas'} em {fullDate(day)}</b>
        <p>Posição de {fullDate(now)}. A produção informada inclui medições pendentes. O saldo do serviço desconta o consumo. A quantidade a cobrir desconta também o estoque reservado.</p>
      </div>
      {orders.map(row=><Order key={row.id} row={row} onAction={onAction}/>)}
    </> : <div className={'fo-empty'+(areas.length?' fo-no-orders':'')}>
      {!areas.length && <ListChecks size={30}/>}
      <h2>{owner?'Sem frentes para este responsável':areas.length?'Sem compromissos de serviço neste dia':'Sem frentes para '+fullDate(day)}</h2>
      {!areas.length && <p>{owner?'Troque o responsável ou consulte a programação da semana.':'Crie um compromisso no planejamento para gerar a ordem de campo.'}</p>}
      {owner && <button className="fo-btn" onClick={()=>setOwner('')}>Mostrar todos</button>}
      <button className="fo-btn fo-primary" onClick={goPlan}><CalendarDays size={16}/>Abrir planejamento</button>
    </div>}
  </div>;
}
