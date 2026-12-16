import React,{useState} from 'react';
import {ArrowUp,ArrowDown} from 'lucide-react';
import {areaCount} from './areaSchema.js';
import {moveArea} from './areaPlan.js';
import './orderButtons.css';

export default function OrderButtons({data,area,onSave,disabled=false}){
  const [pending,setPending]=useState(false),[error,fail]=useState('');
  const [expanded,show]=useState(false);
  const count=areaCount(data);
  if(!area||count<2)return null;
  const change=async position=>{
    if(disabled||pending||position===area.position)return;
    fail('');setPending(true);
    try{
      await onSave(moveArea(data,area.id,position),'Sequência de execução · '+area.code+' · '+area.name+' · posição '+position);
    }catch(err){fail(err.message);}
    finally{setPending(false);}
  };
  return <span className="area-sequence" role="group" aria-label={'Ordem de execução de '+area.name}>
    <button type="button" aria-label={'Subir '+area.name} title="Antecipar na sequência" disabled={disabled||pending||area.position===1} onClick={()=>change(area.position-1)}><ArrowUp size={15}/></button>
    <span className="seq-position" title="Escolher posição">
      <b>{area.position}º</b>
      <select aria-label={'Posição de '+area.name} value={area.position} onPointerDown={()=>show(true)} onFocus={()=>show(true)} onBlur={()=>show(false)} disabled={disabled||pending} onChange={e=>change(Number(e.target.value))}>
        {!expanded&&count>50?<option value={area.position}>{area.position}º</option>:Array.from({length:count},(_,i)=><option key={i} value={i+1}>{i+1}º</option>)}
      </select>
    </span>
    <button type="button" aria-label={'Descer '+area.name} title="Adiar na sequência" disabled={disabled||pending||area.position===count} onClick={()=>change(area.position+1)}><ArrowDown size={15}/></button>
    {error&&<small role="alert">{error}</small>}
  </span>;
}
