import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Check,ChevronDown,ClipboardList,Loader2,Paperclip,RotateCcw} from 'lucide-react';
import {areaRows} from './areaSchema.js';
import {DiaryAttachments,DiaryFilePicker,DiaryLocation} from './DiaryFiles.jsx';
import {uploadDiaryFiles} from './diaryFiles.js';
import {Field,Modal} from './Forms.jsx';
import {comparePoint,geoLabel} from './geoRecords.js';
import {today,uid} from './model.js';
import {addOccurrence,changeOccurrenceStatus} from './occurrences.js';
import './occurrences.css';

const formatMeters=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const areaName=area=>area?area.code+' · '+area.name:'Sem trecho';
const labelDate=date=>date.split('-').reverse().join('/');
const page=20;

function Position({geo,comparison,onAction}){
  const offset=comparePoint(geo,comparison);
  return <div className="occ-position">
    <DiaryLocation geo={geo} onAction={onAction}/>
    {offset&&<>
      <strong>Distância ao ponto de projeto · {formatMeters.format(offset.distance)} m</strong>
      <span>{geoLabel(comparison)}</span>
      {offset.uncertain&&
        <span>A distância está dentro da margem de erro do GPS. Confira em campo.</span>}
    </>}
  </div>;
}

export function OccurrenceDialog({data,context,onSave,dialog,onClose}){
  const areas=useMemo(()=>areaRows(data),[data]);
  const {geo,comparison}=dialog;
  const [id]=useState(uid);
  const [form,setForm]=useState(()=>({date:today(),title:dialog.vision?.title||'',note:dialog.vision?.description||'',responsible:'',
    areaId:areas.some(area=>area.id===dialog.areaId)?dialog.areaId:''}));
  const [files,setFiles]=useState(()=>dialog.vision?.files||[]),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const bind={form,set:setForm};
  const canUpload=!!(context?.client?.storage&&context.owner&&context.project);

  async function submit(event){
    event.preventDefault();
    if(busy)return;
    setBusy(true);
    setError('');
    try{
      const next=addOccurrence(data,{...form,geo,comparison},id);
      const [record,...rest]=next.occurrences;
      const attachments=await uploadDiaryFiles(context,files);
      await onSave({...next,occurrences:[{...record,attachments},...rest]},'Ocorrência registrada · '+record.title);
      onClose();
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }
  return <Modal wide title="Nova ocorrência" subtitle="O registro fica na planta e no diário, sem alterar a execução ou os custos."
    onClose={()=>{if(!busy)onClose();}}>
    <form className="occ-form" onSubmit={submit} aria-busy={busy}>
      <Position geo={geo} comparison={comparison}/>
      <fieldset disabled={busy}>
        <Field label="Título" name="title" required placeholder="Ex. Caixa de drenagem danificada" {...bind}/>
        <label className="field"><span>Trecho</span>
          <select value={form.areaId} onChange={e=>setForm({...form,areaId:e.target.value})}>
            <option value="">Sem trecho</option>
            {areas.map(area=><option key={area.id} value={area.id}>{areaName(area)}</option>)}
          </select>
        </label>
        <div className="form-grid">
          <label className="field"><span>Data da ocorrência *</span>
            <input type="date" required value={form.date} max={today()} onChange={e=>setForm({...form,date:e.target.value})}/>
          </label>
          <Field label="Responsável" name="responsible" placeholder="Pessoa ou equipe" {...bind}/>
        </div>
        <Field label="Descrição e providências" name="note" type="textarea" {...bind}/>
      </fieldset>
      <DiaryFilePicker value={files} onChange={setFiles} disabled={busy} canUpload={canUpload} geo={geo}/>
      {error&&<div role="alert" className="form-error">{error}</div>}
      <div className="modal-actions">
        <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className="btn primary" disabled={busy}>
          {busy?<Loader2 size={16} className="spin"/>:<Check size={16}/>}
          {busy?'Salvando…':'Salvar ocorrência'}
        </button>
      </div>
    </form>
  </Modal>;
}

export function OccurrenceList({data,context,onSave,onAction,focusId}){
  const [expanded,setExpanded]=useState(false),[selected,setSelected]=useState(null);
  const [filter,setFilter]=useState(''),[limit,setLimit]=useState(page);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const target=useRef(null);
  const records=data.occurrences||[];
  const pending=records.filter(item=>item.status==='open').length;
  const areas=useMemo(()=>expanded?new Map(areaRows(data).map(area=>[area.id,area])):null,[expanded,data]);
  const rows=useMemo(()=>{
    if(!expanded)return [];
    const list=(data.occurrences||[]).filter(item=>!filter||item.status===filter);
    list.sort((a,b)=>b.date.localeCompare(a.date)||b.createdAt.localeCompare(a.createdAt));
    // A point selected on the plan must be visible even beyond the first page.
    const index=focusId?list.findIndex(item=>item.id===focusId):-1;
    if(index>0)list.unshift(...list.splice(index,1));
    return list;
  },[data.occurrences,expanded,filter,focusId]);

  useEffect(()=>{
    if(!focusId)return;
    setExpanded(true);
    setSelected(focusId);
    setFilter('');
  },[focusId]);
  useEffect(()=>{
    if(!expanded||!focusId||selected!==focusId||!target.current)return;
    target.current.focus({preventScroll:true});
    target.current.scrollIntoView({block:'nearest'});
  },[focusId,expanded,selected]);

  async function toggleStatus(item){
    const resolved=item.status==='resolved';
    setError('');setBusy(true);
    try{
      await onSave(changeOccurrenceStatus(data,item.id,resolved?'open':'resolved'),
        (resolved?'Ocorrência reaberta · ':'Ocorrência resolvida · ')+item.title);
      if(filter)setFilter('');
    }catch(err){setError(err.message);}
    finally{setBusy(false);}
  }

  return <section className="occ-panel" aria-label="Ocorrências de campo">
    <button type="button" className="occ-heading" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      <ClipboardList size={18} aria-hidden/>
      <strong>Ocorrências de campo</strong>
      <span className={'badge '+(pending?'amber':'green')}>{pending} {pending===1?'aberta':'abertas'}</span>
      <ChevronDown size={18} aria-hidden/>
    </button>
    {expanded&&<>
      {!records.length?<p>Marque um ponto na planta ou use o GPS para registrar a primeira ocorrência.</p>:<>
        <div className="occ-filter">
          <span>{rows.length} {rows.length===1?'ocorrência':'ocorrências'}</span>
          <select aria-label="Situação das ocorrências" value={filter} disabled={busy}
            onChange={e=>{setFilter(e.target.value);setLimit(page);}}>
            <option value="">Todas</option><option value="open">Abertas</option><option value="resolved">Resolvidas</option>
          </select>
        </div>
        {rows.slice(0,limit).map(item=>{
          const active=selected===item.id,resolved=item.status==='resolved';
          return <article key={item.id} className="occ-item">
            <button type="button" aria-expanded={active} className="occ-summary" ref={active?target:null}
              disabled={busy} onClick={()=>{setSelected(active?null:item.id);setError('');}}>
              <span>
                <strong>{item.title}</strong>
                <small>{labelDate(item.date)} · {areaName(areas.get(item.areaId))}{item.responsible&&' · '+item.responsible}</small>
              </span>
              {!!item.attachments?.length&&<span aria-label={item.attachments.length+' anexos'}><Paperclip size={14}/>{item.attachments.length}</span>}
              <span className={'badge '+(resolved?'green':'amber')}>{resolved?'Resolvida':'Aberta'}</span>
              <ChevronDown size={16} aria-hidden/>
            </button>
            {active&&<div className="occ-detail">
              {item.note&&<p>{item.note}</p>}
              <Position geo={item.geo} comparison={item.comparison} onAction={onAction}/>
              <DiaryAttachments attachments={item.attachments} context={context} onAction={onAction}/>
              {!!item.archivedFiles?.length&&<small>Anexos na obra de origem · {item.archivedFiles.join(' · ')}</small>}
              {error&&<div role="alert" className="form-error">{error}</div>}
              <div className="occ-footer">
                {resolved&&<small>Resolvida em {new Date(item.resolvedAt).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</small>}
                <button type="button" className={'btn small '+(resolved?'secondary':'primary')} disabled={busy} onClick={()=>toggleStatus(item)}>
                  {resolved?<RotateCcw size={15}/>:<Check size={15}/>}{resolved?'Reabrir ocorrência':'Marcar como resolvida'}
                </button>
              </div>
            </div>}
          </article>;
        })}
        {rows.length>limit&&<button type="button" className="text-button occ-more" onClick={()=>setLimit(limit+page)}>
          Mostrar mais ocorrências
        </button>}
      </>}
    </>}
  </section>;
}
