import {serviceLabel} from './serviceLabel.js';
import React, {useEffect, useMemo, useState} from 'react';
import {
  AlertCircle, ArrowRight, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight,
  CircleCheck, Clock3, Download, HardHat, Map as MapIcon, Pencil, Plus, Trash2
} from 'lucide-react';
import {Field, Modal} from './Forms.jsx';
import {download, quantityText as num, today} from './model.js';
import {
  dayCount, removeCommitment, saveCommitment, scheduleAllowance,
  scheduleCSV, shiftDay, weeklySchedule
} from './schedule.js';
import './schedule.css';

const dayNames = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const dateLabel = value => value.slice(8) + '/' + value.slice(5,7);
const period = row => row.start===row.end ? dateLabel(row.start) : dateLabel(row.start)+' – '+dateLabel(row.end);
const qty = (value, row) => num(value)+' '+row.unit;
const toDate = day => new Date(day+'T12:00:00Z');
function weekLabel(week) {
  const format = (day, month, year) => toDate(day).toLocaleDateString('pt-BR',{
    day:'2-digit',month:month?'short':undefined,year:year?'numeric':undefined,timeZone:'UTC'
  }).replaceAll(' de ',' ').replaceAll('.','');
  return format(week.start,week.start.slice(0,7)!==week.end.slice(0,7),week.start.slice(0,4)!==week.end.slice(0,4))+
    ' – '+format(week.end,true,true);
}

function status(row, now) {
  if (row.complete) return ['done','Cumprido'];
  if (row.blocked) return ['hold','Impedido'];
  if (row.late) return ['late','Em atraso'];
  if (row.pending>0 && !row.remaining) return ['wait','A conferir'];
  if (row.dueToday) return ['wait','Vence hoje'];
  if (row.start>now) return ['plan','Programado'];
  return ['active',row.approved || row.pending ? 'Em execução' : 'A iniciar'];
}

function Row({row, week, now, show}) {
  const [color,text] = status(row,now);
  const start = Math.max(0,week.days.indexOf(row.start));
  const end = row.end>week.end ? 6 : week.days.indexOf(row.end);
  const progress = value => Math.min(100,Math.round(value/row.quantity*100))+'%';
  return <button type="button" className={'sc-line sc-'+color} onClick={show}>
    <span className="sc-ident" title={[serviceLabel(row.section),row.section.street,row.responsible].filter(Boolean).join(' · ')}>
      <strong style={row.section.areaId?{whiteSpace:'normal',overflowWrap:'anywhere'}:undefined}>{serviceLabel(row.section)}</strong>
      <span>{[row.section.street,row.responsible].filter(Boolean).join(' · ')}</span>
      <small>{period(row)}</small>
    </span>
    <span className="sc-track" aria-label={'Período '+period(row)}>
      {week.days.map((day,index)=><span key={day} style={{gridColumn:index+1}} className={day===now?'is-today':''}/>)}
      <span className="sc-bar" style={{gridColumn:(start+1)+' / '+(end+2)}}>
        <i style={{width:progress(row.approved)}}/>
        <span>{row.complete ? <Check size={16}/> : start!==end ? qty(row.quantity,row) : num(row.quantity)}</span>
      </span>
    </span>
    <span className="sc-volume">
      <b>{num(row.approved)}</b> / {qty(row.quantity,row)}
      <small>{row.pending>0 ? '+'+qty(row.pending,row)+' a conferir' : row.complete ? 'Meta atingida' :
        row.pace!=null ? qty(row.pace,row)+'/dia' : qty(row.remaining,row)+' em aberto'}</small>
    </span>
    <span className="sc-state">
      <span className="sc-flag">{text}</span>
      {row.blocked && <small>{row.reason}</small>}
      {!row.blocked && !row.complete && <small>{row.overBooked ? 'Rever saldo' : row.overCapacity ? 'Acima da capacidade' :
        row.afterDeadline ? 'Após o prazo' : row.shortage ? 'Ver estoque' : ''}</small>}
    </span>
    <ChevronRight className="sc-open" size={17}/>
  </button>;
}

function Details({row, original, now, close, edit, replan, onAction, data}) {
  const [color,text] = status(row,now);
  const expired = row.end<now;
  const origin = data.schedule.find(r=>r.id===row.originId);
  const action = (type,id) => {
    close();
    const extra = type==='entry' ? {team:row.responsible} : type==='diary' ? {filter:'Aguardando'} : {};
    onAction({type,id,sectionId:type==='section'?id:row.sectionId,...extra});
  };
  const records = data.entries.filter(e=>e.sectionId===row.sectionId && e.date>=row.start && e.date<=row.end &&
    e.date<=now && e.state!=='rejected').sort((a,b)=>b.date.localeCompare(a.date));
  return <Modal title={serviceLabel(row.section)} subtitle={[row.section.street,period(row),row.responsible].filter(Boolean).join(' · ')} wide onClose={close}>
    <div className={'sc-details sc-'+color}>
      <div className="sc-between">
        <span className="sc-flag">{text}</span>
        <button className="text-button" onClick={()=>action('map')}><MapIcon size={15}/>Ver na planta</button>
      </div>
      <div className="sc-facts">
        {[['Meta',row.quantity],['Aprovado',row.approved],['A conferir',row.pending],['Falta executar',row.remaining]].map(([label,n])=>
          <div key={label}><span>{label}</span><b>{qty(n,row)}</b></div>)}
      </div>
      {!!row.daysLeft && !!row.remaining && <p>Para cumprir a meta, a equipe precisa executar <b>{qty(row.pace,row)}/dia</b> em {row.daysLeft===1?'um dia':row.daysLeft+' dias corridos'}.
        {row.capacity ? ' Capacidade informada de '+qty(row.capacity,row)+'/dia.' : ''}</p>}
      {row.overCapacity && <p className="sc-alert">O ritmo necessário supera a capacidade informada. Reveja o prazo ou reforce a equipe.</p>}
      {row.balance.measuredDays>0 && <p>Produção média do serviço de <b>{qty(row.balance.average,row)}/dia</b>, considerando somente os dias com medição aprovada.</p>}
      {row.overBooked && <p className="sc-alert">Os compromissos em aberto superam o saldo físico do serviço. Confira as metas e os lançamentos fora do período.</p>}
      {row.afterDeadline && <p className="sc-alert">A entrega ultrapassa o prazo do serviço em {dateLabel(row.section.deadline)}.</p>}
      {row.reason && <p className="sc-alert">{row.reason}</p>}
      {row.predecessor && <button className="text-button" onClick={()=>action('section',row.predecessor.id)}>
        {row.waiting?'Ver pré-requisito':'Pré-requisito cumprido'} · {serviceLabel(row.predecessor)}<ArrowRight size={14}/>
      </button>}
      {origin && <p>Saldo reprogramado do período de {period(origin)}.</p>}
      {row.transferred>0 && <p>Já foram reprogramados {qty(row.transferred,row)} deste compromisso.</p>}
      {row.note && <p>{row.note}</p>}
      <div className="sc-between"><h3>Medições no período</h3>
        <button className="text-button" onClick={()=>action('section',row.sectionId)}>{row.section.areaId?'Editar serviço':'Editar trecho'}<ChevronRight size={15}/></button>
      </div>
      {records.length ? records.map(e=><div className="sc-record" key={e.id}>
        <span>{dateLabel(e.date)} · {e.team || row.responsible}<small>{e.note}</small></span>
        <b>{qty(e.quantity,row)}</b><span>{e.state==='approved'?'Aprovado':'A conferir'}</span>
      </div>) : <p>Nenhuma medição lançada para estas datas.</p>}
      {row.pending>0 && <button className="text-button" onClick={()=>action('diary')}>Conferir medições pendentes do serviço <ArrowRight size={14}/></button>}
      <div className="sc-between"><h3>Materiais do serviço</h3>
        <button className="text-button" onClick={()=>action('resource')}>Ver recursos<ChevronRight size={15}/></button>
      </div>
      {expired ? <p>O período encerrou. Consulte o estoque atual na tela de recursos.</p> : row.materials.length ? <>
        {row.materials.map(m=><button className="sc-record" key={m.id} onClick={()=>action('resource',m.id)}>
          <span>{m.name}<small>{m.available==null?'Estoque a conferir':'Estoque de '+qty(m.stock,m)} · Necessidade de {qty(m.demand,m)}</small>
            {m.reservedStock>0 && <small>Outros compromissos anteriores requerem {qty(m.reservedStock,m)}.</small>}
            {m.checkBudget && <small>Confira o consumo e a quantidade orçada.</small>}
          </span>
          <b className={m.missing>0?'sc-missing':''}>{m.missing==null || !m.quantity ? 'Conferir' : m.missing>0 ? 'Déficit de '+qty(m.missing,m) : 'Sem déficit'}</b>
          <ChevronRight size={15}/>
        </button>)}
        <p>Estimativa proporcional à meta sem lançamento, com base nos quantitativos orçados. O saldo considera primeiro os compromissos anteriores em aberto.</p>
      </> : <p>Cadastre os materiais para comparar estoque e consumo previsto.</p>}
      <div className="sc-buttons">
        {!expired && <button className="btn secondary" onClick={()=>edit(original)}><Pencil size={15}/>Editar compromisso</button>}
        {expired && row.transferable>0 && <button className="btn secondary" onClick={()=>replan(row)}><CalendarPlus size={15}/>Reprogramar saldo</button>}
        {!expired && row.start<=now && !row.blocked && row.remaining>0 && row.balance.remaining>0 && <button className="btn primary" onClick={()=>action('entry')}><HardHat size={16}/>Registrar execução</button>}
      </div>
    </div>
  </Modal>;
}

function Editor({initial,data,close,save,now}) {
  const [f,set] = useState(initial);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [removing,remove] = useState(false);
  const allowance = scheduleAllowance(data,f,now);
  const section = allowance?.section;
  const progress = !!initial.id && !!scheduleAllowance(data,initial,now)?.period.reported;
  const hasServices = data.sections.some(s=>s.areaId);
  const options = data.sections.map(s=>({value:s.id,label:[serviceLabel(s),s.street].filter(Boolean).join(' · ')}));
  const days = dayCount(f.start>now?f.start:now,f.end);
  const rhythm = days>0 && allowance ? Math.max(0,Number(f.quantity)-allowance.period.reported)/days : 0;
  const change = next => {
    setError('');
    if (next.sectionId!==f.sectionId) {
      const s = data.sections.find(s=>s.id===next.sectionId);
      next = {...next,responsible:s?.responsible||'',predecessorId:'',capacity:'',quantity:''};
    }
    if (next.start!==f.start && (next.start>f.end || f.end===f.start)) next.end=next.start;
    set(next);
  };
  const field=(name,label,props={})=><Field {...props} label={label} name={name} form={f} set={change}/>;
  const submit = async e=>{
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!section) throw Error(hasServices?'Selecione o trecho e o serviço.':'Selecione o trecho.');
      const next = removing ? removeCommitment(data,f.id,now) : saveCommitment(data,f,now);
      const verb = removing?'Excluído':f.id?'Atualizado':f.originId?'Reprogramado':'Planejado';
      const action = verb+' · '+serviceLabel(section)+' · '+period(f)+' · '+qty(f.quantity,section)+' · '+f.responsible+
        (f.blocked?' · Impedimento de '+f.reason:'')+(f.note?' · '+f.note:'');
      await save(next,action,f.id || next.schedule.at(-1).id,removing);
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  };
  const title = removing ? 'Excluir compromisso?' : f.id ? 'Editar compromisso' : f.originId ? 'Reprogramar saldo' : 'Novo compromisso';
  return <Modal title={title} wide onClose={()=>{if(!busy)close();}}>
    <form className="sc-editor" onSubmit={submit}>
      {removing ? <p>Excluir {qty(f.quantity,section)} de {serviceLabel(section)} em {period(f)}? O histórico de medições será mantido.</p> :
      <>
        {f.id || f.originId ? <h3>{serviceLabel(section)}</h3> : field('sectionId',hasServices?'Trecho e serviço':'Trecho',{options,required:true})}
        {section && <div className="sc-hint">
          <b>{allowance.overlap?'Intervalo já reservado':qty(allowance.maximum,section)+' disponíveis para a meta'}</b>
          <span>{qty(section.target,section)} previstos · {qty(allowance.approved,section)} aprovados · {qty(allowance.pending,section)} a conferir · {qty(allowance.reserved,section)} em outros compromissos</span>
          {allowance.period.reported>0 && <span>A meta inclui {qty(allowance.period.reported,section)} já lançados neste intervalo.</span>}
          {allowance.average!=null && <span>Média do serviço de {qty(allowance.average,section)}/dia nos dias com medição aprovada.</span>}
          {section.needsQuantityReview && <span>Confira antes o quantitativo no cadastro do serviço.</span>}
        </div>}
        {progress ? <p>Meta de <b>{qty(f.quantity,section)}</b> em {period(f)}. As datas e a meta estão preservadas porque há medições no período.</p> :
          <div className="form-grid">
            {field('start','Início',{type:'date',required:true})}
            {field('end','Entrega',{type:'date',required:true,min:f.start>now?f.start:now})}
          </div>}
        <div className="form-grid">
          {!progress && field('quantity','Meta ('+(section?.unit||'un')+')',{type:'number',required:true,step:'any',min:0})}
          {field('capacity','Capacidade ('+(section?.unit||'un')+'/dia)',{type:'number',min:0,step:'any',placeholder:'Ritmo da equipe'})}
          {field('responsible','Responsável',{required:true})}
          {field('predecessorId',hasServices?'Serviço a concluir antes':'Trecho a concluir antes',{options:options.filter(o=>o.value!==f.sectionId)})}
        </div>
        {rhythm>0 && <p>Ritmo mínimo de <b>{qty(rhythm,section)}/dia</b> em {days} {days===1?'dia corrido':'dias corridos'}.
          {Number(f.capacity)>0 && rhythm>Number(f.capacity) && ' A capacidade informada é insuficiente.'}</p>}
        {allowance?.overlap ? <p className="sc-alert">Já há compromisso para este serviço em {period(allowance.overlap)}.</p> :
          allowance?.shared && <p className="sc-alert">{f.responsible} também responde por {serviceLabel(data.sections.find(s=>s.id===allowance.shared.sectionId))} em {period(allowance.shared)}. Confira a disponibilidade.</p>}
        {section?.blocked && <p className="sc-alert">Impedimento do serviço · {section.blockReason || 'Consulte o cadastro do serviço.'}</p>}
        <label className="check"><input type="checkbox" checked={!!f.blocked} onChange={e=>change({...f,blocked:e.target.checked})}/>Impedimento neste compromisso</label>
        {f.blocked && field('reason','Motivo do impedimento',{required:true,placeholder:'O que precisa ser liberado?'})}
        {field('note',f.originId?'Motivo da reprogramação e providência':'Providências e observações',{required:!!f.originId,placeholder:'Ação combinada com a equipe'})}
      </>}
      {error && <div role="alert" className="form-error">{error}</div>}
      <div className="sc-buttons">
        {f.id && !progress && !removing && <button className="btn secondary sc-delete" type="button" disabled={busy} onClick={()=>{remove(true);setError('');}}><Trash2 size={15}/>Excluir</button>}
        <button className="btn secondary" type="button" disabled={busy} onClick={()=>removing?remove(false):close()}>Cancelar</button>
        <button className={'btn '+(removing?'danger':'primary')} disabled={busy}>{busy?'Salvando…':removing?'Confirmar exclusão':'Salvar compromisso'}</button>
      </div>
    </form>
  </Modal>;
}

const filters = {
  'Todos': ()=>true,
  'Vencem hoje': r=>r.dueToday,
  'Em atraso': r=>r.late,
  'Impedidos': r=>r.blocked,
  'A conferir': r=>r.pending>0,
  'Falta de material': r=>!r.complete && r.shortage,
  'Rever recursos': r=>!r.complete && (r.shortage || r.overCapacity || r.overBooked || !r.resources.length ||
    r.materials.some(m=>m.checkBudget || m.missing==null)),
  'Cumpridos': r=>r.complete
};

export default function Schedule({data,onSave,onAction,focusId,initialFilter,initialDay}) {
  const now = today();
  const [anchor,setAnchor] = useState(initialDay||now);
  const [filter,setFilter] = useState(filters[initialFilter]?initialFilter:'Todos');
  const [owner,setOwner] = useState('');
  const [selected,select] = useState(null);
  const [initial,edit] = useState(null);
  const [message,notify] = useState('');
  const week = useMemo(()=>weeklySchedule(data,now,anchor),[data,now,anchor]);
  const owners = [...new Set(week.rows.map(r=>r.responsible))].sort();
  const rows = week.rows.filter(r=>(!owner || owner===r.responsible) && filters[filter](r));
  const clear = () => {setFilter('Todos');setOwner('');};
  const jump = date => {if(date){setAnchor(date);clear();notify('');}};
  const row = week.rows.find(r=>r.id===selected);
  const sections = data.sections;
  const firstAction = data.workAreas?.length?'Adicionar serviço':'Definir trecho';
  const create = (start,sectionId) => {
    const section = sections.find(s=>s.id===sectionId) || sections.find(s=>{
      if(s.needsQuantityReview || s.blocked) return false;
      const a=scheduleAllowance(data,{sectionId:s.id,start,end:start},now);
      return !a.overlap && a.free>0;
    }) || sections.find(s=>!s.needsQuantityReview) || sections[0];
    if (!section) return onAction({type:data.workAreas?.length?'sections':'define'});
    edit({sectionId:section.id,start,end:start<now?now:start,responsible:section.responsible||''});
  };
  useEffect(()=>{
    if(!focusId) return;
    const found = data.schedule?.find(r=>r.id===focusId) || week.rows.find(r=>r.sectionId===focusId);
    if (found) {jump(found.start);select(found.id);}
    else if (data.sections.some(s=>s.id===focusId)) create(now,focusId);
  },[focusId]);
  const replan = r => {
    const start = now;
    const original = data.schedule.find(p=>p.id===r.id);
    const input = {...original,id:undefined,originId:r.id,start,end:shiftDay(start,dayCount(r.start,r.end)-1),note:''};
    select(null);
    edit({...input,quantity:r.transferable});
  };
  const save = async (next,action,id,removed)=>{
    await onSave(next,action);
    const saved = next.schedule.find(p=>p.id===id);
    edit(null);select(null);
    jump(saved?.start || anchor);
    notify(removed?'Compromisso excluído.':'Compromisso salvo na programação.');
  };
  const defaultStart = week.end<now ? now : week.start>now ? week.start : now;
  return <section className="sc" aria-label="Programação semanal">
    <div className="sc-command">
      <div className="sc-dates">
        <button className="sc-icon" aria-label="Semana anterior" onClick={()=>jump(shiftDay(week.start,-7))}><ChevronLeft size={18}/></button>
        <label className="sc-calendar"><CalendarDays size={17}/>{weekLabel(week)}
          <input type="date" aria-label="Escolher semana pela data" value={anchor} onChange={e=>jump(e.target.value)}/>
        </label>
        <button className="sc-icon" aria-label="Próxima semana" onClick={()=>jump(shiftDay(week.start,7))}><ChevronRight size={18}/></button>
        <button className="btn secondary small" onClick={()=>jump(now)}>Hoje</button>
      </div>
      <div className="sc-buttons">
        <button className="btn secondary" aria-label="Exportar CSV da programação filtrada" disabled={!rows.length} onClick={()=>download('planejamento-'+week.start+'.csv',scheduleCSV(rows),'text/csv;charset=utf-8')}><Download size={16}/>CSV</button>
        <button className="btn primary" onClick={()=>create(defaultStart)}><Plus size={16}/>{sections.length?'Novo compromisso':firstAction}</button>
      </div>
    </div>
    {message && <p className="sc-message" role="status"><Check size={16}/>{message}</p>}
    <div className="sc-summary">
      <div><span><CalendarDays size={16}/>Compromissos</span><b>{week.total}</b><small>{week.completed} {week.completed===1?'cumprido':'cumpridos'}</small></div>
      <div><span><CircleCheck size={16}/>PPC da semana</span><b>{week.ppc===null?'—':week.ppc+'%'}</b>
        <small>{week.closed?week.met+' de '+week.closed+(week.closed===1?' meta':' metas'):'Sem prazos encerrados'}</small></div>
      <div><span><Clock3 size={16}/>Em atraso</span><b>{week.late}</b><small>{week.dueToday} {week.dueToday===1?'vence':'vencem'} hoje</small></div>
      <div><span><AlertCircle size={16}/>Impedidos</span><b>{week.blocked}</b><small>{week.rows.filter(r=>r.shortage).length} com déficit de estoque</small></div>
    </div>
    <div className="sc-board">
      <div className="sc-filters">
        <h2>Agenda de campo <small>{rows.length} de {week.total}</small></h2>
        <select aria-label="Filtrar por responsável" value={owner} onChange={e=>setOwner(e.target.value)}>
          <option value="">Todos os responsáveis</option>{owners.map(name=><option key={name}>{name}</option>)}
        </select>
        <select aria-label="Filtrar compromissos" value={filter} onChange={e=>setFilter(e.target.value)}>
          {Object.keys(filters).map(key=><option key={key} value={key}>{key==='Todos'?'Todas as situações':key}</option>)}
        </select>
      </div>
      <div className="sc-head">
        <span>Trecho, serviço e responsável</span>
        <div className="sc-track">{week.days.map((day,i)=><button key={day} className={day===now?'is-today':''}
          aria-label={'Programar para '+dateLabel(day)} title={'Programar em '+dateLabel(day)} onClick={()=>create(day)}>
          {dayNames[i]}<b>{day.slice(-2)}</b></button>)}</div>
        <span>Aprovado / meta</span><span>Situação</span>
      </div>
      {rows.map(r=><Row key={r.id} row={r} week={week} now={now} show={()=>select(r.id)}/>)}
      {!rows.length && <div className="sc-empty">
        <CalendarPlus size={28}/>
        <h3>{week.total?'Nenhum compromisso com estes filtros':'Semana sem compromissos'}</h3>
        <button className="text-button" onClick={week.total?clear:()=>create(defaultStart)}>
          {week.total?'Limpar filtros':sections.length?'Programar um serviço':firstAction}<ArrowRight size={15}/>
        </button>
      </div>}
      <p className="sc-foot">O PPC é o percentual de compromissos cumpridos entre os que encerraram nesta semana antes de hoje. Conta apenas a produção aprovada no serviço com data de execução dentro do compromisso.</p>
    </div>
    {row && !initial && <Details {...{row,now,data,onAction,replan}} original={data.schedule.find(r=>r.id===row.id)} close={()=>select(null)} edit={edit}/>}
    {initial && <Editor {...{initial,data,save,now}} close={()=>edit(null)}/>}
  </section>;
}
