import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Calculator,CalendarDays,Check,Crosshair,Download,Package,Ruler,Save,Search,Shapes} from 'lucide-react';
import {csvCell,download,exactMoney,quantityText} from './model.js';
import {estimateAreas,previewEstimate,setAreaEstimate,setAreaEstimates} from './areaBudget.js';
import {areaDrawings,areaOrigin,fromDrawing} from './areaDrawings.js';
import AreaDrawingFilter from './AreaDrawingFilter.jsx';
import './areaBudget.css';

const priceable=item=>item?.quantity>0&&item.unit&&!item.section?.needsQuantityReview;
const quantity=item=>priceable(item)?quantityText(item.quantity)+' '+item.unit:'A conferir';
const amount=value=>value==null?'—':exactMoney(value);
const rateFormat=new Intl.NumberFormat('pt-BR',{useGrouping:false,minimumFractionDigits:2,maximumFractionDigits:12});
const rateText=value=>value==null?'':rateFormat.format(value);
const fold=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
const stage=section=>[section.discipline,section.service!==section.discipline&&section.service].filter(Boolean).join(' · ')||section.name;
const priceFields=item=>({rate:rateText(item.rate),source:item.source||''});
const draftFor=row=>({mode:row.mode,...priceFields(row),services:row.services.map(item=>({sectionId:item.section.id,...priceFields(item)}))});
const status=item=>item.complete?'Orçado':item.amount==null?'Pendente':'Parcial';

// Export only the active calculation for each stretch. An estimate using
// resources must never also count the corresponding unit-price alternative.
function exportBudget(rows){
  const lines=[['Ordem','Código','Trecho','Data prevista','Desenho','Camada','Critério','Serviço','Quantidade','Unidade','Preço unitário (R$)','Fonte','Valor estimado (R$)','Situação','Revisão do trecho','Desenho da meta','Revisão da meta','Camada da meta']];
  for(const row of rows){
    const {area}=row;
    const selection=areaOrigin(area);
    const targets=row.mode==='area'?[row]:row.services.length?row.services:[null];
    for(const item of targets){
      const resources=item?.usingResources;
      const goal=item?.section?.takeoff;
      lines.push([area.position,area.code,area.name,area.date?.split('-').reverse().join('/'),selection?.file||selection?.name,selection?.layer,
        row.mode==='area'?'Trecho':resources?'Recursos orçados':'Serviço',item?.section?stage(item.section):'',
        priceable(item)?String(item.quantity).replace('.',','):'',item?.unit,resources?'':rateText(item?.rate),
        resources?'Recursos planejados':item?.source,item?.amount!=null?item.amount.toFixed(2).replace('.',','):'',status(item||row),
        selection?.revision,goal?.file,goal?.revision,goal?.layer]);
    }
  }
  download('manny-orcamento-por-trecho.csv','\uFEFF'+lines.map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
}

function PriceFields({value,item,onChange}){
  return <div className="ab-fields">
    <label>Preço unitário (R$/{item.unit})
      <input inputMode="decimal" autoComplete="off" name="rate" value={value.rate} placeholder={item.hasResources?'Usar recursos':'A cotar'}
        onChange={e=>onChange({rate:e.target.value})}/>
    </label>
    <label>Fonte ou cotação (opcional)
      <input type="text" name="source" maxLength={200} value={value.source} disabled={!value.rate.trim()} placeholder="Fornecedor, referência ou data"
        onChange={e=>onChange({source:e.target.value})}/>
    </label>
  </div>;
}

function EstimateForm({row,draft,edit,busy,save,onAction,drawings}){
  const {area,services}=row;
  const f=draft||draftFor(row);
  const update=patch=>edit({...f,...patch});
  let preview,error;
  try{preview=draft?previewEstimate(row,f):row;}catch(e){error=e.message;}
  const selection=area.selection;
  const byArea=f.mode==='area';
  const measured=priceable(row);
  const date=area.date?.split('-').reverse().join('/');
  const detail=type=>onAction({type,areaId:area.id});
  const canSave=!error&&!!draft&&!busy;
  return <form className="ab-form ab-panel" onSubmit={e=>{e.preventDefault();if(canSave)save(f);}}>
    <header>
      <div className="ab-flex">
        <span className="ab-ident"><span className="ab-code">{area.code}</span> Ordem {area.position}</span>
        <div className="ab-nav">
          <button type="button" onClick={()=>detail('takeoff')}><Ruler size={15}/>Quantitativos</button>
          {selection&&<button type="button" onClick={()=>onAction({type:'areaMap',id:area.id})}><Crosshair size={15}/>Ver na planta</button>}
          <button type="button" onClick={()=>detail('schedule')}><CalendarDays size={15}/>Cronograma</button>
        </div>
      </div>
      <h2>{area.name}</h2>
      <div className="ab-origin">
        {measured&&<strong><Shapes size={16}/>{quantity(row)}</strong>}
        {areaOrigin(area)&&<span>{[drawings.describe(areaOrigin(area)),selection?.layer].filter(Boolean).join(' · ')}</span>}
        {date&&<span>Previsto para {date}</span>}
      </div>
    </header>
    <fieldset disabled={busy}>
      <legend>Como estimar este trecho?</legend>
      <div className="ab-method">
        <button type="button" aria-pressed={byArea} disabled={!measured} onClick={()=>!byArea&&update({mode:'area'})}><Ruler size={16}/>Pelo quantitativo</button>
        <button type="button" aria-pressed={!byArea} disabled={!services.length} onClick={()=>byArea&&update({mode:'services'})}><Package size={16}/>Por serviço</button>
      </div>
      {byArea?<div className="ab-part">
        <p>Informe o preço por {row.unit} para o trecho inteiro. Os custos dos serviços ficam fora desta conta.</p>
        <PriceFields value={f} item={row} onChange={update}/>
        {preview?.rate!=null&&<p className="ab-equation">{quantity(row)} × R$ {rateText(preview.rate)}/{row.unit} = <b>{amount(preview.amount)}</b></p>}
      </div>:!services.length?<div className="ab-part">
        <p>Inclua um serviço e defina a meta para calcular a estimativa.</p>
        <button type="button" className="btn secondary" onClick={()=>onAction({type:'addService',id:area.id})}>Adicionar serviço</button>
      </div>:<>
        <p>O preço unitário substitui os recursos do serviço na estimativa. Deixe o preço em branco para usar os recursos planejados.</p>
        {services.map((item,i)=>{
          const actual=preview?.services[i];
          const value=f.services[i];
          return <section className="ab-part" key={item.section.id} aria-label={stage(item.section)}>
            <div className="ab-flex"><h3>{stage(item.section)}</h3><strong>{quantity(item)}</strong></div>
            {item.section.takeoff&&<p>Meta · {[drawings.describe(item.section.takeoff),item.section.takeoff.layer].filter(Boolean).join(' · ')}</p>}
            {priceable(item)?<PriceFields item={item} value={value} onChange={patch=>update({services:f.services.map((v,n)=>n===i?{...v,...patch}:v)})}/>:
              <button type="button" className="ab-link" onClick={()=>onAction({type:'takeoff',sectionId:item.section.id})}>Conferir quantidade em Quantitativos</button>}
            <div className="ab-subtotal">
              <span>{actual?.usingResources?(actual.resourcesComplete?'Recursos planejados':'Recursos com pendências'):
                actual?.rate!=null&&priceable(item)?quantity(item)+' × R$ '+rateText(actual.rate)+'/'+item.unit:'Preço pendente'}</span>
              <b>{amount(actual?.amount)}</b>
            </div>
          </section>;
        })}
      </>}
    </fieldset>
    <footer>
      {error&&<p role="alert" className="ab-error">{error}</p>}
      <div className="ab-flex">
        <div aria-live="polite">
          <span>{draft?'Prévia do trecho':'Estimativa do trecho'}{preview&&!preview.complete&&preview.amount!=null?' · parcial':''}</span>
          <strong>{amount(preview?.amount)}</strong>
        </div>
        <div className="ab-actions">
          {draft&&<button type="button" className="ab-link" disabled={busy} onClick={()=>edit(null)}>Descartar</button>}
          <button type="submit" className="btn primary" disabled={!canSave}><Save size={16}/>{busy?'Salvando…':'Salvar estimativa'}</button>
        </div>
      </div>
    </footer>
  </form>;
}

export default function AreaBudget({data,onSave,onAction,focusId,onPricesPending}){
  const {rows,pending,complete,total}=useMemo(()=>estimateAreas(data),[data]);
  const drawings=useMemo(()=>areaDrawings(data,rows.map(r=>r.area)),[data,rows]);
  const [fileId,setFileId]=useState('');
  const [selection,select]=useState(focusId),[query,search]=useState(''),[missing,filter]=useState(false);
  const [busy,setBusy]=useState(false),[error,fail]=useState(''),[drafts,store]=useState(new Map());
  const form=useRef(null),currentButton=useRef(null);
  useEffect(()=>{
    onPricesPending?.(drafts.size>0);
    return ()=>onPricesPending?.(false);
  },[onPricesPending,drafts.size]);
  const terms=fold(query).split(/\s+/).filter(Boolean);
  const visible=rows.filter(({area,complete})=>{
    if(!fromDrawing(area,fileId))return false;
    if(missing&&complete)return false;
    if(!terms.length)return true;
    const name=fold([area.code,area.name,area.street,drawings.describe(areaOrigin(area)),...area.services.flatMap(s=>[stage(s),drawings.describe(s.takeoff)])].join(' '));
    return terms.every(word=>name.includes(word));
  });
  const current=visible.find(r=>r.area.id===selection)||visible[0];
  const id=current?.area.id;
  const count=rows.length-pending;
  useEffect(()=>{select(focusId);search('');filter(false);setFileId('');},[focusId]);
  useEffect(()=>{
    const node=currentButton.current;
    if(!node)return;
    const parent=node.parentNode;
    if(node.offsetTop<parent.scrollTop||node.offsetTop+node.offsetHeight>parent.scrollTop+parent.clientHeight)
      parent.scrollTop=node.offsetTop;
  },[id,visible.length]);
  useEffect(()=>{
    if(focusId&&focusId===id&&window.matchMedia('(max-width:875px)').matches)
      form.current?.scrollIntoView({block:'start'});
  },[focusId]);
  function edit(value){
    fail('');
    store(previous=>{
      const next=new Map(previous);
      if(value)next.set(id,value);else next.delete(id);
      return next;
    });
  }
  async function save(value){
    if(busy)return;
    setBusy(true);fail('');
    try{
      const next=setAreaEstimate(data,id,value);
      await onSave(next,'Estimativa do trecho · '+current.area.code+' · '+current.area.name);
      edit(null);
      if(missing&&!estimateAreas(next).pending)filter(false);
    }catch(e){fail(e.message);}
    finally{setBusy(false);}
  }
  async function saveAll(){
    if(busy||!drafts.size)return;
    setBusy(true);fail('');
    try{
      const next=setAreaEstimates(data,drafts);
      await onSave(next,'Orçamento · '+drafts.size+(drafts.size===1?' estimativa salva':' estimativas salvas'));
      store(new Map());filter(false);
    }catch(e){fail(e.message);}
    finally{setBusy(false);}
  }
  if(!rows.length)return <section className="ab ab-panel ab-empty">
    <Calculator size={30}/><h2>Comece pelo quantitativo</h2><p>Selecione os objetos do desenho e salve o trecho para estimar seu custo.</p>
    <button className="btn primary" onClick={()=>onAction({type:'define'})}><Shapes size={16}/>Definir trecho</button>
  </section>;
  return <div className="ab">
    <div className="ab-summary ab-panel">
      <div>
        <span>{complete?'Estimativa da obra':'Estimativa parcial da obra'}</span>
        <strong>{rows.some(r=>r.amount!=null)?amount(total):'A cotar'}</strong>
      </div>
      <div className="ab-coverage">
        <div className="ab-flex"><b>{count} de {rows.length} {rows.length===1?'trecho orçado':'trechos orçados'}</b>
          <span>{pending?pending+(pending===1?' pendente':' pendentes'):<><Check size={14}/>Completo</>}</span>
        </div>
        <div className="progress"><i style={{width:100*count/rows.length+'%'}}/></div>
      </div>
      <button type="button" className="btn secondary" onClick={()=>exportBudget(rows)}><Download size={16}/>Exportar CSV</button>
    </div>
    <div className="ab-caption">
      <span>O total e o CSV consideram os valores salvos de toda a obra. A estimativa não lança despesas.</span>
      {!!drafts.size&&<button type="button" className="btn secondary" id="save-area-prices" onClick={saveAll} disabled={busy}>Salvar alterações ({drafts.size})</button>}
      {!!drafts.size&&<b role="status">{drafts.size} {drafts.size===1?'trecho com alterações sem salvar':'trechos com alterações sem salvar'}</b>}
    </div>
    <div className="ab-columns">
      <aside className="ab-panel">
        <div className="ab-tools">
          <label><Search size={16}/><input type="search" disabled={busy} aria-label="Buscar trecho ou serviço" placeholder="Trecho ou serviço" value={query} onChange={e=>search(e.target.value)}/></label>
          <AreaDrawingFilter drawings={drawings} value={fileId} change={setFileId} disabled={busy}/>
          <label><input type="checkbox" disabled={busy} checked={missing} onChange={e=>filter(e.target.checked)}/>Somente pendentes</label>
        </div>
        <div className="ab-list">
          {visible.map(row=><button type="button" key={row.area.id} disabled={busy} aria-pressed={row===current}
            ref={row===current?currentButton:null} onClick={()=>{select(row.area.id);fail('');}}>
            <span className="ab-code">{row.area.code}</span>
            <span><b>{row.area.name}</b>
              <small>{row.quantity>0?quantity(row):'Por serviço'} · {row.amount!=null?amount(row.amount):'A cotar'}</small>
              {drafts.has(row.area.id)?<em>Alterações sem salvar</em>:!row.complete&&row.amount!=null?<em>Parcial</em>:null}
            </span>
          </button>)}
        </div>
        {!visible.length&&<div className="ab-empty"><p>Nenhum trecho neste filtro.</p><button type="button" className="ab-link" onClick={()=>{filter(false);search('');setFileId('');}}>Limpar filtros</button></div>}
      </aside>
      <div ref={form} className="ab-editor">
        {current&&<EstimateForm key={id} row={current} draft={drafts.get(id)} {...{busy,edit,save,onAction,drawings}}/>}
        {error&&<p className="ab-error" role="alert">{error}</p>}
      </div>
    </div>
  </div>;
}
