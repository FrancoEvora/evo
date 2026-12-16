import React,{useMemo,useState} from 'react';
import {canLocateSection,infrastructure,nearbyInfrastructure} from './cadLinks.js';
import {num} from './model.js';

function Candidate({link}) {
  const {detail,kind,distanceMeters,sharedWith} = link;
  const {diameterMeters,material,network,block} = detail.properties || {};
  const info = [network,block,material].filter(v=>typeof v==='string' && v);
  if (diameterMeters>0 && Number.isFinite(diameterMeters)) info.push('Ø '+num(diameterMeters*1000)+' mm');
  const origin = [detail.source?.name,detail.layer,detail.source?.objectId]
    .filter(v=>typeof v==='string' || typeof v==='number').join(' · ');
  return <li style={{padding:'10px 0',borderTop:'1px solid var(--border)'}}>
    <b>{infrastructure[detail.semantic]} · {kind}</b>
    <div>{detail.name || detail.layer} · {distanceMeters>0 && distanceMeters<.01?'< 0,01':num(distanceMeters)} m</div>
    {info.length>0 && <div>{info.join(' · ')}</div>}
    {origin && <small className="muted">{origin}</small>}
    {sharedWith && <div style={{color:'#825a14'}}>Conferir vínculo. Também próximo de {sharedWith}.</div>}
  </li>;
}

export function CadLinks({data,section}) {
  const [open,setOpen] = useState(false);
  const [radius,setRadius] = useState(5);
  const [count,setCount] = useState(8);
  const links = useMemo(()=>open ? nearbyInfrastructure(data,section,radius) : [],[open,data,section,radius]);
  if (!data.cadDetails?.length || !canLocateSection(data,section)) return null;
  return <details onToggle={e=>setOpen(e.currentTarget.open)}
    style={{margin:'15px 0',fontSize:13,lineHeight:1.55,overflowWrap:'anywhere'}}>
    <summary style={{cursor:'pointer',fontWeight:650,padding:'10px 0'}}>Infraestrutura próxima</summary>
    <label className="field">Distância máxima ao trecho
      <select value={radius} onChange={e=>{setRadius(Number(e.target.value));setCount(8);}}>
        {[1,2,5,10,20,50].map(m=><option key={m} value={m}>{m} m</option>)}
      </select>
    </label>
    <p style={{margin:'10px 0'}}>A distância em planta considera a parte mais próxima do trecho. Objetos dentro dos polígonos selecionados ficam a 0 m. A consulta não considera desníveis nem altera medições.</p>
    {open && (!links.length ? <p role="status">Nenhuma referência de infraestrutura nesse raio.</p> :
      <><ul style={{listStyle:'none',padding:0,maxHeight:305,overflowY:'auto'}}>
        {links.slice(0,count).map(link=><Candidate key={link.detail.id} link={link}/>)}
      </ul>
      {links.length>count && <button type="button" className="text-button" onClick={()=>setCount(n=>n+16)}>Mostrar mais referências</button>}</>)}
  </details>;
}
export default CadLinks;
