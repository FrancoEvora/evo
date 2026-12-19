import React,{useMemo,useState,useEffect} from 'react';
import {Archive,ArrowRight,FileDown} from 'lucide-react';
import {csvCell,exactMoney,quantityText as n,download} from './model.js';
import {displayDate,activityLabel} from './vdcScenarioTools.js';
import {productionHistory,benchmarkScenario} from './vdcHistory.js';

export default function VdcHistory({data,plan,scenario,onSave,loadHistory,projects,context,onUse,onDirty}){
  const [other,change]=useState(null),[busy,wait]=useState(false),[error,alert]=useState('');
  const [id,pick]=useState(''),[targetId,setTarget]=useState(''),[cost,usePrice]=useState(false),[label,rename]=useState(null);
  const source=other?.data||data,history=useMemo(()=>productionHistory(source),[source]);
  const fact=history.find(f=>f.id===id)||history[0];
  const candidates=plan.rows.filter(r=>fact&&!r.completed&&r.sectionId&&r.discipline===fact?.discipline&&r.unit===fact.unit);
  const target=candidates.find(r=>r.id===targetId)||candidates[0];
  const name=target&&fact?'Ritmo '+target.code+' · '+source.name.slice(0,60)+' '+fact.code:'';
  useEffect(()=>{onDirty(label!==null||cost||busy);return ()=>onDirty(false);},[onDirty,label,cost,busy]);
  const reset=()=>{alert('');usePrice(false);rename(null);setTarget('');};
  const choose=async value=>{
    if(!value){change(null);reset();pick('');return;}
    wait(true);
    try{const origin=await loadHistory(value);change({id:value,data:origin});reset();pick('');}
    catch(e){alert(e.message);}finally{wait(false);}
  };
  function csv(){
    const rows=[['Obra','Trecho','Local','Serviço','Disciplina','Equipe','Unidade','Aprovado','Dias com medição','Ritmo','Despesa registrada','Custo unitário','Última medição'],
      ...history.map(f=>[source.name,f.code,f.area,f.service,f.discipline,f.team,f.unit,n(f.amount),f.approvedDays,n(f.rate),f.cost==null?'':n(f.cost),f.unitCost==null?'':n(f.unitCost),f.last])];
    download('historico-vdc.csv','\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
  }
  async function save(){
    wait(true);alert('');
    try{
      const {draft,next}=benchmarkScenario(data,scenario,target,fact,label??name,cost);
      await onSave(next,'Cenário por produtividade · '+source.name+' / '+fact.code+' → '+target.code+' · '+n(fact.rate)+' '+target.unit+'/dia'+(cost?' com despesa unitária':''));
      onUse(draft.id);
    }catch(e){alert(e.message);}finally{wait(false);}
  }
  return <div className="vc-pane">
    <div className="vc-between"><h2><Archive size={18}/> Histórico de produtividade</h2>
    <button className="btn secondary" onClick={csv} disabled={!history.length}><FileDown size={15}/>Exportar CSV</button></div>
    <p>Compare a produção aprovada e as despesas registradas. Cada dia com medição entra uma vez no cálculo do ritmo do serviço.</p>
    {loadHistory&&<label className="vc-field">Obra de referência<select disabled={busy} value={other?.id||''} onChange={e=>choose(e.target.value)}>
      <option value="">{data.name} · Atual</option>{projects.filter(p=>p.id!==context.project).map(p=><option key={p.id} value={p.id}>{p.name} · {p.id.slice(0,6)}</option>)}
    </select></label>}
    {busy&&<p role="status">Aguarde…</p>}{error&&<p role="alert" className="vc-alert">{error}</p>}
    {!fact?<p>Esta obra ainda não possui produção aprovada por serviço.</p>:<>
    <div className="vc-table"><table><thead><tr>{['Trecho e serviço','Equipe','Aprovado','Dias','Ritmo','Despesa por unidade','Última medição'].map(h=><th key={h}>{h}</th>)}</tr></thead>
    <tbody>{history.map(f=><tr key={f.id} className={f===fact?'vc-current':''}>
      <td><button disabled={busy} onClick={()=>{pick(f.id);reset();}} aria-pressed={f===fact}>{f.code} · {f.service}</button><small>{f.discipline}</small></td>
      <td>{f.team||'—'}</td><td>{n(f.amount)} {f.unit}</td><td>{f.approvedDays}</td>
      <td>{n(f.rate)} {f.unit}/dia</td><td>{f.unitCost==null?'Sem dados':exactMoney(f.unitCost)+'/'+f.unit}</td><td>{displayDate(f.last)}</td>
    </tr>)}</tbody></table></div>
    {!!fact.resources.length&&<details><summary>Consumo registrado por {fact.unit} · {fact.code}</summary>
    {fact.resources.map((r,i)=><p key={i}>{r.name} · {n(r.rate)} {r.unit}/{fact.unit} ({n(r.used)} {r.unit} utilizados)</p>)}</details>}
    <h3>Testar o ritmo de {fact.code} em um novo cenário</h3>
    {!target?<p>Não há serviço em aberto da mesma disciplina e unidade nesta obra.</p>:<>
    <div className="vc-pair"><label className="vc-field">Serviço de destino<select disabled={busy} value={target.id} onChange={e=>{setTarget(e.target.value);rename(null);}}>
      {candidates.map(r=><option key={r.id} value={r.id}>{activityLabel(r)}</option>)}</select></label>
      <label className="vc-field">Nome do cenário<input disabled={busy} maxLength={120} value={label??name} onChange={e=>rename(e.target.value)}/></label></div>
    <p>{n(target.remaining)} {target.unit} restantes a {n(fact.rate)} {target.unit}/dia com uma frente equivalente. Confira a composição da equipe e as condições do terreno antes de adotar esse ritmo.</p>
    {fact.unitCost>0&&<label className="vc-opt"><input type="checkbox" disabled={busy} checked={cost} onChange={e=>usePrice(e.target.checked)}/>Simular também o custo de {exactMoney(fact.unitCost)}/{fact.unit}. Despesas incompletas ou adiantadas podem distorcer o valor.</label>}
    <button className="btn primary" disabled={busy||!(label??name).trim()} onClick={save}>Criar cenário com este ritmo <ArrowRight size={16}/></button>
    {(cost||label!==null)&&<button className="vc-link" onClick={reset} disabled={busy}>Cancelar edição</button>}</>}
    </>}
  </div>;
}
