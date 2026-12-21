import React,{useState} from 'react';
import {Copy,MapPinned,Navigation,ScanLine,Square} from 'lucide-react';
import {drainNumber} from './drainage.js';
import {DrainExport} from './DrainExport.jsx';
import './drainCoordinates.css';

function CopyPoint({value,label}){
 const [state,setState]=useState('');
 async function copy(){
   try{await navigator.clipboard.writeText(value);setState('copied');}
   catch{setState('select');}
 }
 return <>
  <button type="button" className="dp-copy" onClick={copy} aria-label={'Copiar '+label} title={'Copiar '+label}>
    <Copy size={14}/>{state==='copied'?'Copiado':label}
  </button>
  {state==='select'&&<label className="dp-manual">Selecione e copie
   <input autoFocus readOnly value={value} onFocus={e=>e.target.select()} onClick={e=>e.target.select()}/></label>}
 </>;
}

export function DrainCoordinates({points,point,select,field,projectName}){
 if(!point)return <p className="dn-warn">Sem coordenadas métricas confiáveis. Confira a origem, a escala e a revisão do desenho.</p>;
 const active=field?.pointTarget?.key===point.key,guide=active?field.pointGuide:null;
 const hasGPS=Number.isFinite(point.latitude)&&Number.isFinite(point.longitude);
 const coords=hasGPS?point.latitude.toFixed(7)+', '+point.longitude.toFixed(7):null;
 const sep=points.length===2&&points[1].slot==='center'?Math.hypot(points[1].xy[0]-points[0].xy[0],points[1].xy[1]-points[0].xy[1]):0;
 const short=p=>p.slot==='insert'?'Inserção':p.title;
 return <section aria-label="Coordenadas do projeto" className="dp-box">
   <div className="dp-top"><small>{point.crs||'Plano local'} · m</small>
    <button type="button" onClick={e=>{
     const box=e.currentTarget.closest('.dp-box');
     box.parentElement.scrollTop=box.offsetHeight;
    }}>Dados e ligações ↓</button>
   </div>
   {points.length>1?<div className="dp-options">{points.map(p=>
    <button type="button" key={p.key} aria-pressed={p.key===point.key} onClick={()=>select(p)}>{short(p)}</button>)}</div>:<small>{point.title}</small>}
   <div className="dp-values">
    <div><small>{point.crs?'Este (E)':'X'}</small><strong>{drainNumber(point.xy[0],3)}</strong></div>
    <div><small>{point.crs?'Norte (N)':'Y'}</small><strong>{drainNumber(point.xy[1],3)}</strong></div>
   </div>
   {hasGPS&&<small className="dp-coords">Lat. / long. ≈ {coords}</small>}
   {sep>0&&<small className="dp-note">{drainNumber(sep)} m entre a inserção e o centro da grelha.</small>}
   {['start','end'].includes(point.slot)&&<small className="dp-note">Extremidade do traçado. Toque em uma estrutura para consultar seu próprio ponto.</small>}
   {field?.onVisionPoint&&<div className="dp-buttons dp-guide">
    {hasGPS&&field.onNavigatePoint&&<button type="button" className="dp-nav" onClick={()=>active&&field.pointRunning?field.onStopPoint():field.onNavigatePoint(point)}>
     {active&&field.pointRunning?<><Square size={13}/>Encerrar guia</>:<><Navigation size={15}/>{active?'Tentar GPS':'Navegar até aqui'}</>}
    </button>}
    {field.onVisionPoint&&<button type="button" onClick={()=>field.onVisionPoint(point)} aria-label="Abrir no Manny Vision"><ScanLine size={16}/>Ver na câmera</button>}
   </div>}
   {active&&<div className="dp-progress" role="status">
    {guide?<><b>{drainNumber(guide.distance,1)} m</b> · GPS ±{Math.ceil(guide.accuracy)} m<br/>
     {guide.imprecise?'Sinal impreciso. Aguarde.':guide.uncertain?'Dentro da margem do GPS.':guide.bearing!=null?guide.direction+' · '+Math.round(guide.bearing)%360+'° de quadrícula':''}</>:
      field.pointError||'Aguardando uma posição recente…'}
   </div>}
   {!hasGPS&&<small className="dp-note">GPS indisponível. Verifique a referência e as coordenadas da planta.</small>}
   <div className="dp-buttons" key={point.key}>
    <CopyPoint label={point.crs?'E e N':'X e Y'} value={point.xy.map(v=>v.toFixed(3)).join('\t')}/>
    {hasGPS&&<CopyPoint label="Lat. e long." value={coords}/>}
   </div>
   <div className="dp-buttons dp-files">
    <DrainExport points={[point]} projectName={projectName}/>
    {hasGPS&&<a target={window.MannyAndroid?'_self':'_blank'} rel="noopener noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+point.latitude.toFixed(7)+'%2C'+point.longitude.toFixed(7)} aria-label="Abrir no Google Maps"><MapPinned size={15}/>Maps</a>}
   </div>
   <small className="dp-note">Referência da planta. Para locação, valide o ponto com a topografia.</small>
 </section>;
}
