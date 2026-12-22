import React from 'react';
import {Camera,Map as MapIcon,ScanLine} from 'lucide-react';
import './streetTrial.css';

function TrialPreview({data}){
  const {roadId,width,startLabel,endLabel}=data.visionTrial;
  const points=data.roads?.find(r=>r.id===roadId)?.points;
  if(!points?.length||!data.mapReference?.scale)return null;
  const items=(data.cadDetails||[]).filter(p=>p.drainage&&p.source?.fileId==='trial-drainage');
  const pits=items.filter(p=>p.drainage.kind==='PV');
  const inlets=items.filter(p=>p.drainage.kind==='GRELHA');
  const length=points.slice(1).reduce((m,[x,y],i)=>m+Math.hypot(x-points[i][0],y-points[i][1]),0);
  const vertices=points.map(p=>p.join(',')).join(' ');
  const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);
  const left=Math.min(...xs),top=Math.min(...ys);
  const box=[left-48,top-48,Math.max(...xs)-left+96,Math.max(...ys)-top+96];
  return <div className="street-preview">
    <div className="street-sketch">
      <svg viewBox={box.join(' ')} aria-label="Traçado da rede fictícia em planta" role="img">
        <polyline points={vertices} stroke="#30525f" strokeWidth={width*data.mapReference.scale}
          strokeLinejoin="round" strokeLinecap="round" fill="none"/>
        <polyline points={vertices} stroke="#48baff" strokeWidth="6" fill="none"/>
        {items.filter(p=>p.drainage.kind==='RAMAL').map(p=>
          <polyline key={p.id} points={p.points.map(p=>p.join(',')).join(' ')} fill="none" stroke="#48baff" strokeWidth="4"/>)}
        {[...pits,...inlets].map(({id,drainage,points:[[x,y]]})=>
          <circle key={id} cx={x} cy={y} r="7" stroke="#0a2532" strokeWidth="2" fill={drainage.kind==='PV'?'#ffac4a':'#ffea59'}/>)}
      </svg>
    </div>
    <div className="street-about">
      <h3>{Math.round(length/data.mapReference.scale)} m de rede fictícia</h3>
      {startLabel&&endLabel&&<p>Da {startLabel} até a {endLabel}.</p>}
      <div className="street-key"><span>Tubos</span><span>{pits.length} poços</span><span>{inlets.length} bocas de lobo</span></div>
      <p>Toque na linha azul na câmera para consultar a estimativa de manilhas. Se a projeção ficar deslocada, toque em <b>Ajustar à rua</b>.</p>
    </div>
  </div>;
}

export default function StreetTrialCard({data,onAction,compact,preview}){
  return <section className={compact?"street-card street-compact":"street-card"} aria-label="Teste externo do Manny Vision">
    <div className="street-symbol"><ScanLine size={24}/></div>
    <div className="street-copy">
      <span>Teste AR · Rede fictícia</span>
      <h2>{data.visionTrial.street}</h2>
      {!compact&&<p>Na calçada, pare e aponte a câmera ao longo da rua. Autorize a câmera traseira e a localização precisa.</p>}
      <small>Traçado de referência © OpenStreetMap contributors · ODbL 1.0 · openstreetmap.org/copyright</small>
    </div>
    <div className="street-actions">
      <button className="btn primary" onClick={()=>onAction({type:'vision',resetField:true})}><Camera size={18}/>Testar na rua</button>
      {!compact&&<button className="btn secondary" onClick={()=>onAction({type:'map',resetField:true})}><MapIcon size={17}/>Ver planta</button>}
    </div>
    {preview&&<TrialPreview data={data}/>}
  </section>;
}
