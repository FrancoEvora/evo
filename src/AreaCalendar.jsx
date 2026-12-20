import React,{useEffect,useRef,useState} from 'react';
import {CalendarPlus,Check,ChevronRight,Download,Plus,Save,X} from 'lucide-react';
import {setAreaDates} from './areaPlan.js';
import OrderButtons from './OrderButtons.jsx';
import {download,quantityText} from './model.js';
import {areaCalendarCSV,areaLabel,areaQuantity,pendingDates} from './scheduleAreas.js';
import {areaOrigin} from './areaDrawings.js';
import AreaDrawingFilter from './AreaDrawingFilter.jsx';

const short=date=>date.split('-').reverse().join('/');
const key=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

export default function AreaCalendar({data,catalog,area,choose,busy,onSave,onAction,notice,fileId,selectDrawing,
  drafts,setDrafts,program,now,inspect,children}) {
  const [error,fail] = useState('');
  const [message,notify] = useState('');
  const [search,find]=useState('');
  const [ordering,order]=useState(false);
  const viewport = useRef(null);
  const {areas,drawings} = catalog;
  const current = area?.id;
  const needle=key(search.trim());
  const matches=needle?areas.filter(a=>key([a.code,a.name,a.street,...a.services.flatMap(s=>[s.discipline,s.service,s.responsible])].join(' ')).includes(needle)):areas;
  const plans=new Map();
  for(const p of data.schedule||[]){
    if(!plans.has(p.sectionId))plans.set(p.sectionId,[]);
    plans.get(p.sectionId).push(p);
  }
  useEffect(()=>{
    const list = viewport.current;
    const active = list?.querySelector('.is-selected');
    if (!active) return;
    const delta = active.getBoundingClientRect().top-list.getBoundingClientRect().top;
    if (delta<0 || delta+active.offsetHeight>list.clientHeight) list.scrollTop+=delta;
  },[current,areas]);
  const reset = ()=>{setDrafts(new Map());fail('');notify('');};
  const change = (a,date)=>{
    fail('');notify('');
    setDrafts(prev=>{
      const next = new Map(prev);
      const before = prev.get(a.id)?.before ?? a.date ?? '';
      if (before===date) next.delete(a.id);
      else next.set(a.id,{before,date,areaId:a.id});
      return next;
    });
  };
  const save = async ()=>{
    if (busy || !drafts.size) return;
    fail('');notify('');
    const invalid = viewport.current.querySelector('input:invalid');
    if (invalid) return invalid.reportValidity();
    try {
      const changes = pendingDates(catalog,drafts);
      const next = setAreaDates(data,changes);
      const action = changes.length===1 ? 'Previsão · '+areaLabel(changes[0].area)+' · '+
        (changes[0].date?short(changes[0].date):'Data removida') :
        'Previsões de '+changes.length+' trechos atualizadas';
      await onSave(next,action);
      reset();
      if(changes.length===1)choose(changes[0].area.id);
      notify('Previsões salvas. As ordens continuam como estavam. Use Programar para atribuir a meta à equipe.');
    } catch (e) {fail(e.message);}
  };
  const focus=id=>{
    fail('');notify('');choose(current===id?'':id);
  };
  return <section className={ordering?"sc-calendar-panel sc-ordering":"sc-calendar-panel"} aria-label="Cronograma por trecho">
    <div className="sc-calendar-heading">
      <div>
        <h2>Programar por trecho</h2>
        <p>{areas.length?'Escolha a data e toque em Programar para confirmar a meta e a equipe.':'Defina os trechos em Quantitativos para organizar a execução.'}</p>
      </div>
      {areas.length ? <div className="sc-buttons">
        <button className="btn secondary" aria-pressed={ordering} disabled={busy||!!drafts.size}
          onClick={()=>order(v=>!v)}>{ordering?'Concluir ordenação':'Reordenar'}</button>
        <button className="sc-icon" title="Exportar CSV" disabled={busy||!!drafts.size} aria-label="Exportar CSV do cronograma de trechos"
          onClick={()=>download('cronograma-trechos.csv',areaCalendarCSV(areas),'text/csv;charset=utf-8')}><Download size={16}/></button>
      </div>:<button className="btn primary" onClick={()=>onAction({type:'define'})}><Plus size={16}/>Definir trecho</button>}
    </div>
    {!!catalog.full.areas.length&&<div className="sc-find">
      <input type="search" placeholder="Buscar trecho, rua, serviço ou equipe" aria-label="Buscar trecho, rua, serviço ou equipe" value={search}
        onChange={e=>find(e.target.value)}/>
      <AreaDrawingFilter drawings={drawings} value={fileId} change={selectDrawing} disabled={busy||!!drafts.size}/>
    </div>}
    {(error || notice) && <p role="alert" className="sc-alert">{error||notice}</p>}
    {message && <p role="status" className="sc-message"><Check size={15}/>{message}</p>}
    {!!drafts.size && <div className="sc-forecasts">
      <span>Quer apenas guardar as datas? Salvar previsões mantém as ordens atuais.</span>
      <button className="text-button" disabled={busy} onClick={reset}>Descartar</button>
      <button className="btn secondary" id="save-area-dates" disabled={busy} onClick={save}><Save size={16}/>
        {busy?'Salvando…':'Salvar previsões ('+drafts.size+')'}</button>
    </div>}
    {ordering&&<p className="sc-message">A ordem é geral e cada mudança é salva imediatamente.</p>}
    {!!areas.length && <>
      <div className="sc-calendar-columns" aria-hidden="true">
        <span>Ordem</span><span>Trecho e serviço</span><span>Quantidade</span><span>Data prevista</span><span>Ordem de campo</span>
      </div>
      <fieldset disabled={busy} className="sc-calendar-list" ref={viewport} aria-label="Datas previstas por trecho">
        {!matches.length&&<div className="sc-no-match">Nenhum trecho encontrado. <button className="text-button" onClick={()=>find('')}>Limpar busca</button></div>}
        {matches.map(a=>{
          const label=areaLabel(a),date=drafts.get(a.id)?.date??a.date??'';
          const service=a.services.length===1?a.services[0]:null;
          const base=areaQuantity(a);
          const origin=areaOrigin(a);
          const title=service?[service.discipline,service.service!==service.discipline&&service.service].filter(Boolean).join(' · '):a.services.length+' serviços';
          const orders=a.services.flatMap(s=>plans.get(s.id)||[]);
          const same=orders.filter(p=>p.start<=date&&p.end>=date);
          const existing=same.length===1&&service&&same[0];
          const active=orders.filter(p=>p.end>=now).sort((a,b)=>a.start.localeCompare(b.start))[0];
          const orderText=existing&&existing.end<now?'Ordem encerrada':same.length?(same.length===1?'1 ordem nesta data':same.length+' ordens nesta data'):
            active?'Ordem em '+short(active.start):date?'Só previsão':'Sem previsão';
          const action=existing?'Ver ordem':!service&&current===a.id?'Recolher':!a.services.length?'Serviços':!service?'Escolher serviço':service.needsQuantityReview?'Conferir meta':'Programar';
          return <React.Fragment key={a.id}><div className={'sc-calendar-row'+(current===a.id?' is-selected':'')}>
            <div className="sc-calendar-order">{ordering&&areas.length>1?<OrderButtons data={data} area={a} onSave={onSave} disabled={busy||!!drafts.size}/>:<b>{a.position}º</b>}</div>
            <button className="sc-calendar-name" aria-expanded={current===a.id} title="Ver serviços e projeto do trecho"
              onClick={()=>focus(a.id)}>
              <b><span>{a.code}</span> {a.name} <ChevronRight size={13}/></b>
              <small>{[title,origin?.layer||a.street].filter(Boolean).join(' · ')}</small>
              {fileId&&origin?.fileId!==fileId&&<small>Vínculo pelo serviço</small>}
            </button>
            <span className="sc-calendar-base">{service&&!service.needsQuantityReview?quantityText(service.target)+' '+service.unit:base?quantityText(base.value)+' '+base.unit:'A conferir'}
              <small>{service&&!service.needsQuantityReview?'Total do serviço':'Base do trecho'}</small></span>
            <div className={'sc-calendar-date'+(drafts.has(a.id)?' is-edited':'')}>
              <span className="sc-date-input">
                <input type="date" lang="pt-BR" aria-label={'Data prevista de '+label} value={date} min="0001-01-01" max="9999-12-31" onChange={e=>change(a,e.target.value)}/>
                <span aria-hidden="true">{date?short(date):'dd/mm/aaaa'}</span>
              </span>
              <button className="sc-icon" disabled={!date} aria-label={'Limpar data de '+label} title="Limpar data" onClick={()=>change(a,'')}><X size={15}/></button>
            </div>
            <div className="sc-calendar-links">
              <button className={'btn small '+(existing?'secondary':'primary')} aria-label={action+' · '+label} onClick={()=>{
                notify('');fail('');
                if(existing)return inspect(existing);
                if(!service)return focus(a.id);
                if(service.needsQuantityReview)return onAction({type:'section',id:service.id,sectionId:service.id});
                program(service,a);
              }}>{!existing&&service&&<CalendarPlus size={15}/>}{action}</button>
              <small>{orderText}</small>
            </div>
          </div>
          {current===a.id&&children}
          </React.Fragment>;
        })}
      </fieldset>
    </>}
  </section>;
}
