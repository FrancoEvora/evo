import React,{useEffect,useMemo,useRef,useState} from 'react';
import {
  CalendarDays,ChevronRight,ClipboardList,Crosshair,Layers,MapPin,Package,
  Pencil,Plus,Ruler,Save,Search,Settings2,Shapes,Target,Wallet
} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {disciplines,units,exactMoney,quantityText,sectionMetrics} from './model.js';
import {parseTarget} from './sectionAction.js';
import {areaRows,addAreaService,renameWorkArea} from './workAreas.js';
import './workAreas.css';
import {areaCount} from './areaSchema.js';
import OrderButtons from './OrderButtons.jsx';
import {estimateAreas} from './areaBudget.js';
import {areaDrawings,areaOrigin,fromDrawing} from './areaDrawings.js';
import {drawingKey,serviceDiscipline} from './drawingSources.js';
import AreaDrawingFilter from './AreaDrawingFilter.jsx';
import {SavedManilhas} from './Manilhas.jsx';

const fmt=(quantity,unit)=>quantityText(quantity)+' '+unit;
const targetFormat=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:9});
const goalText=(value,unit)=>targetFormat.format(value)+' '+unit;
const fold=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
const count=(n,one,many)=>n+' '+(n===1?one:many);
const baseQuantity=selection=>Number(Number(selection.base).toFixed(3));
const baseText=selection=>baseQuantity(selection)>0&&selection.baseUnit?fmt(baseQuantity(selection),selection.baseUnit):'A conferir';
const serviceTitle=s=>[s.discipline,s.service!==s.discipline&&s.service].filter(Boolean).join(' · ');
const hasDrawing=area=>!!area.selection||area.services.some(s=>s.points?.length>0);
const due=day=>day?.split('-').reverse().join('/');
const percent=n=>n>0&&n<.1?'< 0,1%':n<100&&n>99.9?'> 99,9%':quantityText(Math.round(n*10)/10)+'%';

function AreaSources({area,data,drawings}){
  const src=area.selection;
  if(!src){
    const first=area.services.find(s=>s.points?.length);
    return <p className="wa-note">{first?['Traçado cadastrado',first.lengthMeters>0&&fmt(first.lengthMeters,'m'),drawings.describe(first.source)].filter(Boolean).join(' · '):'Trecho sem geometria vinculada.'}</p>;
  }
  const refs=src.items||[];
  const sourceCount=src.count||refs.length;
  return <div className="wa-source">
    <div className="wa-source-value">
      <span><Shapes size={15}/>Quantidade da seleção</span><strong>{baseText(src)}</strong>
    </div>
    <div className="wa-origin">
      <strong>{src.layer} · {count(sourceCount,'objeto','objetos')}</strong>
      <span>{drawings.describe(src)}</span>
      {!!refs.length&&<details>
        <summary>Objetos selecionados</summary>
        <ul>{refs.map(r=><li key={r.id}>{[
          data.cadAliases?.[r.id]?.name,'ID '+(r.objectId||r.id),
          r.quantity>0&&fmt(r.quantity,src.baseUnit)
        ].filter(Boolean).join(' · ')}</li>)}</ul>
      </details>}
    </div>
  </div>;
}

const statusColor={'Concluído':'green','Em execução':'amber','Previsto':'gray','Bloqueado':'red'};
function Service({section:s,metrics:m,onAction,located,drawings}){
  const act=type=>()=>onAction({type,sectionId:s.id});
  const unconfirmed=!!s.needsQuantityReview;
  const pending=m.pending>1e-7;
  const finished=m.reported+1e-7>=s.target;
  return <article className="wa-service" aria-label={serviceTitle(s)}>
    <div className="wa-row">
      <h4>{serviceTitle(s)}</h4>
      <span className={'badge '+statusColor[m.status]}>{m.status}</span>
    </div>
    <div className="wa-note">{[s.responsible&&'Responsável · '+s.responsible,s.deadline&&'Prazo · '+due(s.deadline)].filter(Boolean).join('  ·  ')}</div>
    {s.takeoff&&<div className="wa-note">Meta · {[drawings.describe(s.takeoff),s.takeoff.layer].filter(Boolean).join(' · ')}</div>}
    {s.blocked&&<p className="wa-warning">{s.blockReason||'Serviço com impedimento.'}</p>}
    {unconfirmed?<p className="wa-warning">Confira a meta para planejar e registrar a execução.</p>:<>
      <div className="wa-row wa-meter">
        <span>Meta de execução <b>{goalText(s.target,s.unit)}</b> · Aprovado <b>{goalText(m.approved,s.unit)}</b></span>
        <b>{percent(m.pct)}</b>
      </div>
      <div className="progress" role="progressbar" aria-label="Execução aprovada" aria-valuenow={m.pct}>
        <i style={{width:m.pct+'%'}}/>
      </div>
      {pending&&<p className="wa-pending">{goalText(m.pending,s.unit)} em conferência</p>}
    </>}
    <div className="wa-balance">
      <span>Recursos orçados <b>{exactMoney(m.budget)}</b></span>
      <span>Custo incorrido <b>{exactMoney(m.actual)}</b></span>
    </div>
    <div className="wa-primary">
      {!unconfirmed&&<button type="button" className="btn secondary" onClick={act('schedule')}><CalendarDays size={15}/>Planejar execução</button>}
      {!unconfirmed&&!finished&&<button type="button" className="btn primary" onClick={act('entry')}><Plus size={15}/>Registrar execução</button>}
      <button type="button" className={'btn '+(unconfirmed?'primary':'secondary')} onClick={act(s.takeoff?'takeoff':'goal')}><Target size={15}/>{s.takeoff?'Conferir meta':unconfirmed?'Definir meta':'Editar meta'}</button>
      {!s.takeoff&&<button type="button" className="wa-link" onClick={act('takeoff')}><Ruler size={15}/>Medir no projeto</button>}
    </div>
    <div className="wa-links">
      <button type="button" className="wa-link" onClick={act('diary')}><ClipboardList size={15}/>Diário</button>
      <button type="button" className="wa-link" onClick={act('resource')}><Package size={15}/>Recursos</button>
      <button type="button" className="wa-link" onClick={act('costs')}><Wallet size={15}/>Custos</button>
      {s.areaId&&located&&<button type="button" className="wa-link" onClick={act('map')}><MapPin size={15}/>Ver serviço na planta</button>}
      <button type="button" className="wa-link" onClick={act('section')}><Settings2 size={15}/>Editar cadastro</button>
    </div>
  </article>;
}

function AreaDetails({area,data,onAction,onSave,estimate,drawings}){
  const services=useMemo(()=>area.services.map(section=>({section,metrics:sectionMetrics(data,section)})),[data,area]);
  const act=type=>()=>onAction({type,id:area.id});
  const located=hasDrawing(area);
  const address=area.street&&area.street!=='A definir'&&area.street!==area.name?area.street:'';
  return <section className="wa-panel wa-detail" aria-label="Detalhes do trecho">
    <div className="wa-header">
      <div className="wa-row">
        <span className="wa-code">{area.code}</span>
        <div className="wa-links">
          <button className="wa-link" type="button" onClick={act('renameArea')}><Pencil size={14}/>Renomear trecho</button>
          {located&&<button className="wa-link" type="button" onClick={act('areaMap')}><Crosshair size={16}/>Localizar na planta</button>}
        </div>
      </div>
      <h2>{area.name}</h2>
      {address&&<p className="wa-address"><MapPin size={14}/>{address}</p>}
      <AreaSources {...{area,data,drawings}}/>
      <SavedManilhas {...{area,data}}/>
      <div className="wa-planning">
        <div><small>Ordem de execução</small>
          {areaCount(data)===1?<strong>1º</strong>:<OrderButtons data={data} area={area} onSave={onSave}/>}
        </div>
        <button type="button" onClick={()=>onAction({type:'schedule',areaId:area.id})}>
          <small><CalendarDays size={14}/>Cronograma</small><strong>{area.date?due(area.date):'Definir data'}</strong>
        </button>
        <button type="button" onClick={()=>onAction({type:'budget',areaId:area.id})}>
          <small><Wallet size={14}/>Orçamento estimado</small><strong>{estimate?.amount==null?'Orçar trecho':exactMoney(estimate.amount)+(estimate.complete?'':' · parcial')}</strong>
        </button>
        <button type="button" onClick={()=>onAction({type:'takeoff',areaId:area.id})}>
          <small><Ruler size={14}/>Quantitativos</small><strong>{area.selection?'Ver seleção':'Medir no projeto'}</strong>
        </button>
      </div>
    </div>
    <div className="wa-row wa-heading">
      <h3>Serviços · {services.length}</h3>
      <button className="btn secondary" type="button" onClick={act('addService')}><Plus size={16}/>Adicionar serviço</button>
    </div>
    {services.length===0?<div className="wa-no-service">
      <Layers size={22}/><div><h4>Trecho definido</h4><p>Adicione o primeiro serviço para definir a meta, planejar a equipe e acompanhar a execução.</p></div>
    </div>:services.map(row=><Service key={row.section.id} {...row} onAction={onAction} located={located} drawings={drawings}/>)}
    {services.length>1&&<div className="wa-total">
      <strong>Total do trecho</strong>
      <div className="wa-balance">
        <span>Recursos orçados <b>{exactMoney(services.reduce((sum,r)=>sum+r.metrics.budget,0))}</b></span>
        <span>Custo incorrido <b>{exactMoney(services.reduce((sum,r)=>sum+r.metrics.actual,0))}</b></span>
      </div>
    </div>}
  </section>;
}

export default function WorkAreas({data,onAction,onSave,focusId,labels,initialDiscipline='Todas'}){
  const rows=useMemo(()=>areaRows(data).map(area=>{
    const first=area.services[0];
    const label=area.legacy&&first?.origin==='automatic'&&!first.customName?labels?.get(first.id):null;
    if(!label)return area;
    return {...area,name:label.name,street:label.street};
  }),[data,labels]);
  const estimates=useMemo(()=>estimateAreas(data).rows,[data]);
  const drawings=useMemo(()=>areaDrawings(data,rows),[data,rows]);
  const [fileId,setFileId]=useState('');
  const services=rows.flatMap(a=>a.services);
  const inactive=data.sections.length-services.length;
  const choices=[...new Set(rows.flatMap(a=>a.services.map(s=>s.discipline)).filter(Boolean))];
  const initialFilter=choices.includes(initialDiscipline)?initialDiscipline:'';
  const [selected,select]=useState(focusId),[query,search]=useState(''),[discipline,limit]=useState(initialFilter);
  const currentButton=useRef(null);
  useEffect(()=>{select(focusId);search('');setFileId('');limit(focusId?'':initialFilter);},[focusId,initialFilter]);
  const filter=choices.includes(discipline)?discipline:'';
  const terms=fold(query).split(/\s+/).filter(Boolean);
  const visible=rows.filter(a=>{
    if(!fromDrawing(a,fileId))return false;
    if(filter&&!a.services.some(s=>s.discipline===filter))return false;
    if(!terms.length)return true;
    const haystack=fold([a.code,a.name,a.street,drawings.describe(areaOrigin(a)),...a.services.flatMap(s=>[s.service,s.name,s.street,s.discipline,s.responsible,drawings.describe(s.takeoff)])].join(' '));
    return terms.every(term=>haystack.includes(term));
  });
  const current=visible.find(a=>a.id===selected||a.services.some(s=>s.id===selected))||visible[0];
  useEffect(()=>{
    const node=currentButton.current;
    if(!node)return;
    const parent=node.parentNode;
    const top=node.offsetTop-parent.scrollTop;
    if(top<0||top+node.offsetHeight>parent.clientHeight)parent.scrollTop=node.offsetTop;
  },[current?.id,visible.length]);
  return <div className="wa">
    <div className="wa-row wa-bar">
      <div><strong>{count(rows.length,'trecho','trechos')}</strong> · {count(services.length,'serviço','serviços')}</div>
      <button className="btn primary" type="button" onClick={()=>onAction({type:'define'})}><Shapes size={17}/>Definir trecho na planta</button>
    </div>
    {!rows.length?<div className="wa-panel wa-empty">
      <Shapes size={34}/><h2>Defina seu primeiro trecho</h2>
      <p>Selecione os polígonos, linhas ou pontos do projeto e dê um nome ao trecho. Cada serviço poderá ter sua própria meta.</p>
    </div>:<div className="wa-columns">
      <section className="wa-panel wa-catalog" aria-label="Lista de trechos">
        <div className="wa-filters">
          <label><Search size={16}/><input type="search" placeholder="Trecho, via ou serviço" aria-label="Buscar trecho, rua ou serviço" value={query} onChange={e=>search(e.target.value)}/></label>
          <AreaDrawingFilter drawings={drawings} value={fileId} change={setFileId}/>
          <select aria-label="Filtrar trechos por disciplina" value={filter} onChange={e=>limit(e.target.value)}>
            <option value="">Todas as disciplinas</option>
            {choices.map(name=><option key={name}>{name}</option>)}
          </select>
        </div>
        <div className="wa-list">
          {visible.map(a=><button key={a.id} type="button" aria-pressed={a===current} ref={a===current?currentButton:null} onClick={()=>select(a.id)}>
            <span className="wa-code">{a.code}</span>
            <span><b>{a.position}º · {a.name}</b><small>{[a.selection&&baseText(a.selection),count(a.services.length,'serviço','serviços')].filter(Boolean).join(' · ')}</small></span>
            <ChevronRight size={16}/>
          </button>)}
        </div>
        {!current&&<div className="wa-empty"><p>Nenhum trecho neste filtro.</p><button type="button" className="wa-link" onClick={()=>{search('');limit('');setFileId('');}}>Limpar filtros</button></div>}
      </section>
      {current&&<AreaDetails area={current} estimate={estimates.find(e=>e.area.id===current.id)} {...{data,onAction,drawings}} onSave={async(next,action)=>{await onSave(next,action);select(current.id);}}/>}
    </div>}
    {inactive>0&&<details className="wa-inactive"><summary>Eixos antigos sem uso ({inactive})</summary>
      <p>Estas sugestões foram preservadas no histórico da obra e ficam fora do planejamento e da sobreposição. Para usar uma delas, selecione os objetos em Quantitativos.</p>
      <ul>{data.sections.filter(s=>!services.includes(s)).map(s=><li key={s.id}>{s.name}</li>)}</ul>
    </details>}
  </div>;
}

export function AreaDialog({data,dialog,onSave,onClose}){
  const area=useMemo(()=>areaRows(data).find(a=>a.id===dialog.id),[data,dialog.id]);
  const rename=dialog.type==='renameArea';
  const title=rename?'Renomear trecho':'Adicionar serviço';
  const [form,setForm]=useState(()=>({
    name:area?.name||'',street:area?.street||'',discipline:serviceDiscipline(drawingKey(data,areaOrigin(area)?.fileId)),service:'',responsible:'',deadline:'',
    useBase:false,quantity:'',unit:area?.selection?.baseUnit||'m',confirmed:false
  }));
  const [busy,setBusy]=useState(false),[error,fail]=useState('');
  if(!area)return <Modal title={title} onClose={onClose}><p role="alert">Trecho indisponível. Reabra a obra.</p></Modal>;
  const src=area.selection;
  const eligible=src?.base>0&&baseQuantity(src)>0&&units.includes(src.baseUnit);
  const useBase=eligible&&form.useBase;
  const unit=useBase?src.baseUnit:form.unit;
  let amount,quantityError;
  if(useBase)amount=baseQuantity(src);
  else if(form.quantity)try{amount=parseTarget(form.quantity);}catch(err){quantityError=err.message;}
  function change(fields){fail('');setForm(prev=>({...prev,confirmed:false,...fields}));}
  function field(key,label,options={}){
    return <label className="field"><span>{label}</span><input name={key} maxLength={200} value={form[key]} onChange={e=>change({[key]:e.target.value})} {...options}/></label>;
  }
  async function submit(event){
    event.preventDefault();
    if(busy)return;
    setBusy(true);fail('');
    try{
      let next,action;
      if(rename){
        next=renameWorkArea(data,area.id,{name:form.name,street:form.street});
        action='Trecho renomeado · '+area.name+' → '+form.name.trim();
      }else{
        next=addAreaService(data,area.id,{...form,useBase,quantity:useBase?String(amount):form.quantity,unit});
        action='Serviço adicionado · '+area.name+' · '+serviceTitle(form)+' · '+goalText(amount,unit);
      }
      await onSave(next,action);onClose();
    }catch(err){fail(err.message);}
    finally{setBusy(false);}
  }
  return <Modal title={title} subtitle={<span className="wa-caption">{rename?area.code:area.code+' · '+area.name}</span>} onClose={()=>!busy&&onClose()}>
    <form onSubmit={submit} className="wa-form">
      <fieldset disabled={busy}>
        {rename?<>{field('name','Nome do trecho',{autoFocus:true,required:true})}
          {field('street','Rua ou setor')}
          <p className="form-hint">A alteração vale para todos os serviços do trecho. Geometria, metas e lançamentos serão preservados.</p>
        </>:<>
          <label className="field"><span>Disciplina</span><select name="discipline" required value={form.discipline} onChange={e=>change({discipline:e.target.value})}>
            <option value="">Escolha a disciplina</option>{disciplines.map(d=><option key={d}>{d}</option>)}
          </select></label>
          {field('service','Serviço ou etapa (opcional)',{placeholder:'Ex. Compactação da sub-base'})}
          <div className="wa-pair">
            {field('responsible','Responsável',{placeholder:'A definir'})}
            {field('deadline','Prazo previsto',{type:'date'})}
          </div>
          <h3>Meta de execução</h3>
          {eligible&&<label className="check wa-use-base">
            <input type="checkbox" checked={form.useBase} onChange={e=>change({useBase:e.target.checked})}/>
            <span>Usar a quantidade da seleção · <b>{baseText(src)}</b></span>
          </label>}
          {!useBase&&<div className="wa-pair wa-values">
            {field('quantity','Quantidade',{required:true,inputMode:'decimal',placeholder:'Ex. 125,50',maxLength:30})}
            <label className="field"><span>Unidade</span>
              <select name="unit" value={form.unit} onChange={e=>change({unit:e.target.value})} required>
                {units.map(u=><option key={u}>{u}</option>)}
              </select>
            </label>
          </div>}
          {quantityError&&<p className="form-error" role="alert">{quantityError}</p>}
          <label className="check">
            <input type="checkbox" required disabled={!amount} checked={form.confirmed} onChange={e=>change({confirmed:e.target.checked})}/>
            <span>Confiro a meta{amount>0&&<> de <b>{goalText(amount,unit)}</b></>} para este serviço.</span>
          </label>
        </>}
      </fieldset>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button>
        <button type="submit" className="btn primary" disabled={busy||(rename?!form.name.trim():!form.confirmed||!form.discipline)}>
          <Save size={16}/>{busy?'Salvando…':rename?'Salvar nome':'Salvar serviço'}
        </button>
      </div>
    </form>
  </Modal>;
}
