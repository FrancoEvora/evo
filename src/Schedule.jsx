import {areaRows} from './workAreas.js';
import {areaLabel,areaQuantity,filters,scheduleCatalog,scheduleFocus,scheduleLabel,scheduleView} from './scheduleAreas.js';
import React, {useEffect, useMemo, useRef, useState} from 'react';
import {crewName,followsOrder,orderDraft,saveFieldOrder} from './scheduleOrder.js';
import AreaCalendar from './AreaCalendar.jsx';
import {
  AlertCircle, ArrowRight, ArrowLeftRight, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight,
  CircleCheck, Clock3, Download, HardHat, Map as MapIcon, Pencil, Plus, Trash2, Layers, Calculator
} from 'lucide-react';
import {Field, Modal} from './Forms.jsx';
import {download, quantityText as num, today} from './model.js';
import {
  dayCount, removeCommitment, scheduleAllowance,
  scheduleCSV, shiftDay, weeklySchedule
} from './schedule.js';
import {commitmentGoal,goalNumber,goalPercent} from './commitmentGoal.js';
import {areaDrawings,scopeSchedule,serviceOrigin} from './areaDrawings.js';
import {dependencyDraft} from './dependencyReview.js';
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

function Row({row, week, now, show, catalog}) {
  const [color,text] = status(row,now);
  const label = scheduleLabel(catalog,row.section);
  const start = Math.max(0,week.days.indexOf(row.start));
  const end = row.end>week.end ? 6 : week.days.indexOf(row.end);
  const progress = value => Math.min(100,Math.round(value/row.quantity*100))+'%';
  return <button type="button" className={'sc-line sc-'+color} onClick={show}>
    <span className="sc-ident" title={[label,row.section.street,row.responsible].filter(Boolean).join(' · ')}>
      <strong>{label}</strong>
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
      <small className="sc-share">Meta de {goalPercent(row.quantity,row.section.target)} do serviço</small>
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

function Details({row, original, now, close, edit, replan, onAction, data, catalog}) {
  const [color,text] = status(row,now);
  const expired = row.end<now;
  const origin = data.schedule.find(r=>r.id===row.originId);
  const drawing = catalog.drawings.describe(serviceOrigin(catalog.byService.get(row.sectionId),row.section));
  const action = (type,id) => {
    close();
    const extra = type==='entry' ? {team:row.responsible} : type==='diary' ? {filter:'Aguardando'} : {};
    onAction({type,id,sectionId:type==='section'?id:row.sectionId,...extra});
  };
  const records = data.entries.filter(e=>e.sectionId===row.sectionId && e.date>=row.start && e.date<=row.end &&
    e.date<=now && e.state!=='rejected').sort((a,b)=>b.date.localeCompare(a.date));
  return <Modal title={scheduleLabel(catalog,row.section)} subtitle={[row.section.street,period(row),row.responsible].filter(Boolean).join(' · ')} wide onClose={close}>
    <div className={'sc-details sc-'+color}>
      <div className="sc-between">
        <span className="sc-flag">{text}</span>
        <button className="text-button" onClick={()=>{
          close();
          onAction({type:'order',sectionId:row.sectionId,areaId:catalog.byService.get(row.sectionId)?.id,
            day:row.start<=now&&now<=row.end?now:row.start});
        }}><CalendarDays size={15}/>Ver ordem do dia</button>
        <button className="text-button" onClick={()=>action('map')}><MapIcon size={15}/>Ver na planta</button>
      </div>
      {drawing&&<p>Projeto · {drawing}</p>}
      <div className="sc-facts">
        {[['Meta',row.quantity],['Aprovado',row.approved],['A conferir',row.pending],['Falta executar',row.remaining]].map(([label,n])=>
          <div key={label}><span>{label}</span><b>{qty(n,row)}</b>
            {label==='Meta'&&<small>{goalPercent(n,row.section.target)} do serviço</small>}</div>)}
      </div>
      {!!row.daysLeft && !!row.remaining && <p>Para cumprir a meta, a equipe precisa executar <b>{qty(row.pace,row)}/dia</b> em {row.daysLeft===1?'um dia':row.daysLeft+' dias corridos'}.
        {row.capacity ? ' Capacidade informada de '+qty(row.capacity,row)+'/dia.' : ''}</p>}
      {row.overCapacity && <p className="sc-alert">O ritmo necessário supera a capacidade informada. Reveja o prazo ou reforce a equipe.</p>}
      {row.balance.measuredDays>0 && <p>Produção média do serviço de <b>{qty(row.balance.average,row)}/dia</b>, considerando somente os dias com medição aprovada.</p>}
      {row.overBooked && <p className="sc-alert">Os compromissos em aberto superam o saldo físico do serviço. Confira as metas e os lançamentos fora do período.</p>}
      {row.afterDeadline && <p className="sc-alert">A entrega ultrapassa o prazo do serviço em {dateLabel(row.section.deadline)}.</p>}
      {row.reason && <p className="sc-alert">{row.reason}</p>}
      {row.predecessor && <button className="text-button" onClick={()=>action('section',row.predecessor.id)}>
        {row.waiting?'Ver pré-requisito':'Pré-requisito cumprido'} · {scheduleLabel(catalog.full,row.predecessor)}<ArrowRight size={14}/>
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

function AreaSelect({catalog,area,onChange,label}) {
  return <label className="field sc-area-select">
    <span>{label}</span>
    <select aria-label={label} value={area?.id||''} onChange={e=>onChange(e.target.value)}>
      <option value="">Todos os trechos</option>
      {catalog.areas.map(a=><option key={a.id} value={a.id}>{areaLabel(a)}</option>)}
    </select>
  </label>;
}

function AreaReference({area,drawings}) {
  const selection = area.selection;
  if (!selection) return <span className="sc-reference">{area.street||'Sem seleção vinculada'}</span>;
  const base = areaQuantity(area);
  return <div className="sc-reference">
    <span>Quantidade base <b>{base?num(base.value)+' '+base.unit:'A conferir'}</b></span>
    <span><Layers size={14}/>Camada <b>{selection.layer||'Sem camada'}</b></span>
    {drawings.describe(selection)&&<span>Trecho · {drawings.describe(selection)}</span>}
  </div>;
}

function AreaPanel({catalog,area,choose,counts,program,onAction,addService,inline=false}) {
  const {areas,services} = catalog;
  return <section className="sc-areas" aria-label="Trechos e serviços da obra">
    <div className="sc-area-head">
      {!inline && <AreaSelect label="Filtrar por trecho" {...{catalog,area}} onChange={choose}/>}
      {area ? <>
        <AreaReference area={area} drawings={catalog.drawings}/>
        <div className="sc-area-tools">
          <button className="text-button" onClick={()=>onAction({type:'areaMap',id:area.id})}><MapIcon size={16}/>Ver na planta</button>
          <button className="text-button" onClick={()=>onAction({type:'takeoff',areaId:area.id})}><Calculator size={16}/>Quantitativos</button>
          <button className="text-button" onClick={()=>onAction({type:'budget',areaId:area.id})}>Orçar</button>
          <button className="btn secondary small" onClick={()=>addService(area)}><Plus size={16}/>Adicionar serviço</button>
        </div>
      </> : <div className="sc-reference">
        <b>{areas.length} {areas.length===1?'trecho':'trechos'} · {services.length} {services.length===1?'serviço':'serviços'}</b>
        <span>Escolha um trecho para ver a quantidade de projeto e programar os serviços.</span>
      </div>}
    </div>
    {area && <div className="sc-services">
      {area.hiddenServices?<p>O filtro mostra os serviços deste projeto. Selecione todos os projetos para ver os demais.</p>:
        area.services.length===0 && <p>Este trecho ainda não tem serviços. Adicione um serviço para definir a meta e programar a execução.</p>}
      {area.services.map(s=>{
        const count = counts.get(s.id)||0;
        const name = [s.discipline,s.service!==s.discipline && s.service].filter(Boolean).join(' · ')||s.name;
        return <div key={s.id} className="sc-service">
          <span><b>{name}</b><small>{[s.responsible,s.deadline&&'Prazo '+dateLabel(s.deadline)].filter(Boolean).join(' · ')}</small>
            {s.takeoff&&<small>Meta · {catalog.drawings.describe(s.takeoff)}</small>}
          </span>
          <span><b>{s.needsQuantityReview?'Meta a conferir':'Meta de '+qty(s.target,s)}</b>
            {!inline&&<small>{count?count+(count===1?' compromisso':' compromissos')+' na semana':'Sem compromisso na semana'}</small>}
          </span>
          {s.needsQuantityReview?
            <button className="text-button" onClick={()=>onAction({type:'section',id:s.id,sectionId:s.id})}>Conferir meta<ArrowRight size={15}/></button>:
            <button className="text-button" aria-label={'Programar '+name} onClick={()=>program(s.id)}><CalendarPlus size={16}/>Programar</button>}
        </div>;
      })}
    </div>}
  </section>;
}

function GoalFields({form,change,goal,allowance,above}) {
  const {section,maximum}=allowance;
  const byPercent=form.percentage!=null;
  const warning=goal.empty?'':goal.error||(above?'O saldo disponível é de '+qty(maximum,section)+' ('+goalPercent(maximum,section.target)+').':'');
  const setValue=(name,text)=>change({...form,quantity:undefined,percentage:undefined,[name]:text});
  const input=(name,label,suffix,active)=><label className="field">
    <span>{label}</span>
    <span className="sc-amount">
      <input name={name} inputMode="decimal" autoComplete="off" placeholder="0" aria-label={label}
        aria-describedby="sc-goal-info" aria-invalid={!!warning&&active} required={active}
        value={active&&typeof form[name]==='string'?form[name]:goalNumber(goal[name])}
        onChange={e=>setValue(name,e.target.value)}/>
      <b aria-hidden="true" data-long={suffix?.length>3?true:undefined}>{suffix}</b>
    </span>
  </label>;
  return <div className="sc-goal" role="group" aria-label="Meta do compromisso">
    <div className="sc-goal-top">
      <strong>Meta do compromisso</strong>
      <span>100% = {qty(section.target,section)}</span>
    </div>
    <div className="sc-goal-values">
      {input('quantity','Quantidade',section.unit,!byPercent)}
      <ArrowLeftRight size={18} aria-hidden="true"/>
      {input('percentage','Percentual','%',byPercent)}
    </div>
    <div className="sc-goal-bottom">
      <span id="sc-goal-info" aria-live="polite" className={warning?'sc-goal-error':''}>
        {warning||(goal.empty?'Preencha um dos campos para calcular o outro.':
          goalNumber(goal.quantity)+' '+section.unit+' = '+goalNumber(goal.percentage)+'% do serviço.')}
      </span>
      {maximum>0&&!allowance.overlap&&<button type="button" className="text-button"
        onClick={()=>setValue('quantity',maximum)}>Usar saldo</button>}
    </div>
  </div>;
}

function OrderDate({label,name,form,change,min}) {
  const date=form[name]||'';
  return <label className="field">
    <span>{label} *</span>
    <span className="sc-date-input">
      <input type="date" required lang="pt-BR" name={name} value={date} min={min} max="9999-12-31"
        onChange={e=>change({...form,[name]:e.target.value})}/>
      <span aria-hidden="true">{date?date.split('-').reverse().join('/'):'dd/mm/aaaa'}</span>
    </span>
  </label>;
}

function Editor({initial,data,close,save,now,catalog,areaId,addService,drafts,inspect}) {
  const [scope,setScope] = useState(areaId);
  const [changeTarget,retarget] = useState(false);
  const locked=initial.direct&&!changeTarget;
  const [advanced,optionsOpen]=useState(!!(initial.originId||initial.id||initial.suggestedDependency||initial.blocked));
  const area = catalog.byId.get(scope);
  const services = area ? area.services : catalog.services;
  const [f,set] = useState(()=>({...initial,responsible:crewName(initial.responsible)}));
  const suggestion=initial.suggestedDependency;
  const proposed=suggestion&&catalog.full.services.find(s=>s.id===suggestion.predecessorId);
  const [error,setError] = useState('');
  const [busy,setBusy] = useState(false);
  const [removing,remove] = useState(false);
  const allowance = scheduleAllowance(data,f,now);
  const section = allowance?.section;
  const physical = catalog.full.byService.get(f.sectionId);
  const forecast = physical&&!initial.id&&!initial.originId&&drafts.get(physical.id);
  const planned = forecast?.date??physical?.date;
  const assign = followsOrder(data,physical,f,now,forecast);
  const progress = !!initial.id && !!scheduleAllowance(data,initial,now)?.period.reported;
  const option = s=>({value:s.id,label:[scheduleLabel(catalog.full,s),s.street].filter(Boolean).join(' · ')});
  const options = services.map(option);
  const predecessors = catalog.full.services.filter(s=>s.id!==f.sectionId).map(option);
  const days = dayCount(f.start>now?f.start:now,f.end);
  const goal=commitmentGoal(removing?initial:f,section?.target);
  const unchanged=!!initial.id&&initial.quantity===goal.quantity&&initial.start===f.start&&initial.end===f.end;
  const above=!!allowance&&!unchanged&&goal.quantity!=null&&goal.quantity>allowance.maximum+1e-7;
  const rhythm = days>0 && allowance && !goal.error && !above ? Math.max(0,goal.quantity-allowance.period.reported)/days : 0;
  const change = next => {
    setError('');
    if (next.sectionId!==f.sectionId) {
      const s = data.sections.find(s=>s.id===next.sectionId);
      const target=s&&catalog.byService.get(s.id);
      const draft=s?orderDraft(data,s,{now,day:f.chosenDate?f.start:undefined,forecast:drafts.get(target?.id)?.date}):{};
      next = {...next,responsible:'',predecessorId:'',capacity:'',quantity:'',percentage:undefined,...draft};
      if(f.chosenDate)next.end=f.end;
    }
    if(next.sectionId===f.sectionId && next.start!==f.start){
      next.chosenDate=true;
      if(next.start>f.end||f.end===f.start)next.end=next.start;
      if(f.quantitySuggested&&section&&next.start){
        const nextAllowance=scheduleAllowance(data,next,now);
        next.quantity=nextAllowance.overlap||nextAllowance.period.reported?'':nextAllowance.free||'';
      }
    }
    if(next.sectionId!==f.sectionId)next.quantitySuggested=true;
    else if((next.quantity!==f.quantity&&next.start===f.start)||next.percentage!==f.percentage)next.quantitySuggested=false;
    set(next);
  };
  const changeArea = id => {
    setScope(id);
    if (id && catalog.byService.get(f.sectionId)?.id!==id) {
      const candidates = catalog.byId.get(id).services;
      change({...f,sectionId:candidates.length===1?candidates[0].id:''});
    }
  };
  const field=(name,label,props={})=><Field {...props} label={label} name={name} form={f} set={change}/>;
  const submit = async e=>{
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (!services.some(s=>s.id===f.sectionId)) throw Error('Selecione o trecho e o serviço.');
      const next = removing ? removeCommitment(data,f.id,now) : saveFieldOrder(data,f,now,forecast);
      const verb = removing?'Excluído':f.id?'Atualizado':f.originId?'Reprogramado':'Planejado';
      const action = verb+' · '+scheduleLabel(catalog,section)+' · '+period(removing?initial:f)+' · '+qty(goal.quantity,section)+' ('+goalPercent(goal.quantity,section.target)+') · '+(removing?initial.responsible:f.responsible)+
        (!removing&&f.blocked?' · Impedimento de '+f.reason:'')+(!removing&&f.note?' · '+f.note:'');
      await save(next,action,f.id || next.schedule.at(-1).id,removing,physical.id,assign);
    } catch(err) {setError(err.message);}
    finally {setBusy(false);}
  };
  const title = removing ? 'Excluir compromisso?' : f.id ? 'Editar compromisso' : f.originId ? 'Reprogramar saldo' : 'Programar serviço';
  return <Modal title={title} wide onClose={()=>{if(!busy)close();}}>
    <form className="sc-editor" onSubmit={submit}>
      {removing ? <p>Excluir {qty(initial.quantity,section)} ({goalPercent(initial.quantity,section.target)}) de {scheduleLabel(catalog,section)} em {period(initial)}? O histórico de medições será mantido.</p> :
      <>
        {f.id || f.originId || locked ? <div className="sc-between">
          <h3>{scheduleLabel(catalog,section)}</h3>
          {locked&&!forecast&&<button className="text-button" type="button" onClick={()=>retarget(true)}>Trocar serviço</button>}
        </div> : <>
          <AreaSelect label="Trecho" {...{catalog,area}} onChange={changeArea}/>

          {options.length ? field('sectionId','Serviço',{options,required:true}) : <div className="sc-hint">
            <b>{area?.hiddenServices?'Nenhum serviço deste projeto no trecho.':'Este trecho ainda não tem serviços.'}</b>
            <button type="button" className="text-button" onClick={()=>{close();addService(area);}}><Plus size={16}/>Adicionar serviço</button>
          </div>}
        </>}
        {!!options.length && <>
        {section && <div className="sc-hint">
          <b>{allowance.overlap?'Intervalo já reservado':qty(allowance.maximum,section)+' disponíveis para a meta · '+goalPercent(allowance.maximum,section.target)+' do serviço'}</b>

          {section.takeoff&&<span>Projeto · {catalog.drawings.describe(section.takeoff)}</span>}
          <span>{qty(section.target,section)} previstos · {qty(allowance.approved,section)} aprovados · {qty(allowance.pending,section)} a conferir · {qty(allowance.reserved,section)} em outros compromissos</span>
          {allowance.period.reported>0 && <span>A meta inclui {qty(allowance.period.reported,section)} já lançados neste intervalo.</span>}

          {section.needsQuantityReview && <span>Confira antes o quantitativo no cadastro do serviço.</span>}
        </div>}
        {planned&&planned<now&&!f.id&&!f.originId&&<p className="sc-alert">A previsão de {dateLabel(planned)} já passou. Confira a nova data antes de programar.</p>}
        {progress ? <p>Meta de <b>{qty(f.quantity,section)} ({goalPercent(f.quantity,section.target)} do serviço)</b> em {period(f)}. As datas e a meta estão preservadas porque há medições no período.</p> :
          <div className="form-grid">
            <OrderDate label="Início" name="start" form={f} change={change} min={f.id&&initial.start<now?initial.start:now}/>
            <OrderDate label="Entrega" name="end" form={f} change={change} min={f.start>now?f.start:now}/>
          </div>}
        {!progress&&section&&<GoalFields form={f} {...{change,goal,allowance,above}}/>}
        {field('responsible','Equipe ou responsável',{required:true,placeholder:'Nome da equipe ou responsável'})}
        <div className="sc-between">
          <button type="button" className="text-button" aria-expanded={advanced} onClick={()=>optionsOpen(!advanced)}>{advanced?'Recolher opções':'Capacidade, dependências, impedimentos e notas'} <ChevronRight size={16}/></button>
        </div>
        {advanced&&<>
          {allowance?.average!=null && <p>Média nos dias com medição aprovada de {qty(allowance.average,section)}/dia.</p>}
          {field('capacity','Capacidade ('+(section?.unit||'un')+'/dia)',{type:'number',min:0,step:'any',placeholder:'Ritmo da equipe'})}

        {proposed&&suggestion.sectionId===f.sectionId&&<div className="sc-hint" role="note">
          <b>Conferência de interferência</b>
          <span>Confira se {scheduleLabel(catalog.full,proposed)} deve ser concluído antes deste serviço. O vínculo só entra em vigor ao salvar.</span>
          {suggestion.original&&suggestion.original!==suggestion.predecessorId&&<span>Este compromisso já tem um pré-requisito. Trocar a seleção abaixo substituirá o vínculo atual.</span>}
        </div>}
        {field('predecessorId','Serviço a concluir antes',{options:predecessors})}
        <label className="check"><input type="checkbox" checked={!!f.blocked} onChange={e=>change({...f,blocked:e.target.checked})}/>Impedimento neste compromisso</label>
        {f.blocked && field('reason','Motivo do impedimento',{required:true,placeholder:'O que precisa ser liberado?'})}
        {field('note',f.originId?'Motivo da reprogramação e providência':'Providências e observações',{required:!!f.originId,placeholder:'Ação combinada com a equipe'})}
        </>}
        {rhythm>0 && <p>Ritmo mínimo de <b>{qty(rhythm,section)}/dia</b> em {days} {days===1?'dia corrido':'dias corridos'}.
          {Number(f.capacity)>0 && rhythm>Number(f.capacity) && ' A capacidade informada é insuficiente.'}</p>}
        {allowance?.overlap ? <div className="sc-alert">Já há compromisso para este serviço em {period(allowance.overlap)}.{' '}
          <button type="button" className="text-button" onClick={()=>inspect(allowance.overlap)}>Consultar compromisso</button>
        </div> :
          allowance?.shared && <p className="sc-alert">{f.responsible} também responde por {scheduleLabel(catalog.full,data.sections.find(s=>s.id===allowance.shared.sectionId))} em {period(allowance.shared)}. Confira a disponibilidade.</p>}
        {section?.blocked && <p className="sc-alert">Impedimento do serviço · {section.blockReason || 'Consulte o cadastro do serviço.'}</p>}

        {!advanced&&f.blocked&&<p className="sc-alert">Impedimento registrado · {f.reason||'Abra as opções para indicar o motivo.'}</p>}
        {section&&!f.id&&f.start&&!allowance.overlap&&<p className="sc-order-preview">
          {assign?'Previsão do trecho e início da ordem em '+f.start.split('-').reverse().join('/')+'.':
            'A ordem começa em '+f.start.split('-').reverse().join('/')+'. A previsão geral do trecho será mantida.'}
        </p>}
        </>}
      </>}
      {error && <div role="alert" className="form-error">{error}</div>}
      <div className="sc-buttons">
        {f.id && !progress && !removing && <button className="btn secondary sc-delete" type="button" disabled={busy} onClick={()=>{remove(true);setError('');}}><Trash2 size={15}/>Excluir</button>}
        <button className="btn secondary" type="button" disabled={busy} onClick={()=>removing?remove(false):close()}>Cancelar</button>
        <button className={'btn '+(removing?'danger':'primary')} disabled={busy||!options.length||(!removing&&(above||!!goal.error||!!allowance?.overlap||!!section?.needsQuantityReview))}>{busy?'Salvando…':removing?'Confirmar exclusão':f.id?'Atualizar ordem':'Programar e gerar ordem'}</button>
      </div>
    </form>
  </Modal>;
}

export default function Schedule({data,onSave,onAction:navigate,focusId,initialFilter,initialDay,onDatesPending,dependency}) {
  const [drafts,setDrafts] = useState(new Map());
  const dirty=drafts.size>0;
  const [tab,setTab]=useState((initialFilter&&initialFilter!=='Todos')||initialDay?'week':'areas');
  const [savedOrder,confirmOrder]=useState(null);
  const [notice,warn] = useState('');
  const top = useRef(null);
  useEffect(()=>{
    onDatesPending?.(dirty);
    if (!dirty) {warn('');return;}
    const protect = e=>{e.preventDefault();e.returnValue='';};
    window.addEventListener('beforeunload',protect);
    return ()=>window.removeEventListener('beforeunload',protect);
  },[dirty,onDatesPending]);
  useEffect(()=>()=>onDatesPending?.(false),[onDatesPending]);
  const onAction = action=>{
    if (!dirty && !saving.current) return navigate(action);
    warn('Salve ou descarte as datas antes de sair do cronograma.');
    top.current?.scrollIntoView({block:'start'});
  };
  const now = today();
  const [anchor,setAnchor] = useState(initialDay||now);
  const [filter,setFilter] = useState(filters[initialFilter]?initialFilter:'Todos');
  const [owner,setOwner] = useState('');
  const [selected,select] = useState(null);
  const [initial,edit] = useState(null);
  const [message,notify] = useState('');
  const week = useMemo(()=>weeklySchedule(data,now,anchor),[data,now,anchor]);
  const [fileId,setFileId] = useState('');
  const full = useMemo(()=>scheduleCatalog(areaRows(data)),[data]);
  const drawings = useMemo(()=>areaDrawings(data,full.areas),[data,full]);
  const catalog = useMemo(()=>({
    ...(fileId?scheduleCatalog(scopeSchedule(full.areas,fileId)):full),
    drawings,full
  }),[full,drawings,fileId]);
  const [areaId,setAreaId] = useState('');
  const {area,services,owners,counts,rows,total,summary} = scheduleView(week,catalog,areaId,owner,filter,now);
  const clear = () => {setFilter('Todos');setOwner('');};
  const choose = id => {
    setAreaId(id);clear();notify('');confirmOrder(null);
    const target=catalog.byId.get(id);
    const day=drafts.get(id)?.date??target?.date;
    if(tab==='areas'&&day&&day>=now)setAnchor(day);
  };
  const selectDrawing = id => {setFileId(id);choose('');select(null);};
  const jump = date => {if(date){setAnchor(date);clear();notify('');confirmOrder(null);}};
  const row = rows.find(r=>r.id===selected);
  const firstAction = catalog.areas.length?'Adicionar serviço':'Definir trecho';
  const addService = target => {
    if (!target) return onAction({type:catalog.areas.length?'sections':'define'});
    choose(target.id);
    onAction({type:'addService',id:target.id});
  };
  const program=(s,a,day)=>{
    if(!s)return;
    const draft=drafts.get(a.id);
    const order=orderDraft(data,s,{now,day,forecast:draft?.date});
    if(s.needsQuantityReview)return onAction({type:'section',id:s.id,sectionId:s.id});
    setAreaId(a.id);select(null);
    edit({...order,direct:true,quantitySuggested:true,chosenDate:!!day});
  };
  const inspect = commitment=>{
    edit(null);
    setFileId('');
    setAreaId(full.byService.get(commitment.sectionId)?.id||'');
    jump(commitment.start);
    setTab('week');
    select(commitment.id);
  };
  const create = (start,sectionId,explicit=!!initialDay&&anchor===initialDay) => {
    const section = services.find(s=>s.id===sectionId) || services.find(s=>{
      if(s.needsQuantityReview || s.blocked) return false;
      const a=scheduleAllowance(data,{sectionId:s.id,start,end:start},now);
      return !a.overlap && a.free>0;
    }) || services.find(s=>!s.needsQuantityReview) || services[0];
    if (!section) return addService(area || (catalog.areas.length===1 && catalog.areas[0]));
    const source=catalog.byService.get(section.id);
    const forecast=drafts.get(source.id)?.date??source.date;
    const day=explicit?start:(forecast&&forecast>=now?undefined:start);
    if(sectionId)return program(section,source,day);
    edit({...orderDraft(data,section,{now,day,forecast}),chosenDate:explicit,quantitySuggested:true});
  };
  useEffect(()=>{
    const target = scheduleFocus(full,focusId,data.schedule);
    if (!target) return;
    setFileId('');
    choose(target.areaId);
    const draft=dependencyDraft(data,dependency,now);
    if(draft&&full.byService.has(draft.predecessorId)&&full.byService.has(draft.sectionId)){
      setAreaId(full.byService.get(draft.sectionId).id);
      select(null);jump(draft.start);edit(draft);
      return;
    }
    select(target.commitment?.id || null);
    edit(null);
    if(dependency?.predecessorId)notify('O compromisso mudou. Confira novamente os serviços e as datas.');
    else if(target.commitment){setTab('week');jump(target.commitment.start);}
    else if(initialDay)jump(initialDay);
  },[focusId,dependency]);
  const saving = useRef(false);
  const [busy,setBusy] = useState(false);
  const persist = async (next,action)=>{
    if (saving.current) throw Error('Aguarde a gravação em andamento.');
    saving.current=true;
    setBusy(true);
    try {await onSave(next,action);}
    finally {saving.current=false;setBusy(false);}
  };
  const replan = r => {
    const start = now;
    const original = data.schedule.find(p=>p.id===r.id);
    const input = {...original,id:undefined,originId:r.id,start,end:shiftDay(start,dayCount(r.start,r.end)-1),note:''};
    select(null);
    edit({...input,quantity:r.transferable});
  };
  const save = async (next,action,id,removed,scope,assign)=>{
    await persist(next,action);
    setAreaId(scope);
    const saved = next.schedule.find(p=>p.id===id);
    edit(null);select(null);
    jump(saved?.start || anchor);
    if(saved&&assign&&!initial.id&&!initial.originId)setDrafts(prev=>{const next=new Map(prev);next.delete(scope);return next;});
    setTab('week');
    if(saved)confirmOrder({type:'order',day:saved.start<now?now:saved.start,sectionId:saved.sectionId,areaId:scope});
    notify(removed?'Compromisso excluído.':'Ordem salva · '+qty(saved.quantity,saved)+' · '+saved.responsible+' · '+period(saved));
    top.current?.scrollIntoView({block:'start'});
  };
  const defaultStart = anchor<now ? now : anchor;
  const showWeek=tab==='week';
  const panel={catalog,area,choose,counts,addService,onAction,program:id=>create(showWeek?defaultStart:now,id,showWeek&&!!initialDay&&anchor===initialDay)};
  return <section ref={top} className="sc" aria-label="Planejamento da obra">
    <nav className="sc-choose" aria-label="Planejamento">
      <button aria-pressed={!showWeek} onClick={()=>setTab('areas')}><CalendarPlus size={17}/>Por trecho</button>
      <button aria-pressed={showWeek} onClick={()=>setTab('week')}><CalendarDays size={17}/>Agenda semanal</button>
    </nav>
    {(!showWeek||dirty)&&<div hidden={showWeek}>
    <AreaCalendar {...{data,catalog,area,choose,busy,onAction,notice,fileId,selectDrawing,drafts,setDrafts,program,now,inspect}} onSave={persist}>
      {area&&<AreaPanel {...panel} inline/>}
    </AreaCalendar></div>}
    {showWeek&&<>
    {notice&&<p className="sc-alert" role="alert">{notice}</p>}
    {dirty&&<button className="sc-drafts" onClick={()=>setTab('areas')}>{drafts.size===1?'1 previsão':drafts.size+' previsões'} em edição · Voltar aos trechos</button>}
    {message && <div className="sc-message sc-confirm" role="status"><Check size={16}/>{message}
       {savedOrder&&<button className="btn primary" onClick={()=>onAction(savedOrder)}>Ver ordem do dia <ArrowRight size={16}/></button>}</div>}
    {!!catalog.areas.length && <AreaPanel {...panel}/>}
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
        <button className="btn secondary" aria-label="Exportar CSV da programação filtrada" disabled={!rows.length} onClick={()=>download('planejamento-'+week.start+'.csv',scheduleCSV(rows,catalog.byService),'text/csv;charset=utf-8')}><Download size={16}/>CSV</button>
        <button className="btn primary" onClick={()=>create(defaultStart)}><Plus size={16}/>{services.length?'Novo compromisso':firstAction}</button>
      </div>
    </div>

    <div className="sc-summary">
      <div><span><CalendarDays size={16}/>Compromissos</span><b>{summary.total}</b><small>{summary.completed} {summary.completed===1?'cumprido':'cumpridos'}</small></div>
      <div><span><CircleCheck size={16}/>PPC da semana</span><b>{summary.ppc===null?'—':summary.ppc+'%'}</b>
        <small>{summary.closed?summary.met+' de '+summary.closed+(summary.closed===1?' meta':' metas'):'Sem prazos encerrados'}</small></div>
      <div><span><Clock3 size={16}/>Compromissos vencidos</span><b>{summary.late}</b><small>{summary.dueToday} {summary.dueToday===1?'vence':'vencem'} hoje</small></div>
      <div><span><AlertCircle size={16}/>Impedidos</span><b>{summary.blocked}</b><small>{rows.filter(r=>r.shortage).length} com déficit de estoque</small></div>
    </div>
    <div className="sc-board">
      <div className="sc-filters">
        <h2>Agenda de campo <small>{rows.length} de {total}</small></h2>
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
          aria-label={'Programar para '+dateLabel(day)} title={'Programar em '+dateLabel(day)} onClick={()=>create(day,undefined,true)} disabled={day<now}>
          {dayNames[i]}<b>{day.slice(-2)}</b></button>)}</div>
        <span>Aprovado / meta</span><span>Situação</span>
      </div>
      {rows.map(r=><Row key={r.id} row={r} week={week} now={now} catalog={catalog} show={()=>select(r.id)}/>)}
      {!rows.length && <div className="sc-empty">
        <CalendarPlus size={28}/>
        <h3>{total?'Nenhum compromisso com estes filtros':'Semana sem compromissos'}</h3>
        <button className="text-button" onClick={total?clear:()=>create(defaultStart)}>
          {total?'Limpar filtros':services.length?'Programar um serviço':firstAction}<ArrowRight size={15}/>
        </button>
      </div>}
      <p className="sc-foot">Os indicadores e o CSV usam os filtros da agenda. O PPC considera os compromissos encerrados nesta semana antes de hoje. Conta apenas a produção aprovada no serviço com data de execução dentro do compromisso.</p>
    </div>
    </>}
    {row && !initial && <Details {...{row,now,data,onAction,replan,catalog}} original={data.schedule.find(r=>r.id===row.id)} close={()=>select(null)} edit={edit}/>}
    {initial && <Editor {...{initial,data,save,now,catalog,addService,drafts,inspect}} areaId={area?.id||''} close={()=>edit(null)}/>}
  </section>;
}
