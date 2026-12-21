import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowUp,ArrowLeftRight} from 'lucide-react';
import {pointHUD} from './visionPoint.js';
import {headingOf} from './visionPose.js';
import {locateRoute,routeTurn,navigationQuality} from './visionNavigation.js';

export const meters=d=>d>0&&d<1?'< 1 m':Math.round(d).toLocaleString('pt-BR')+' m';

export function RouteSelect({items,route,flip,onChange}){
  const [search,find]=useState('');
  const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f -]/g,'').toLowerCase();
  const term=normalize(search.trim());
  const matches=items.filter(g=>!term||normalize(g.kindLabel+' '+g.label).includes(term));
  const shown=matches.slice(0,150);
  if(route&&!shown.some(g=>g.id===route.item.id))shown.unshift(route.item);
  return <div className="mv-route">
    {items.length>15&&<input type="search" value={search} onChange={e=>find(e.target.value)}
      placeholder="Buscar via, trecho, BL ou caixa" aria-label="Buscar no guia"/>}
    <label>Traçado<select aria-label="Traçado do guia" value={route?.item.id||''} onChange={e=>{onChange(e.target.value);find('');}}>
      {!route&&<option disabled value="">Escolha um traçado</option>}
      {shown.map(g=><option key={g.id} value={g.id}>{g.areaId||g.pointTarget?'':g.kindLabel+' · '}{g.label}{g.closed?' · Contorno':''}{g.pipe?' · Eixo estimado':g.dash&&!g.areaId?' · A conferir':''}</option>)}
    </select></label>
    {!matches.length&&<small>Nenhum resultado. O destino atual foi mantido.</small>}
    {matches.length>150&&<small>Mostrando 150 de {matches.length}. Refine a busca.</small>}
    {!!route?.length&&<button type="button" aria-label="Inverter sentido" aria-pressed={route.reverse} onClick={flip}>
      <ArrowLeftRight/>{route.reverse?'Invertido':'Inverter sentido'}</button>}
  </div>;
}

// North up. Fit the position too, even when the selected project is far away.
export function RouteMap({route,fix,position,heading}){
  const [points,scalePoint]=useMemo(()=>{
    const pts=route.points;
    let l=Infinity,r=-Infinity,b=Infinity,t=-Infinity;
    for(const [x,y] of fix?[...pts,[fix.easting,fix.northing]]:pts){
      l=Math.min(l,x);r=Math.max(r,x);t=Math.max(t,y);b=Math.min(b,y);
    }
    const k=Math.min(96/Math.max(1,r-l),65/Math.max(1,t-b));
    const scale=([x,y])=>[62+(x-(l+r)/2)*k,48-(y-(t+b)/2)*k];
    return [pts.map(scale),scale];
  },[route,fix]);
  const dest=points.at(-1),start=points[0];
  const pos=fix&&scalePoint([fix.easting,fix.northing]),aim=position&&scalePoint(position.target);
  return <svg className="mv-route-map" aria-label="Traçado em planta, norte para cima" viewBox="0 0 125 96">
    <text x="8" y="15" fontSize="11" fill="#d0e3f0">N↑</text>
    <polyline points={points.join(' ')} strokeWidth="3" stroke="#6bf7d3" fill="none" strokeLinejoin="round"/>
    <circle cx={start[0]} cy={start[1]} r="4" fill="#74f1d4" stroke="white"/>
    <rect x={dest[0]-3.5} y={dest[1]-3.5} width="7" height="7" fill="#ffbb50" stroke="white"/>
    {!fix&&!!route.length&&<g transform={'translate('+start+') rotate('+route.segments[0].heading+')'}>
      <path d="M0 -15 L-5 -3 L0 -6 L5 -3Z" fill="white" stroke="#053d43"/>
    </g>}
    {pos&&<g>
      {aim&&<circle cx={aim[0]} cy={aim[1]} r="4" stroke="#ffbb50" fill="none" strokeWidth="2"/>}
      <g transform={'translate('+pos+') rotate('+(heading||0)+')'}>
        {heading!=null&&<path d="M0 -14 L-7 -3 L7 -3Z" fill="white"/>}
        <circle r="5" fill="#258aff" stroke="white" strokeWidth="2"/>
      </g>
    </g>}
  </svg>;
}

export function GuideHUD({route,fix,pose,manual,heading,correction=0,simulated=false,simulatedLabel,progress}){
  const [now,tick]=useState(Date.now);
  useEffect(()=>{
    if(simulated||!fix)return;
    const timer=setInterval(()=>tick(Date.now()),1000);
    return ()=>clearInterval(timer);
  },[simulated,!!fix]);
  const last=useRef(null);
  const position=useMemo(()=>locateRoute(route,fix,simulated?progress:undefined,
    last.current?.route===route?last.current.progress:undefined),[route,fix,progress,simulated]);
  useEffect(()=>{
    if(position&&fix?.source==='gps'&&!position.off)last.current={route,progress:position.progress};
    else if(last.current?.route!==route)last.current=null;
  },[route,position,fix]);
  if(!position)return null;
  const {distance,near,off,bend,remaining,offset}=position;
  const issue=navigationQuality(fix,pose,{manual,now:Math.max(Date.now(),now)});
  const yaw=issue?null:manual?heading:headingOf(pose)+correction;
  const turn=routeTurn(position,yaw);
  const angle=Math.round(Math.abs(turn));
  const direction=turn>0?'direita':'esquerda';
  const title=near?(route.length?'Fim próximo':'Ponto próximo'):turn===null?'Sem direção':
    angle<14?'À frente':angle>=165?'Atrás de você':angle+'° à '+direction;
  const pipe=route.item.pipe&&route.item.quantities;
  const gps=fix.source==='gps';
  const gpsInfo=gps?'GPS ±'+Math.ceil(fix.accuracy)+' m · '+Math.max(0,Math.floor((Date.now()-fix.timestamp)/1000))+' s':'Posição fixa';
  const orientation=manual?'Rumo fixo':pose?.headingAccuracy!=null?'Rumo ±'+Math.ceil(pose.headingAccuracy)+'°':pose?'Rumo do sensor':'Sem orientação';
  if(route.item.pointTarget){
    const guide=pointHUD(route,position,fix,pose,{manual,heading,correction,now:Math.max(Date.now(),now)});
    const caption=simulated?'Posição simulada':gps?gpsInfo:'Posição manual fixa';
    return <div className="mv-guidance mv-point-guidance">
      <div className={'mv-directions'+(issue||guide?.margin?' uncertain':'')}>
        <div className="mv-next">
          {guide?.turn!=null&&<ArrowUp style={{transform:'rotate('+guide.turn+'deg)'}}/>}
          <div><strong>{guide?.title||issue}</strong>
            {guide&&<span>{simulated?'':'≈ '}{meters(distance)}{guide.bearing!=null?' · Azimute '+(Math.round(guide.bearing)%360)+'°':''}</span>}
          </div>
        </div>
        <small>{caption}</small>
      </div>
      {guide&&!guide.margin&&<RouteMap {...{route,fix,position}} heading={guide.yaw}/>}
    </div>;
  }
  return <div className="mv-guidance">
    <div className={'mv-directions'+(issue?' uncertain':'')}>
      <div className="mv-next">
        {!issue&&!near&&turn!=null&&<ArrowUp style={{transform:'rotate('+turn+'deg)'}}/>}
        <div><strong>{issue||title}</strong>
          {!issue&&<span>{!route.length?'Ponto':off?'Traçado':near?'Fim':'Próximo ponto'} a {meters(distance)}</span>}
        </div>
      </div>
      {!issue&&!off&&!!route.length&&<div className="mv-route-progress">
        <span>{meters(offset)} do traçado · {meters(remaining)} restantes</span>
        {!off&&bend&&<span>Curva à {bend.turn>0?'direita':'esquerda'} em {meters(bend.distance)}</span>}
        <progress value={position.progress} max={route.length}/>
      </div>}
      {route.item.pipe&&<small className="mv-pipe-count">Eixo estimado{pipe?.count?' · '+pipe.count+(pipe.count===1?' manilha':' manilhas')+
        ' de '+pipe.usefulMeters.toLocaleString('pt-BR')+' m'+(pipe.simulated?' (simulação)':' (estimativa)'):''}</small>}
      <small>{simulated?(simulatedLabel||'Demonstração · Posição simulada'):gpsInfo+' · '+orientation}</small>
    </div>
    {!issue&&<RouteMap {...{route,fix,position}} heading={yaw}/>}
  </div>;
}
