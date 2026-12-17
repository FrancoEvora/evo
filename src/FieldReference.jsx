import React,{useState} from 'react';
import {resolveCRS,unprojectGPS} from './geoReference.js';
import {confirmFieldCRS} from './geoRecords.js';
import {num} from './model.js';

// Only the user can supply a missing projection. A matching UTM coordinate
// range is necessary, but it cannot establish the datum or the zone.
export default function FieldReference({data,onSave}){
  const ref=data.mapReference;
  const [value,setCode]=useState(ref.fieldCrs||''),[confirmed,setConfirmed]=useState(false);
  const [error,warn]=useState(''),[busy,setBusy]=useState(false),[open,toggle]=useState(false);
  const crs=resolveCRS(value);
  let corner;
  if(crs){
    try{corner=unprojectGPS(crs.code,[ref.minX,ref.minY]);}catch{/* Show the coordinate check below. */}
  }
  async function submit(clear){
    setBusy(true);warn('');
    try{
      const next=confirmFieldCRS(data,clear?null:value,confirmed);
      await onSave(next,clear?'Projeção de campo removida':'Projeção de campo confirmada · '+crs.code);
      toggle(false);setConfirmed(false);setCode(next.mapReference.fieldCrs||'');
    }catch(e){warn(e.message);}
    finally{setBusy(false);}
  }
  return <div className="field-reference">
    <button type="button" className="text-button" aria-expanded={open} onClick={()=>{setConfirmed(false);toggle(!open);}}>
      {ref.fieldCrs?'Projeção informada · '+ref.fieldCrs:'Informar projeção'}
    </button>
    {open&&<form onSubmit={e=>{e.preventDefault();submit(false);}}>
      <p>O desenho está em metros. Use o código do levantamento somente se as coordenadas já estiverem em UTM. A planta continuará na mesma posição.</p>
      <label>Código do sistema de coordenadas
        <input value={value} placeholder="Código EPSG ou Civil 3D" maxLength={55} required
          onChange={e=>{setCode(e.target.value);setConfirmed(false);warn('');}}/>
      </label>
      {value&&(corner?<p><b>{crs.label}</b> · E {num(ref.minX)} m · N {num(ref.minY)} m<br/>
        Latitude {corner.latitude.toFixed(6)}° · Longitude {corner.longitude.toFixed(6)}° no canto de origem.
        {crs.epochUnknown?' A época do SIRGAS precisa de conferência.':''}</p>:
          <p role="alert">Código incompatível com a origem. Confira o datum, o fuso e a unidade.</p>)}
      <label className="field-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
        Conferi o datum, o fuso, o hemisfério e a origem com o levantamento.</label>
      {ref.fieldCrs&&<p>Mudar a projeção pode ocultar registros do sistema anterior. O histórico mantém as coordenadas originais.</p>}
      {error&&<span role="alert">{error}</span>}
      <div className="field-buttons">
        <button type="submit" disabled={busy||!confirmed||!corner} className="btn primary">Salvar projeção</button>
        {ref.fieldCrs&&<button type="button" className="btn secondary" disabled={busy} onClick={()=>{
          if(window.confirm('Remover a referência de campo e desativar o GPS desta planta?'))submit(true);
        }}>Remover projeção</button>}
      </div>
    </form>}
  </div>;
}
