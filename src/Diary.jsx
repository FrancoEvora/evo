import React,{useEffect,useRef,useState} from 'react';
import {
  Check, ClipboardList, HardHat, Layers, Loader2, LocateFixed, MapPin, Paperclip, PenLine, Plus,
  Ruler, Search, Trash2, X
} from 'lucide-react';
import {Field,Modal} from './Forms.jsx';
import {DiaryFilePicker,DiaryAttachments,DiaryLocation} from './DiaryFiles.jsx';
import {MAX_DIARY_FILES} from './diaryFiles.js';
import {canLocate,locateOnce} from './geoRecords.js';
import {MAX_ACCURACY_M} from './fieldMatch.js';
import {exactMoney,quantityText,today} from './model.js';
import {workDraft} from './workForms.js';
import {resourceUnits} from './resourceCatalog.js';
import {serviceLabel} from './serviceLabel.js';
import {standaloneCost} from './consumption.js';
import './diary.css';

const filters={Todos:'', Aguardando:'pending', Aprovados:'approved', Rejeitados:'rejected'};
const states={
  pending:['amber','Aguardando conferência'],
  approved:['green','Aprovado'],
  rejected:['red','Rejeitado']
};
const dateFormat=new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'short',year:'numeric'});
function dayLabel(date){
  const day=new Date(date+'T12:00:00');
  return Number.isFinite(day.getTime())?dateFormat.format(day):'Data não informada';
}
const normalize=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const hasValue=value=>value!=null&&value!=='';
const titleFor=(entry,section)=>entry.kind==='standalone'?entry.activity:serviceLabel(section)||'Serviço indisponível';
const pageSize=30;

function matches(entry,section,search){
  return normalize([
    titleFor(entry,section),section?.discipline,section?.street,entry.location,entry.team,entry.note,
    entry.date,...(entry.archivedFiles||[]),...(entry.resources||[]).map(item=>item.name),
    ...(entry.attachments||[]).flatMap(file=>[file.kind,file.name])
  ].join(' ')).includes(search);
}

function Cost({entry}){
  const {amount,complete,source}=standaloneCost(entry);
  if(amount==null)return <span>Sem custo informado</span>;
  const label=source==='declared'?'Gasto informado':complete?'Custo dos recursos':'Subtotal com preço';
  return <span>{label} <strong>{exactMoney(amount)}</strong></span>;
}

function DiaryEntry({entry,section,attachmentContext,onAction,review,saving}){
  const standalone=entry.kind==='standalone';
  const [tone,state]=states[entry.state];
  const attachments=entry.attachments||[];
  const location=standalone?entry.location:section?.street;
  return <article className="card diary-entry log-record">
    <header>
      <time dateTime={entry.date}>{dayLabel(entry.date)}</time>
      <span className="log-kind">{standalone?<PenLine size={14}/>:<Layers size={14}/>}{standalone?'Avulsa':'Vinculada'}</span>
      <span className={'badge '+tone}>{state}</span>
    </header>
    <h3>{titleFor(entry,section)}</h3>
    <div className="log-meta">
      {location&&<span><MapPin size={15}/>{location}</span>}
      {entry.team&&<span><HardHat size={15}/>{entry.team}</span>}
      {hasValue(entry.quantity)&&<span><Ruler size={15}/>{quantityText(entry.quantity)} {standalone?entry.unit:section?.unit}</span>}
      {standalone&&<Cost entry={entry}/>}
    </div>
    <DiaryLocation geo={entry.geo} onAction={onAction}/>
    {entry.note&&<p className="log-note">{entry.note}</p>}
    {!!entry.resources?.length&&<details className="log-consumption">
      <summary>Recursos consumidos ({entry.resources.length})</summary>
      {entry.resources.map((item,i)=><div key={i}>
        <strong>{item.name}</strong>
        <span>{quantityText(item.quantity)} {item.unit} · {hasValue(item.price)?exactMoney(item.price)+' por '+item.unit:'Sem preço'}</span>
      </div>)}
    </details>}
    {!!entry.archivedFiles?.length&&<small className="log-archive">
      Anexos na obra de origem · {entry.archivedFiles.join(' · ')}. Adicione os arquivos novamente para consultá-los aqui.
    </small>}
    <DiaryAttachments attachments={attachments} context={attachmentContext} onAction={onAction}/>
    <footer>
      {attachments.length<MAX_DIARY_FILES&&<button className="btn secondary small" disabled={saving} onClick={()=>onAction({type:'attach',id:entry.id})}>
        <Paperclip size={16}/>Adicionar anexos
      </button>}
      {entry.state==='pending'?<div className="log-review">
        <button className="btn secondary small" disabled={saving} onClick={()=>onAction({type:'reject',id:entry.id})}>Rejeitar</button>
        <button className="btn primary small" disabled={saving} onClick={()=>review(entry.id,'approved')}>
          <Check size={16}/>{standalone?'Aprovar execução':'Aprovar medição'}
        </button>
      </div>:entry.reviewedAt&&<small>Conferido em {new Date(entry.reviewedAt).toLocaleDateString('pt-BR')}</small>}
    </footer>
  </article>;
}

export default function Diary({data,onAction,attachmentContext,diarySection,setDiarySection,diaryFilter,setDiaryFilter,saving,review}){
  const [kind,setKind]=useState('');
  const [query,setQuery]=useState('');
  const [date,setDate]=useState('');
  const [limit,setLimit]=useState(pageSize);
  const sections=new Map(data.sections.map(section=>[section.id,section]));
  const search=normalize(query);
  const state=filters[diaryFilter];
  const entries=data.entries.filter(entry=>
    (!diarySection||diarySection===entry.sectionId)&&
    (!kind||(kind==='standalone')===(entry.kind==='standalone'))&&
    (!state||entry.state===state)&&(!date||entry.date===date)&&
    (!search||matches(entry,sections.get(entry.sectionId),search))
  ).sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));
  const hasFilters=diarySection||query||date||kind||state;
  function clearFilters(){
    setDiarySection(null);
    setDiaryFilter('Todos');
    setKind('');
    setDate('');
    setQuery('');
    setLimit(pageSize);
  }
  return <section className="work-log" aria-label="Registros de execução">
    <div className="log-toolbar">
      <div>
        <strong>{entries.length} {entries.length===1?'registro':'registros'}</strong>
        {hasFilters&&<button className="text-button" onClick={clearFilters}>Limpar filtros</button>}
      </div>
      <div>
        <button className={'btn '+(sections.size?'secondary':'primary')} disabled={saving} onClick={()=>onAction({type:'standalone'})}>
          <PenLine size={16}/>Nova execução avulsa
        </button>
        {!!sections.size&&<button className="btn primary" disabled={saving} onClick={()=>onAction({type:'entry',sectionId:diarySection||undefined})}>
          <Plus size={17}/>Registrar execução
        </button>}
      </div>
    </div>
    {!!data.entries.length&&<div className="log-filters">
      <label className="log-search">
        <Search size={17}/>
        <input aria-label="Buscar no diário" type="search" placeholder="Atividade, equipe, local ou anexo" value={query} onChange={e=>setQuery(e.target.value)}/>
      </label>
      <select aria-label="Tipo de execução" value={kind} onChange={e=>{
        setKind(e.target.value);
        if(e.target.value==='standalone')setDiarySection(null);
      }}>
        <option value="">Todos os tipos</option>
        <option value="standalone">Avulsas</option>
        <option value="linked">Vinculadas</option>
      </select>
      <input aria-label="Filtrar pela data da execução" type="date" value={date} onChange={e=>setDate(e.target.value)}/>
      <div className="log-status" role="group" aria-label="Situação">
        {Object.keys(filters).map(filter=><button key={filter} aria-pressed={filter===diaryFilter} onClick={()=>setDiaryFilter(filter)}>{filter}</button>)}
      </div>
      {diarySection&&<button className="btn secondary small log-section" onClick={()=>setDiarySection(null)}>
        {serviceLabel(sections.get(diarySection))||'Trecho selecionado'}<X size={15}/>
      </button>}
    </div>}
    <div className="diary-list">
      {entries.slice(0,limit).map(entry=><DiaryEntry key={entry.id} entry={entry} section={sections.get(entry.sectionId)}
        attachmentContext={attachmentContext} onAction={onAction} saving={saving} review={review}/>)}
      {entries.length>limit&&<button className="btn secondary full" onClick={()=>setLimit(limit+pageSize)}>Mostrar mais registros</button>}
      {!entries.length&&<div className="card empty">
        <ClipboardList size={30}/>
        {data.entries.length?<><h3>Nenhum registro neste filtro</h3><button className="btn secondary" onClick={clearFilters}>Ver todo o diário</button></>:
          <><h3>Registre o trabalho em campo</h3><p>Use uma execução avulsa para anotar serviços como a limpeza de uma área, mesmo sem um trecho definido. Inclua fotos, ARTs e outros documentos.</p></>}
      </div>}
    </div>
  </section>;
}

function Decimal({label,name,value,change,required}){
  return <label className="field">
    <span>{label}{required&&' *'}</span>
    <input name={name} inputMode="decimal" pattern="[0-9]+([.,][0-9]+)?" title="Use números sem separador de milhar, como 1250,50."
      required={required} value={value} onChange={e=>change(e.target.value)} placeholder="0,00"/>
  </label>;
}

function Unit({name,value,change,required}){
  return <label className="field">
    <span>Unidade{required&&' *'}</span>
    <input name={name} list="log-unit-list" maxLength={20} required={required} value={value}
      onChange={e=>change(e.target.value)} placeholder="Ex. m²"/>
  </label>;
}

// Preserve absent quantities and prices. An explicit zero is a cost.
const decimal=value=>value===''?'':Number(value.replace(',','.'));
function standaloneValues(form){
  return {
    ...form,quantity:decimal(form.quantity),amount:decimal(form.amount),
    resources:form.resources.map(item=>({...item,quantity:decimal(item.quantity),price:decimal(item.price)}))
  };
}

function ResourceFields({form,set}){
  const {resources}=form;
  function update(index,changes){
    set({...form,resources:resources.map((item,i)=>i===index?{...item,...changes}:item)});
  }
  return <div className="log-resources">
    <h3>Recursos e gastos</h3>
    {resources.map((item,i)=><div className="log-item" key={i}>
      <label className="field">
        <span>Recurso {i+1} *</span>
        <input name="resourceName" value={item.name} onChange={e=>update(i,{name:e.target.value})} maxLength={200} placeholder="Ex. Retroescavadeira" required/>
      </label>
      <button type="button" className="icon-button" aria-label={'Remover recurso '+(i+1)}
        onClick={()=>set({...form,resources:resources.filter((_,index)=>i!==index)})}>
        <Trash2 size={17}/>
      </button>
      <Decimal label="Consumo" name="resourceQuantity" value={item.quantity} change={quantity=>update(i,{quantity})} required/>
      <Unit name="resourceUnit" value={item.unit} change={unit=>update(i,{unit})} required/>
      <Decimal label="Preço unitário (R$)" name="resourcePrice" value={item.price} change={price=>update(i,{price})}/>
    </div>)}
    <button className="btn secondary small" type="button" disabled={resources.length>=40}
      onClick={()=>set({...form,resources:[...resources,{name:'',quantity:'',unit:'',price:''}]})}>
      <Plus size={16}/>Adicionar recurso
    </button>
    <div className="log-amount">
      <Decimal label="Gasto total (R$)" name="amount" value={form.amount} change={amount=>set({...form,amount})}/>
      <Cost entry={standaloneValues(form)}/>
    </div>
    <p>O gasto total já inclui os recursos. Se ficar em branco, o painel soma os consumos com preço informado.</p>
  </div>;
}

function StandaloneFields({form,set}){
  const props={form,set};
  return <>
    <div className="log-grid">
      <Field {...props} label="Atividade" name="activity" placeholder="Ex. Limpeza de área" required/>
      <Field {...props} label="Local" name="location" placeholder="Ex. Entrada do canteiro"/>
      <Field {...props} label="Data da execução" type="date" name="date" required/>
      <Field {...props} label="Equipe ou responsável" name="team"/>
      <Decimal label="Quantidade executada" name="quantity" value={form.quantity} change={quantity=>set({...form,quantity})} required={!!form.unit}/>
      <Unit name="unit" value={form.unit} change={unit=>set({...form,unit})} required={!!form.quantity}/>
      <datalist id="log-unit-list">{resourceUnits.map(unit=><option value={unit} key={unit}/>)}</datalist>
    </div>
    <Field {...props} label="Observações" name="note" type="textarea" placeholder="Descreva o trabalho e as condições de campo."/>
    <ResourceFields {...props}/>
  </>;
}

function LinkedFields({form,set,sections}){
  const options=sections.map(section=>({value:section.id,label:serviceLabel(section)}));
  const selected=sections.find(section=>section.id===form.sectionId);
  function choose(next){
    set({...next,quantity:'',team:sections.find(section=>section.id===next.sectionId)?.responsible||''});
  }
  return <>
    <Field form={form} set={choose} label={sections.some(s=>s.areaId)?'Trecho e serviço':'Trecho'} name="sectionId" options={options} required/>
    <div className="log-grid">
      <Field form={form} set={set} label="Data da execução" type="date" name="date" required/>
      <Field form={form} set={set} label={'Quantidade executada ('+(selected?.unit||'un')+')'} name="quantity"
        type="number" step="any" min={0.001} required/>
    </div>
    <Field form={form} set={set} label="Equipe ou responsável" name="team" required/>
    <Field form={form} set={set} label="Descrição do serviço e observações" name="note" type="textarea" required
      placeholder="Informe o serviço executado e as condições de campo."/>
  </>;
}

function LocationPicker({data,geo,setGeo,locating,setLocating,attach,original}){
  const pending=useRef(null);
  const [error,setError]=useState('');
  const available=canLocate(data);
  useEffect(()=>()=>pending.current?.abort(),[]);
  function choose(point){
    setError('');
    setGeo(point);
  }
  function cancel(){
    pending.current?.abort();
    pending.current=null;
    setLocating(false);
  }
  async function locate(){
    if(pending.current)return;
    const controller=new AbortController();
    pending.current=controller;
    setError('');
    setLocating(true);
    try{
      const point=await locateOnce(data,controller.signal);
      if(!controller.signal.aborted)choose(point);
    }catch(err){
      if(!controller.signal.aborted)setError(err.message||'Não foi possível obter a localização.');
    }finally{
      if(!controller.signal.aborted){
        pending.current=null;
        setLocating(false);
      }
    }
  }
  return <section className="log-geo-picker" aria-label="Localização opcional">
    <div className="log-geo-actions">
      <strong>{attach?'Ponto para novas fotos':'Localização da execução'} · opcional</strong>
      {locating?<button type="button" className="btn secondary small" onClick={cancel}>
        <Loader2 className="spin" size={16}/>Cancelar GPS
      </button>:<>
        {available&&<button type="button" className="btn secondary small" onClick={locate}>
          <LocateFixed size={16}/>{geo?.source==='gps'?'Atualizar GPS':'Usar GPS'}
        </button>}
        {original&&original!==geo&&<button type="button" className="btn secondary small" onClick={()=>choose(original)}>
          <MapPin size={16}/>Usar ponto da execução
        </button>}
        {geo&&<button type="button" className="btn secondary small" onClick={()=>choose(null)}>
          <X size={16}/>Remover ponto
        </button>}
      </>}
    </div>
    <div role="status">
      {locating&&<small>Buscando posição…</small>}
      <DiaryLocation geo={geo}/>
      {!available&&!geo&&!original&&<small>O GPS requer uma planta com referência geográfica compatível.</small>}
      {available&&!geo&&!locating&&!error&&<small>Use o GPS para obter uma única posição aproximada.</small>}
      {attach&&geo&&<small>Associe o ponto às fotos abaixo. A localização da execução será mantida.</small>}
      {geo?.source==='gps'&&geo.accuracy>MAX_ACCURACY_M&&<small className="log-geo-warning">Precisão baixa. Confira o ponto ou atualize o GPS.</small>}
    </div>
    {error&&<small className="df-error" role="alert">{error}</small>}
  </section>;
}

export function DiaryDialog({dialog,data,onSubmit,onClose,attachmentContext}){
  const attach=dialog.type==='attach';
  const entry=attach?data.entries.find(item=>item.id===dialog.id):null;
  const remaining=MAX_DIARY_FILES-(entry?.attachments?.length||0);
  const canUpload=!!attachmentContext?.project;
  const [drafts,setDrafts]=useState([]);
  const [geo,setGeo]=useState(dialog.geo??null);
  const [locating,setLocating]=useState(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [standalone,setStandalone]=useState(dialog.type==='standalone'||!data.sections.length);
  // A standalone draft must never inherit a preselected service.
  const [free,setFree]=useState(()=>({
    kind:'standalone',activity:'',location:'',date:today(),team:'',note:'',quantity:'',unit:'',amount:'',resources:[]
  }));
  const [linked,setLinked]=useState(()=>dialog.type==='entry'?workDraft('entry',dialog,data.sections):
    {sectionId:'',date:today(),team:'',note:'',quantity:''});
  function switchMode(value){
    setError('');
    setStandalone(value);
  }
  const submitDisabled=busy||locating||(attach&&(!entry||!canUpload||!drafts.length));
  async function submit(event){
    event.preventDefault();
    if(submitDisabled)return;
    setBusy(true);
    setError('');
    try{
      await onSubmit(attach?{}:standalone?standaloneValues(free):linked,drafts,attach?undefined:geo);
    }catch(err){
      setError(err.message||'Não foi possível salvar o registro.');
    }finally{
      setBusy(false);
    }
  }
  return <Modal title={attach?'Adicionar anexos':'Registrar execução'} onClose={()=>{if(!busy&&!document.querySelector('dialog.df-dialog[open]'))onClose();}} wide>
    <form className="log-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        {attach?entry?<div className="log-target">
          <strong>{titleFor(entry,data.sections.find(section=>section.id===entry.sectionId))}</strong>
          <span>{dayLabel(entry.date)}</span>
          <DiaryAttachments attachments={entry.attachments||[]} context={attachmentContext}/>
        </div>:<div role="alert" className="form-error">Registro indisponível. Reabra o diário.</div>:<>
          <div className="log-switch" role="group" aria-label="Tipo de execução">
            <button type="button" aria-pressed={!standalone} disabled={!data.sections.length} onClick={()=>switchMode(false)}>
              <Layers size={16}/>Com trecho
            </button>
            <button type="button" aria-pressed={standalone} onClick={()=>switchMode(true)}>
              <PenLine size={16}/>Avulsa
            </button>
          </div>
          {standalone?<StandaloneFields form={free} set={setFree}/>:<LinkedFields form={linked} set={setLinked} sections={data.sections}/>}
        </>}
        {(!attach||(entry&&canUpload))&&<LocationPicker data={data} geo={geo} setGeo={setGeo}
          locating={locating} setLocating={setLocating} attach={attach} original={entry?.geo}/>}
        {(!attach||entry)&&<DiaryFilePicker value={drafts} onChange={setDrafts} disabled={busy||locating}
          canUpload={canUpload} remaining={remaining} geo={geo}/>}
      </fieldset>
      {!attach&&<p className="form-hint">{standalone?'Após aprovação, os gastos e consumos entram no painel. A execução avulsa não altera as metas dos trechos.':'O registro ficará aguardando conferência. O avanço aprovado só muda após a aprovação.'}</p>}
      {error&&<div className="form-error" role="alert">{error}</div>}
      <div className="modal-actions">
        <button className="btn secondary" type="button" disabled={busy} onClick={onClose}>Cancelar</button>
        <button className="btn primary" type="submit" disabled={submitDisabled}>
          {busy&&<Loader2 size={16} className="spin"/>}{attach?'Salvar anexos':'Registrar execução'}
        </button>
      </div>
    </form>
  </Modal>;
}
