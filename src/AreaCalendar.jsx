import React, {useEffect,useRef,useState} from 'react';
import {CalendarDays,Calculator,Check,Download,Map as MapIcon,Plus,Save,Wallet,X} from 'lucide-react';
import {setAreaDates} from './areaPlan.js';
import OrderButtons from './OrderButtons.jsx';
import {download,quantityText} from './model.js';
import {areaCalendarCSV,areaLabel,areaQuantity,pendingDates} from './scheduleAreas.js';
import {areaOrigin} from './areaDrawings.js';
import AreaDrawingFilter from './AreaDrawingFilter.jsx';

export default function AreaCalendar({data,catalog,area,choose,busy,onSave,onAction,onDirty,notice,fileId,selectDrawing}) {
  const [drafts,setDrafts] = useState(new Map());
  const [error,fail] = useState('');
  const [message,notify] = useState('');
  const viewport = useRef(null);
  const {areas,drawings} = catalog;
  const dated = areas.filter(a=>a.date).length;
  const current = area?.id;
  useEffect(()=>{onDirty(drafts.size>0);},[drafts.size,onDirty]);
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
      else next.set(a.id,{before,date});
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
      const action = changes.length===1 ? 'Cronograma · '+areaLabel(changes[0].area)+' · '+
        (changes[0].date?changes[0].date.split('-').reverse().join('/'):'Data removida') :
        'Cronograma · Datas de '+changes.length+' trechos atualizadas';
      await onSave(next,action);
      reset();notify('Cronograma salvo.');
    } catch (e) {fail(e.message);}
  };
  return <section className="sc-calendar-panel" aria-label="Cronograma por trecho">
    <div className="sc-calendar-heading">
      <div>
        <h2><CalendarDays size={18}/>Cronograma por trecho</h2>
        <p>{areas.length?dated+' de '+areas.length+(areas.length===1?' trecho com data':' trechos com data'):'Defina os trechos em Quantitativos para organizar a execução.'}
          {fileId?' · Ordem geral da obra':''}</p>
      </div>
      <AreaDrawingFilter drawings={drawings} value={fileId} change={selectDrawing} disabled={busy||!!drafts.size}/>
      {areas.length ? <div className="sc-buttons">
        {!!drafts.size && <button className="text-button" disabled={busy} onClick={reset}>Descartar</button>}
        <button className="btn secondary" disabled={busy||!!drafts.size} aria-label="Exportar CSV do cronograma de trechos"
          onClick={()=>download('cronograma-trechos.csv',areaCalendarCSV(areas),'text/csv;charset=utf-8')}><Download size={16}/>CSV</button>
        <button className="btn primary" id="save-area-dates" disabled={busy||!drafts.size} onClick={save}><Save size={16}/>
          {busy&&drafts.size?'Salvando…':'Salvar datas'}{!busy&&drafts.size?' ('+drafts.size+')':''}
        </button>
      </div>:<button className="btn primary" onClick={()=>onAction({type:'define'})}><Plus size={16}/>Definir trecho</button>}
    </div>
    {(error || notice) && <p role="alert" className="sc-alert">{error||notice}</p>}
    {message && <p role="status" className="sc-message"><Check size={15}/>{message}</p>}
    {!!areas.length && <>
      <div className="sc-calendar-columns" aria-hidden="true">
        <span>Ordem</span><span>Trecho e origem</span><span>Quantidade base</span><span>Data prevista</span><span>Ações</span>
      </div>
      <fieldset disabled={busy} className="sc-calendar-list" ref={viewport} aria-label="Datas previstas por trecho">
        {areas.map(a=>{
          const label = areaLabel(a);
          const date = drafts.get(a.id)?.date ?? a.date ?? '';
          const base = areaQuantity(a);
          const origin = areaOrigin(a);
          const drawing = drawings.describe(origin);
          return <div key={a.id} className={'sc-calendar-row'+(current===a.id?' is-selected':'')}>
            <div className="sc-calendar-order">{areas.length===1?<b>{a.position}º</b>:<OrderButtons data={data} area={a} onSave={onSave} disabled={busy}/>}</div>
            <button className="sc-calendar-name" aria-pressed={current===a.id} title="Filtrar a agenda por este trecho"
              onClick={()=>choose(current===a.id?'':a.id)}>
              <b><span>{a.code}</span> {a.name}</b>
              <small>{[drawing,origin?.layer||a.street].filter(Boolean).join(' · ')||'Sem camada vinculada'}</small>
              {fileId&&origin?.fileId!==fileId&&<small>Vínculo pelo serviço</small>}
            </button>
            <span className="sc-calendar-base">{base?quantityText(base.value)+' '+base.unit:'A conferir'}</span>
            <div className={'sc-calendar-date'+(drafts.has(a.id)?' is-edited':'')}>
              <span className="sc-date-input">
                <input type="date" lang="pt-BR" aria-label={'Data prevista de '+label} value={date} min="0001-01-01" max="9999-12-31" onChange={e=>change(a,e.target.value)}/>
                <span aria-hidden="true">{date?date.split('-').reverse().join('/'):'dd/mm/aaaa'}</span>
              </span>
              <button className="sc-icon" disabled={!date} aria-label={'Limpar data de '+label} title="Limpar data" onClick={()=>change(a,'')}><X size={15}/></button>
            </div>
            <div className="sc-calendar-links">
              <button className="sc-icon" disabled={!!drafts.size} title="Ver na planta" aria-label={'Ver na planta · '+label} onClick={()=>onAction({type:'areaMap',id:a.id})}><MapIcon size={16}/></button>
              <button className="sc-icon" disabled={!!drafts.size} title="Quantitativos" aria-label={'Quantitativos · '+label} onClick={()=>onAction({type:'takeoff',areaId:a.id})}><Calculator size={16}/></button>
              <button className="sc-icon" disabled={!!drafts.size} title="Orçamento" aria-label={'Orçamento · '+label} onClick={()=>onAction({type:'budget',areaId:a.id})}><Wallet size={16}/></button>
            </div>
          </div>;
        })}
      </fieldset>
    </>}
  </section>;
}
