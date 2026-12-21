import React,{useMemo,useState} from 'react';
import {manilhaSettings,manilhaTotals,simulatedMeters} from './manilhas.js';
import {areaManilhas} from './manilhaArea.js';
import './manilhas.css';

const meters=n=>n.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:3,useGrouping:false});
const dn=mm=>mm?'DN '+mm:'DN a confirmar';
const pieces=n=>n.toLocaleString('pt-BR')+(n===1?' manilha':' manilhas');
export function ManilhaLine({line,full=false}){
 if(!line)return null;
 if(line.warning)return <small className="mh-warn">{line.warning}</small>;
 return <small className="mh-line">
  <b>{pieces(line.count)}</b> · {line.simulated?'simulação':'estimativa'} · {meters(line.usefulMeters)} m úteis/peça
  {full?' · '+meters(line.lengthMeters)+' m ('+line.basis+')':line.basis==='Planta (XY)'?' · pela planta':''}
 </small>;
}

export function ManilhaSummary({lines,detail=false}){
 const {count,groups,pending,plan}=manilhaTotals(lines);
 if(!count&&!pending)return null;
 return <div className="mh-summary">
  <strong>{count?pieces(count):'Manilhas a conferir'}{count>0&&' · '+(lines.some(l=>l.simulated)?'simulação':'estimativa')}{!!(pending&&count)&&' parcial'}</strong>
  {groups.map(g=><div className="mh-group" key={g.diameterMm||'unknown'}>
    <span>{dn(g.diameterMm)} · {meters(g.usefulMeters)} m úteis/peça</span><b>{g.count} un.</b>
  </div>)}
  {count>0&&<small>Arredondamento para cima por ligação, sem perdas adicionais.</small>}
  {plan>0&&<small>{plan===1?'1 ligação medida':plan+' ligações medidas'} pela planta (XY).</small>}
  {pending>0&&<small className="mh-warn">{pending===1?'1 ligação sem cálculo.':pending+' ligações sem cálculo.'} Confira o projeto.</small>}
  {detail&&<details>
   <summary>Ver por ligação</summary>
   {lines.map(line=><div key={line.id}><b>{line.name}</b> · {dn(line.diameterMm)}<ManilhaLine line={line} full/></div>)}
  </details>}
 </div>;
}

export function SavedManilhas({data,area,inventory}){
 const lines=useMemo(()=>areaManilhas(data,area,inventory),[data,area,inventory]);
 return <ManilhaSummary lines={lines} detail/>;
}

function LengthInputs({settings,sizes,busy,save,close}){
 const [base,setBase]=useState(meters(settings?.usefulMeters??simulatedMeters));
 const [overrides,edit]=useState(()=>Object.fromEntries(Object.entries(settings?.byDiameter||{}).map(([key,v])=>[key,meters(v)])));
 const [error,fail]=useState('');
 const diameters=[...new Set([...Object.keys(overrides),...sizes.filter(mm=>mm>0).map(String)])].sort((a,b)=>a-b);
 const submit=async e=>{
  e.preventDefault();fail('');
  try{
   const next=manilhaSettings(base,overrides);
   await save(next);close();
  }catch(err){fail(err.message);}
 };
 return <form className="mh-inputs" onSubmit={submit}>
  <small>Confirme a medida útil da peça após o encaixe. O ajuste vale para toda a obra e preserva as metas de execução.</small>
  <label>Padrão da obra (m)<input inputMode="decimal" disabled={busy} value={base} onChange={e=>setBase(e.target.value)}/></label>
  {diameters.length>0&&<>
   <small>Por diâmetro (opcional). Deixe em branco para usar o padrão.</small>
   {diameters.map(k=><label key={k}>{dn(k)} (m)<input inputMode="decimal" disabled={busy} value={overrides[k]||''} placeholder={base} onChange={e=>edit({...overrides,[k]:e.target.value})}/></label>)}
  </>}
  {error&&<small className="mh-warn" role="alert">{error}</small>}
  <div><button type="button" disabled={busy} onClick={close}>Cancelar</button>
   <button type="submit" disabled={busy}>{busy?'Salvando…':'Salvar na obra'}</button></div>
 </form>;
}

export function ManilhaEditor({data,onSave,sizes,busy=false,setBusy}){
 const [open,show]=useState(false),[saving,wait]=useState(false);
 if(!onSave)return null;
 const save=async manilhas=>{
  wait(true);setBusy?.(true);
  try{await onSave({...data,manilhas},'Comprimento útil das manilhas · padrão de '+meters(manilhas.usefulMeters)+' m');}
  finally{wait(false);setBusy?.(false);}
 };
 return <div className="mh-editor">
  <button type="button" disabled={busy||saving} aria-expanded={open} onClick={()=>show(!open)}>Ajustar comprimento útil</button>
  {open&&<LengthInputs settings={data.manilhas} sizes={sizes} busy={busy||saving} save={save} close={()=>show(false)}/>}
 </div>;
}
