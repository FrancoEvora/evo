import React,{useMemo,useState,useRef} from 'react';
import {createPortal} from 'react-dom';
import {CalendarCheck,ChevronRight,TriangleAlert} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {confirmPublication,publicationOptions,previewPublication} from './vdcApply.js';
import {activityLabel,displayDate as date} from './vdcScenarioTools.js';
import {goalPercent,commitmentGoal} from './commitmentGoal.js';
import {quantityText as qty, money} from './model.js';
import './vdcApply.css';

const count=(n,one,many)=>n+' '+(n===1?one:many);
const period=c=>date(c.start)+(c.start===c.end?'':' a '+date(c.end));
const orderText=(c,unit)=>period(c)+' · '+qty(c.quantity)+' '+unit+' · '+c.responsible+
  (c.capacity?' · '+qty(c.capacity)+' '+unit+'/dia':'');
const firstEdit=c=>({id:c.row.id,start:c.proposed.start,end:c.proposed.end,quantity:c.proposed.quantity,responsible:c.proposed.responsible});
const goTo=(type,item)=>({type,day:item.input.start,sectionId:item.row.sectionId,areaId:item.row.areaId});

export function ApplyReceipt({receipt,onAction,close}){
  return <section className="va-receipt" role="status">
    <div><b>{receipt.summary}</b><p>Primeira ordem em {date(receipt.order.day)}. Consulte o planejamento para conferir todas.</p></div>
    <div><button className="btn primary" onClick={()=>onAction(receipt.order)}>Ver ordem</button>
      <button className="btn secondary" onClick={()=>onAction(receipt.planning)}>Planejamento</button>
      <button className="text-button" onClick={close}>Fechar</button></div>
  </section>;
}

function Entry({item,edit,toggle,change}){
  const {row,previous,proposed,free,earliest}=item;
  const goal=edit&&commitmentGoal({quantity:edit.quantity},row.target);
  const field=(key,text,type='text',props={})=><label>{text}<input type={type} value={edit[key]} {...props}
    onChange={e=>change({...edit,[key]:e.target.value})}/></label>;
  return <div className={'va-order'+(edit?' va-selected':'')}>
    <label className="va-pick">
      <input type="checkbox" checked={!!edit} onChange={toggle}/>
      <span><b>{activityLabel(row)}</b>
        <small>{edit?'Proposta inicial':!item.differs?'Já programada':previous?'Revisar ordem futura':'Nova ordem'} · {orderText(proposed,row.unit)}</small>
      </span>
    </label>
    {!!edit&&<div className="va-details">
      {previous&&<small>Hoje na agenda · {orderText(previous,row.unit)}</small>}
      {item.adjusted&&<small>Início ajustado para preservar o período em andamento.</small>}
      {item.shifted&&<small>Datas propostas após a entrega de {item.predecessor.code}.</small>}
      <div className="va-grid">
        {field('start','Início','date',{min:earliest})}
        {field('end','Entrega','date',{min:edit.start||earliest})}
        {field('quantity','Meta ('+row.unit+')','text',{inputMode:'decimal',maxLength:25})}
        {field('responsible','Responsável','text',{maxLength:200,placeholder:'Nome ou equipe'})}
      </div>
      <div className="va-balance"><small>{goal.error||goalPercent(goal.quantity,row.target)+' do serviço'} · {qty(free)} {row.unit} livres</small>
        <button type="button" className="text-button" onClick={()=>change({...edit,quantity:free})}>Usar saldo</button></div>
    </div>}
  </div>;
}

function Review({review}){
  const {changes,dates,created,updated,peak,limit}=review;
  const byArea=new Map(dates.map(d=>[d.area.id,d]));
  return <>
    <b>{count(created,'ordem nova','ordens novas')} · {count(updated,'ordem revisada','ordens revisadas')} · {count(dates.length,'data de trecho alterada','datas de trechos alteradas')}</b>
    <p>Pico estimado após as alterações · {count(peak,'equipe','equipes')}{limit?' de '+limit+' disponíveis':''}. Cada ordem preservada conta como uma equipe.</p>
    {limit&&peak>limit?<div className="va-notice"><TriangleAlert size={16}/> A demanda supera a disponibilidade em {count(peak-limit,'equipe','equipes')}. Reavalie os turnos e a alocação.</div>:null}
    <div className="va-list">
      {changes.map(({row,input,warnings,previous,predecessor,oldPredecessor,area})=>{
        const dateChange=byArea.get(area.id);
        return <div className="va-order va-check" key={row.id}>
          <b>{activityLabel(row)}</b>
          {previous&&<small>Antes · {orderText(previous,row.unit)}{oldPredecessor?' · Após '+oldPredecessor.code:''}</small>}
          <strong>{previous?'Depois':'Nova ordem'} · {orderText(input,row.unit)}{predecessor?' · Após '+predecessor.code:''}</strong>
          <small>Data prevista do trecho · {area.date?date(area.date):'Sem data'}{dateChange?' → '+date(dateChange.date):' (mantida)'}</small>
          {warnings.length>0&&<ul className="va-notice">{warnings.map(w=><li key={w}>{w}</li>)}</ul>}
        </div>;
      })}
    </div>
  </>;
}

export default function ApplyDialog({data,scenarioId,close}){
  const {source,selected}=useRef({source:data,selected:scenarioId}).current;
  const {rows,plan,scenario}=useMemo(()=>publicationOptions(source,selected),[source,selected]);
  const [edits,setEdits]=useState(new Map());
  const [review,preview]=useState(null),[busy,wait]=useState(false),[error,warn]=useState('');
  const [checked,accept]=useState(false);
  const editable=rows.filter(c=>!c.lock),available=editable.filter(c=>c.differs),locked=rows.filter(c=>c.lock);
  const top=useRef(null);
  const reset=next=>{setEdits(next);warn('');};
  function toggle(c){
    const next=new Map(edits);
    if(!next.delete(c.row.id))next.set(c.row.id,firstEdit(c));
    reset(next);
  }
  function stage(value){
    preview(value);accept(false);warn('');
    top.current?.closest('.modal')?.scrollTo(0,0);
  }
  function prepare(){
    try{stage(previewPublication(source,scenario.id,[...edits.values()],plan.asOf));}
    catch(e){warn(e.message);}
  }
  async function save(){
    if(busy||!checked||!review)return;
    wait(true);warn('');
    try{
      const next=confirmPublication(review,data);
      const summary=count(review.changes.length,'ordem aplicada','ordens aplicadas')+' · '+scenario.name;
      const receipt={summary,order:goTo('order',review.first),planning:goTo('schedule',review.first)};
      await close({next,receipt,action:'Planejamento atualizado pelo VDC · '+summary+' · '+review.changes.map(c=>c.row.code).join(', ').slice(0,450)});
    }catch(e){warn(e.message);wait(false);}
  }
  return createPortal(<Modal wide title={review?'Confirmar ordens de serviço':'Aplicar ao planejamento'}
    subtitle={scenario.name+' · '+plan.duration+' dias na simulação completa · '+money(plan.cost)+(plan.partial?' (parcial)':'')}
    onClose={()=>{if(!busy)close();}}>
    <div className="va" ref={top}>
      <p>{review?'Só as ordens abaixo entrarão na programação e na Ordem do dia.':'Selecione os serviços e ajuste a proposta. O saldo livre já desconta medições pendentes e ordens ativas.'} As medições, o orçamento, as ordens iniciadas e a linha de base ficam preservados.</p>
      {review?<Review review={review}/>:<>
        {!!available.length&&<div className="va-balance">
          <b>{count(edits.size,'serviço selecionado','serviços selecionados')}</b>
          <button type="button" className="text-button" onClick={()=>reset(edits.size?new Map():new Map(available.map(c=>[c.row.id,firstEdit(c)])))}>
            {edits.size?'Limpar seleção':'Selecionar alterações ('+available.length+')'}</button>
        </div>}
        {!available.length&&<p className="va-notice">{!editable.length?'Sem novas ordens disponíveis. Confira os serviços preservados.':'Todas as ordens disponíveis já correspondem ao cenário. Se necessário, selecione uma para ajustar.'}</p>}
        <div className="va-list">
          {editable.map(c=><Entry key={c.row.id} item={c} edit={edits.get(c.row.id)} toggle={()=>toggle(c)}
            change={next=>reset(new Map(edits).set(c.row.id,next))}/>)}
        </div>
        {!!locked.length&&<details className="va-locked" open={!editable.length}>
          <summary>Serviços preservados ({locked.length})</summary>
          {locked.map(({row,lock})=><p key={row.id}><b>{activityLabel(row)}</b> · {lock}</p>)}
        </details>}
        <small>O planejamento recebe datas, metas, capacidade e responsáveis. Os custos simulados e a quantidade de equipes permanecem no VDC.</small>
      </>}
      {error&&<div role="alert" className="va-notice">{error}</div>}
      <div className="va-footer">
        {review&&<label className="va-pick"><input type="checkbox" checked={checked} onChange={e=>accept(e.target.checked)} disabled={busy}/>
          <b>Conferi as datas, os responsáveis e os avisos.</b></label>}
        <div className="va-buttons">
          <button className="btn secondary" disabled={busy} onClick={()=>review?stage(null):close()}>{review?'Ajustar':'Cancelar'}</button>
          {review?<button className="btn primary" disabled={busy||!checked} onClick={save}><CalendarCheck size={16}/>{busy?'Aplicando…':'Confirmar e aplicar'}</button>:
            <button className="btn primary" disabled={!edits.size} onClick={prepare}>Revisar ordens ({edits.size}) <ChevronRight size={16}/></button>}
        </div>
      </div>
    </div>
  </Modal>,document.body);
}
