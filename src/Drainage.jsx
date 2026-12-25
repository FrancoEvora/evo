import {FlowDetails} from './FlowDetails.jsx';
import React,{useState,useMemo} from 'react';
import {X,ScanLine,Search,Droplets,LocateFixed,ChevronRight} from 'lucide-react';
import {drainLabels,pipeGuideId,drainName,drainTitle,drainSize,drainFacts,drainSearch,drainNumber,isPipe} from './drainage.js';
import './drainage.css';
import {DrainCoordinates} from './DrainCoordinates.jsx';
import {drainPoints} from './drainPoints.js';
import {DrainExport} from './DrainExport.jsx';
import {ManilhaLine,ManilhaEditor} from './Manilhas.jsx';
import {recordManilha} from './manilhas.js';

const tones={CP:'#a64b0e',PV:'#00516d',TUBO:'#0068ab',GRELHA:'#087650',BOLSAO:'#5f4999',RAMAL:'#5c8393'};
const stroke=r=>tones[r.d.kind];
const path=r=>'M'+r.points.map(p=>p.join(',')).join('L');
function Marker({record:r,scale,chosen}){
 const [x,y]=r.points[0],k=r.d.kind,small=k==='GRELHA',sz=small?(chosen||scale>2.3?6:3.5):6;
 return <g transform={'translate('+x+' '+y+') scale('+1/scale+')'} data-cad={r.index} className="dn-symbol">
   <circle r={chosen?12:small?sz+1:8} fill={chosen?'#fae327':'#fff'} opacity={small&&!chosen ? .85 : 1}/>
   {k==='PV'?<circle r={sz} fill={stroke(r)}/>:<rect x={-sz} y={-sz} width={sz*2} height={sz*2} rx={1.4} fill={stroke(r)}/>}
   {small?<path d={'M0,'+(-sz)+' V'+sz} stroke="#fff" strokeWidth={1.5}/>:<circle r={2} fill="#fff"/>}
   <title>{drainName(k)} · {drainTitle(r.d)}</title>
 </g>;
}
export function DrainLayer({records,zoom,viewport,pan,scale,current,highlight}){
 const labels=drainLabels(records,viewport,pan,zoom,current,highlight);
 return <g className="dn-lines">
   {records.map(r=>isPipe(r.d)&&<path key={r.key} data-cad={r.index} d={path(r)} vectorEffect="non-scaling-stroke" fill="none" stroke={stroke(r)} opacity={highlight&&highlight!==r.d.kind?0.32:1} strokeLinejoin="round" strokeWidth={r.d.kind==='TUBO'?2.8:1.2}/>)}
   {current&&isPipe(current.d)&&<path d={path(current)} data-cad={current.index} vectorEffect="non-scaling-stroke" fill="none" stroke="#de5913" strokeWidth="5"/>}
   {records.map(r=>!isPipe(r.d)&&(!highlight||r.d.kind===highlight||r===current)&&<Marker key={r.key} record={r} scale={scale} chosen={current===r}/>)}
   {labels.map(({x,y,dx,dy,text,width,r})=><g key={r.key} data-cad={r.index} transform={'translate('+x+' '+y+') scale('+1/scale+') translate('+dx+' '+dy+')'}>
    <rect x={-width/2} y={-9} width={width} height={18} rx={4} fill={current===r?'#fff6c2':'#fff'} stroke={stroke(r)} strokeWidth={.8}/>
    <text textAnchor="middle" fill={stroke(r)} fontSize={11} fontWeight={750} y={3.8}>{text}</text>
   </g>)}
 </g>;
}
const legend=[['CP','Caixa'],['PV','PV'],['TUBO','Manilha'],['GRELHA','Boca de lobo']];
export function DrainLegend({highlight,mark}){
 return <div className="dn-legend" aria-label="Destacar na planta">
  {legend.map(([key,label])=><button key={key} type="button" title={'Destacar '+drainName(key).toLowerCase()} aria-pressed={key===highlight} onClick={()=>mark(highlight===key?'':key)}><i/>{label}</button>)}
 </div>;
}
const details=d=>isPipe(d)?[drainSize(d),[d.from,d.to].filter(Boolean).join(' → '),Number.isFinite(d.lengthMeters)?drainNumber(d.lengthMeters)+' m':''].filter(Boolean).join(' · '):drainName(d.kind);
function Summary({r,choose,data}){
 const d=r.d;
 return <button className="dn-result" type="button" onClick={()=>choose(r)}>
   <span className={'dn-key dn-'+d.kind} style={{background:stroke(r)}}/>
   <span><b>{d.label||drainName(d.kind)+' · '+r.entry.item.source.objectId}</b>
    <small>{details(d)}{d.localLabel?' · Código local':d.review?' · Conferir':''}</small>
    <ManilhaLine line={recordManilha(r,data)}/></span><ChevronRight size={15}/>
 </button>;
}
export function DrainIndex({data,records,choose,close,onSave}){
 const [query,setQuery]=useState(''),[filter,setFilter]=useState(''),[size,more]=useState(30);
 const matches=useMemo(()=>drainSearch(records,query,filter),[records,query,filter]);
 const exportPoints=useMemo(()=>matches.flatMap(r=>drainPoints(data,r)),[matches,data]);
 const diameters=[...new Set(records.map(r=>r.d.diameterMm).filter(d=>d>0))].sort((a,b)=>a-b);
 return <aside className="dn-card dn-index" aria-label="Índice da drenagem">
  <div className="dn-header"><strong><Droplets size={17}/>Drenagem</strong><button type="button" aria-label="Fechar busca" onClick={close}><X size={18}/></button></div>
  <div className="dn-inputs"><label><Search size={16}/><input type="search" placeholder="BL-001, CP1, PV2, C1.1 ou Ø600" aria-label="Buscar na drenagem" value={query} onChange={e=>{setQuery(e.target.value);more(30);}}/></label>
   <select aria-label="Tipo ou diâmetro" value={filter} onChange={e=>{setFilter(e.target.value);more(30);}}>
    <option value="">Todos os elementos</option>
    {['CP','PV','TUBO','GRELHA','RAMAL','BOLSAO'].map(k=>{
      const n=records.filter(r=>r.d.kind===k).length;
      return n?<option key={k} value={k}>{drainName(k)} ({n})</option>:null;
    })}
    {diameters.map(v=><option key={v} value={v}>Ø {v} mm</option>)}
   </select>
   <small>{matches.length} {matches.length===1?'resultado':'resultados'} · Toque para localizar</small></div>
  <div className="dn-results" key={filter+'|'+query}>
    {matches.some(r=>r.d.kind==='TUBO')&&<ManilhaEditor {...{data,onSave}} sizes={diameters}/>}
    {matches.slice(0,size).map(r=><Summary key={r.key} r={r} choose={choose} data={data}/>)}
    {size<matches.length&&<button className="dn-more" type="button" onClick={()=>more(n=>n+30)}>Mostrar mais</button>}
  </div>
  {exportPoints.length>0&&<div className="dp-batch"><DrainExport points={exportPoints} projectName={data.name}/></div>}
 </aside>;
}
export function DrainCard({info,record:r,choose,close,points,point,selectPoint,field,projectName,data,onSave}){
 const d=r.d,pipe=isPipe(d);
 const line=recordManilha(r,data);
 const sizes=[...new Set(r.links.filter(link=>link.d.kind==='TUBO'&&link.d.diameterMm).map(link=>link.d.diameterMm))].sort((a,b)=>a-b);
 const outlets=r.links.filter(link=>link.d.kind==='RAMAL'&&link.d.fromObjectId===r.entry.item.source.objectId);
 const destinations=outlets.flatMap(link=>link.links.filter(node=>node!==r));
 return <aside className="dn-card dn-info" aria-label="Dados da drenagem">
  <div className="dn-header"><strong><span className={'dn-key dn-'+d.kind} style={{background:stroke(r)}}/><span>
   {drainName(d.kind)} {d.label||''}{d.diameterMm>0?' · Ø '+d.diameterMm+' mm':''}
   <ManilhaLine line={line}/>
  </span></strong><button type="button" aria-label="Fechar dados da drenagem" onClick={close}><X size={18}/></button></div>
  <div className="dn-scroll">
   {d.kind==='TUBO'&&d.pairId&&!d.conflict&&points.length===2&&r.points.length===2&&field?.onVisionPipe&&
    <button type="button" className="dn-locate" onClick={()=>field.onVisionPipe(r.file,pipeGuideId(r))}><ScanLine size={16}/>Ver ligação na câmera</button>}
   <FlowDetails info={info} saveFlow={field?.saveFlow}/>
   <DrainCoordinates {...{points,point,field,projectName}} select={selectPoint}/>
   <button type="button" className="dp-jump" onClick={e=>{e.currentTarget.closest('.dn-scroll').scrollTop=0;}}>↑ Coordenadas</button>
   <dl>
    {sizes.length>0&&<div><dt>Manilhas</dt><dd>{sizes.map(n=>'Ø '+n).join(' / ')} mm</dd></div>}
    {outlets.map(link=><div key={link.key}><dt>Ligação</dt><dd>{[link.d.to,link.d.lastDevice!==link.d.to&&link.d.lastDevice].filter(Boolean).join(' → ')}</dd></div>)}
    {drainFacts(d).filter(([key])=>!info||key!=='Declividade'&&
      (key!=='Ligação'||info.first==='A'||info.conflict)).map(([key,value])=>
        <div key={key}><dt>{key}</dt><dd>{key==='Ligação'?value.replace(' → ',' — '):value}</dd></div>)}</dl>
   {destinations.map(dest=><button key={dest.key} className="dn-locate" type="button" onClick={()=>choose(dest)}><ChevronRight size={16}/>Ver {dest.d.label} e suas ligações</button>)}
   {d.typical&&<p className="dn-typical"><b>Detalhe típico de BLD</b> · Ø {d.typical.diameterMm} mm · {drainNumber(d.typical.slope*100,0)}%<br/>Sem confirmação individual para este ramal.</p>}
   {d.review&&<p className="dn-warn">{d.review}</p>}
   {line?.count&&<>
    <p>{line.basis} · {drainNumber(line.lengthMeters,3)} m ÷ {drainNumber(line.usefulMeters,3)} m úteis = <b>{line.count} un.</b> após arredondar para cima. Sem perdas adicionais.</p>
    <ManilhaEditor {...{data,onSave}} sizes={[line.diameterMm]}/>
   </>}
   {d.kind==='CP'&&d.size?.length===2&&<p>Medidas do contorno desenhado. Confira as dimensões internas no detalhe construtivo.</p>}
   <button type="button" className="dn-locate" onClick={()=>choose(r)}><LocateFixed size={16}/>Centralizar na planta</button>
   {r.links.length>0&&<><h4>{pipe?'Extremidades':'Ligações'}</h4>
     {r.links.map(link=><Summary key={link.key} r={link} choose={choose} data={data}/>)}</>}
   <details><summary>Fonte e referências</summary>
    <p>{r.entry.item.source.name}</p>
    <p>{d.source} · ID {(d.objectIds||[r.entry.item.source.objectId]).join(' / ')}</p>
   {d.typical&&<p>{d.typical.source}</p>}
    {d.labelHandles?.length>0&&<p>Chamada {d.labelHandles.join(' / ')}</p>}
    {d.profileTitle&&<p>{d.profileTitle}</p>}
    {d.profileCode&&d.profileCode!==d.label&&<p>Código no perfil {d.profileCode}</p>}
    {d.calls?.map((c,i)=><p key={i}>Chamada {c.labelId} · CT {drainNumber(c.ct)} m · GI {c.gis.map(n=>drainNumber(n)).join(' / ')} m · Prof. {drainNumber(c.depth)} m</p>)}
   </details>
  </div>
 </aside>;
}
