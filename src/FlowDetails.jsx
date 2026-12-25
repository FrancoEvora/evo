import React,{useState} from 'react';
import {gradeText} from './hydraulics.js';
import './flowDetails.css';

const direction=(first,last,value)=>value===1?first+' → '+last:value===-1?last+' → '+first:'';
const percent=grade=>Number.isFinite(grade)?
  (grade*100).toLocaleString('pt-BR',{useGrouping:false,maximumSignificantDigits:15}):'';

function parseGrade(text){
  const raw=text.trim();
  if(!raw)return null;
  const value=Number(raw.replace(',','.'))/100;
  if(!/^(?:\d+(?:[,.]\d+)?|[,.]\d+)$/.test(raw)||!Number.isFinite(value)||(value===0&&/[1-9]/.test(raw)))
    throw Error('Use um percentual igual ou maior que zero, como 0,72.');
  return value;
}

function DirectionInput({label,first,last,value,setValue}){
  return <label>{label}
    <select aria-label={label} value={value} onChange={e=>setValue(Number(e.target.value))}>
      <option value="0">Desconhecido</option>
      <option value="1">{direction(first,last,1)}</option>
      <option value="-1">{direction(first,last,-1)}</option>
    </select>
  </label>;
}

function FlowEditor({info,saveFlow,first,last}){
  const [open,show]=useState(false);
  const [flow,setFlow]=useState(info.flow||0),[fall,setFall]=useState(info.fall||0);
  const [grade,setGrade]=useState(()=>percent(info.grade));
  const [saving,wait]=useState(false),[error,fail]=useState('');
  function start(){
    setFlow(info.flow||0);setFall(info.fall||0);setGrade(percent(info.grade));fail('');show(true);
  }
  async function save(clear){
    if(saving)return;
    fail('');
    try{
      let next=null;
      if(!clear){
        const slope=parseGrade(grade);
        if(slope===0&&fall)throw Error('Com declividade zero, deixe o sentido da queda como desconhecido.');
        if(!flow&&!fall&&slope===null)throw Error('Informe ao menos um sentido ou a declividade.');
        next={flow,fall,grade:slope};
      }
      wait(true);
      if(await saveFlow(info.editKey,next)===false)throw Error('O ajuste não foi salvo. Tente novamente.');
      show(false);
    }catch(e){fail(e?.message||'Não foi possível salvar o ajuste. Tente novamente.');}
    finally{wait(false);}
  }
  if(!open)return <button type="button" className="flow-open" onClick={start}>
    {info.manual?'Editar sentidos':'Informar sentidos'}
  </button>;
  return <form onSubmit={e=>{e.preventDefault();e.stopPropagation();save(false);}}>
    <fieldset disabled={saving}>
      <DirectionInput label="Sentido do fluxo" {...{first,last}} value={flow} setValue={setFlow}/>
      <DirectionInput label="Sentido da queda" {...{first,last}} value={fall} setValue={setFall}/>
      <label>Declividade (%)
        <input inputMode="decimal" value={grade} placeholder="Opcional" onChange={e=>setGrade(e.target.value)}/>
      </label>
      <small>Deixe em branco se a declividade for desconhecida. Use 0 para indicar trecho plano.</small>
      {error&&<div className="flow-alert" role="alert">{error}</div>}
      <div className="flow-actions">
        <button type="button" onClick={()=>show(false)}>Cancelar</button>
        <button type="submit">{saving?'Salvando…':'Salvar'}</button>
      </div>
      {info.manual&&<button type="button" className="flow-clear" onClick={()=>save(true)}>Remover ajuste</button>}
    </fieldset>
  </form>;
}

export function FlowDetails({info,saveFlow}){
  if(!info)return null;
  const first=info.first||'A',last=info.last||'B';
  const flow=info.bidirectional?'Bidirecional · '+first+' ↔ '+last:
    direction(first,last,info.flow)||'Não informado';
  const fall=direction(first,last,info.fall);
  const slope=Number.isFinite(info.grade)?gradeText(info.grade):'';
  const drop=info.grade===0?'Plano · '+slope:fall?[fall,slope].filter(Boolean).join(' · '):
    slope?slope+' · sentido desconhecido':'Não informada';
  return <section className="flow-details" aria-label="Fluxo e declividade">
    <div className="flow-fact"><span>Fluxo</span><b>{flow}</b></div>
    <div className="flow-fact"><span>Declividade</span><b>{drop}</b></div>
    {info.source&&<small>Fonte · {info.source}</small>}
    {info.conflict&&<div className="flow-alert" role="alert">Dados divergentes. Confira os sentidos no projeto.</div>}
    {!!info.editKey&&saveFlow&&<FlowEditor key={info.editKey} {...{info,saveFlow,first,last}}/>}
  </section>;
}
