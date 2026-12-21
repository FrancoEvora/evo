import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Focus,LocateFixed,Minus,Plus,RotateCcw,Route,ScanEye,X} from 'lucide-react';
import {planView} from './visionFrame.js';
import {sightLine} from './visionGuide.js';
import {locateRoute,routeLine} from './visionNavigation.js';
import './visionRemoteMap.css';

const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
const metres=m=>m.toLocaleString('pt-BR',{maximumFractionDigits:1})+' m';
const coords=([x,y])=>({easting:x,northing:y});
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2];

// Map distances in screen pixels are used only for hit testing. Return the
// exact station on the original, unflipped object, including its closing edge.
function snap(paths,point,scale,preferred){
  const [x,y]=point,fix=coords(point),tol=24/scale;
  let best,current;
  for(const item of paths){
    const [a,b,c,d]=item.bounds;
    if(x<a-tol||x>c+tol||y<b-tol||y>d+tol)continue;
    const line=routeLine(item);
    if(!line)continue;
    const hit=locateRoute(line,fix);
    if(hit.offset>tol)continue;
    const candidate={item,hit,length:line.length};
    if(!best||hit.offset<best.hit.offset)best=candidate;
    if(item.id===preferred)current=candidate;
  }
  return current&&current.hit.offset<=best.hit.offset+4/scale?current:best;
}

function fit(items,w,h){
  const m=planView(items,w,h);
  return m&&{x:(w/2-m[2])/m[0],y:(m[5]-h/2)/m[0],k:m[0]};
}
function layout({x,y,k},width,height){
  return {
    pixel:([e,n])=>[width/2+(e-x)*k,height/2+(y-n)*k],
    ground:([u,v])=>[x+(u-width/2)/k,y-(v-height/2)/k],
    k
  };
}

function draw(ctx,width,height,{pixel,k},paths,context,active,route,station,target,free){
  ctx.clearRect(0,0,width,height);
  ctx.lineJoin='round';ctx.lineCap='round';
  function trace({bounds:[a,b,c,d],points,closed},color,weight){
    const [x,y]=pixel([a,b]),[u,v]=pixel([c,d]);
    if(x>width+8||y< -8||u< -8||v>height+8)return;
    ctx.beginPath();
    if(points.length===1){
      ctx.arc(x,y,weight+1,0,2*Math.PI);
      ctx.fillStyle=color;ctx.fill();return;
    }
    for(const pt of points)ctx.lineTo(...pixel(pt));
    if(closed)ctx.closePath();
    ctx.strokeStyle=color;ctx.lineWidth=weight;ctx.stroke();
  }
  for(const p of context)trace(p,'#3d6073',1);
  for(const p of paths)trace(p,'#78afc9',2);
  if(active){
    trace(active,'#05202b',7);
    trace(active,'#70f4cb',4);
  }
  if(!station&&route?.station){
    const {easting,northing}=route.station;
    ctx.save();ctx.translate(...pixel([easting,northing]));ctx.rotate((route.bearing||0)*Math.PI/180);
    ctx.fillStyle='#ffffff';ctx.strokeStyle='#0a293c';ctx.lineWidth=1.5;
    ctx.beginPath();ctx.moveTo(0,-14);ctx.lineTo(-9,9);ctx.lineTo(0,5);ctx.lineTo(9,9);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  }
  if(free&&station){
    const [x,y]=pixel(station);
    if(180*k<3*Math.max(width,height)){
      ctx.beginPath();ctx.arc(x,y,180*k,0,2*Math.PI);
      ctx.strokeStyle='#70f4cb99';ctx.lineWidth=1;ctx.setLineDash([4,6]);ctx.stroke();ctx.setLineDash([]);
    }
    if(target){
      ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(...pixel(target));ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
    }
  }
  function mark(pos,number,color){
    const [x,y]=pixel(pos);
    ctx.beginPath();ctx.arc(x,y,18,0,2*Math.PI);ctx.fillStyle=color+'33';ctx.fill();
    ctx.beginPath();ctx.arc(x,y,11,0,2*Math.PI);ctx.fillStyle=color;ctx.fill();
    ctx.strokeStyle='#07232f';ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#07232f';ctx.font='bold 13px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(number,x,y);
  }
  if(station)mark(station,free?'1':'●','#75efd0');
  if(target)mark(target,'2','#ffca72');
}

export default function VisionRemoteMap({paths=[],context=[],path,route,onApply,onClose}){
  const dialog=useRef(),canvas=useRef(),pointers=useRef(new Map()),start=useRef();
  const [[w,h],resize]=useState([1,1]);
  const [camera,setCamera]=useState(null),[free,switchMode]=useState(!paths.length);
  const [pin,locate]=useState(null),[target,aim]=useState(null),[candidate,select]=useState(null);
  const [missed,miss]=useState(false);
  const all=useMemo(()=>fit([...paths,...context],w,h),[paths,context,w,h]);
  // A distant reference drawing can make the entire site look like a dot.
  // Start around the requested object with room for the adjacent roads.
  const local=useMemo(()=>{
    if(!path?.item||!all)return all;
    const [a,b,c,d]=path.item.bounds;
    const margin=Math.max(18,.2*Math.max(c-a,d-b));
    const bounds=[a-margin,b-margin,c+margin,d+margin];
    if(route?.free){
      bounds[0]=Math.min(bounds[0],route.station.easting-10);
      bounds[1]=Math.min(bounds[1],route.station.northing-10);
      bounds[2]=Math.max(bounds[2],route.station.easting+10);
      bounds[3]=Math.max(bounds[3],route.station.northing+10);
    }
    const near=fit([{bounds}],w,h);
    return near.k>all.k?near:all;
  },[path,route,w,h,all]);
  const view=camera==='all'?all:camera||local;
  const liveView=useRef();
  liveView.current=view;
  const map=view&&layout(view,w,h);
  const current=candidate?.item||path?.item;
  const station=free?pin:candidate?.hit.nearest;
  const range=pin&&target?dist(pin,target):null;
  const sight=sightLine(pin,target,1.6);
  const canApply=free?sight&&sight.distance<=180:!!candidate;
  const bar=view?10**Math.floor(Math.log10(85/view.k)):1;
  const step=view?[5,2,1].find(a=>bar*a*view.k<=87)*bar:1;

  useLayoutEffect(()=>{
    const modal=dialog.current,node=canvas.current;
    modal.showModal();
    const measure=()=>resize([Math.max(1,node.clientWidth),Math.max(1,node.clientHeight)]);
    measure();
    const watcher=new ResizeObserver(measure);watcher.observe(node);
    return ()=>{watcher.disconnect();modal.close();};
  },[]);
  useLayoutEffect(()=>{
    if(!view)return;
    const node=canvas.current,ctx=node.getContext('2d');
    const dpr=Math.min(window.devicePixelRatio||1,2);
    if(node.width!==Math.round(w*dpr))node.width=Math.round(w*dpr);
    if(node.height!==Math.round(h*dpr))node.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    draw(ctx,w,h,layout(view,w,h),paths,context,current,route,station,target,free);
  },[w,h,view,paths,context,current,route,station,target,free]);

  function reset(){
    locate(null);aim(null);select(null);miss(false);
  }
  function choose(point){
    if(free){
      if(!pin){locate(point);return;}
      aim(point);return;
    }
    const found=snap(paths,point,view.k,current?.id);
    select(found||null);miss(!found);
  }

  // Pan, wheel and pinch all use the same map coordinates. Changing the
  // viewport leaves the selected stations untouched.
  const offset=e=>{
    const box=canvas.current.getBoundingClientRect();
    return [e.clientX-box.left,e.clientY-box.top];
  };
  function begin(tap){
    const [a,b]=pointers.current.values();
    start.current=a&&{origin:b?mid(a,b):a,span:b?Math.max(1,dist(a,b)):1,view:liveView.current,tap};
  }
  function move(v){
    liveView.current=v;setCamera(v);
  }
  function panZoom(v,from,to,factor){
    const [x,y]=layout(v,w,h).ground(from);
    const k=clamp(v.k*factor,all.k*.5,Math.max(128,all.k*128));
    move({x:x-(to[0]-w/2)/k,y:y+(to[1]-h/2)/k,k});
  }
  function zoom(factor,point=[w/2,h/2]){
    if(view)panZoom(view,point,point,factor);
  }
  function down(e){
    if(!map||e.button!==0||pointers.current.size>=2)return;
    canvas.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId,offset(e));begin(pointers.current.size===1);
  }
  function drag(e){
    if(!pointers.current.has(e.pointerId))return;
    pointers.current.set(e.pointerId,offset(e));
    const [a,b]=pointers.current.values(),s=start.current;
    if(s.tap&&dist(a,s.origin)<6)return;
    s.tap=false;
    panZoom(s.view,s.origin,b?mid(a,b):a,b?dist(a,b)/s.span:1);
  }
  function up(e){
    if(!pointers.current.delete(e.pointerId))return;
    const p=offset(e),s=start.current;
    if(e.type==='pointerup'&&s?.tap&&map&&dist(p,s.origin)<6)choose(map.ground(p));
    begin(false);
  }
  const hint=free?
    !pin?'1. Toque na posição da câmera.':!target?'2. Toque no alvo da câmera.':
      !canApply?'Escolha um alvo entre 1 m e 180 m.':'Toque em outro alvo para girar.':
    missed?'Aproxime o toque da linha desejada.':'Toque no traçado para marcar a partida.';
  return <dialog ref={dialog} className="vrm" aria-label="Posição da simulação"
    onCancel={e=>{e.preventDefault();onClose();}}>
    <header>
      <strong>Posição da simulação</strong>
      <div className="vrm-mode">
        <button disabled={!paths.length} aria-pressed={!free} onClick={()=>{switchMode(false);reset();}}><Route/>No traçado</button>
        <button disabled={!path&&!!paths.length} aria-pressed={free} onClick={()=>{switchMode(true);reset();}}><ScanEye/>Vista livre</button>
      </div>
      <button aria-label="Fechar mapa" onClick={onClose}><X/></button>
    </header>
    <div className="vrm-hint" role="status">{hint}<small>Arraste para mover e use dois dedos para ampliar.</small></div>
    <div className="vrm-map">
      <canvas ref={canvas} aria-label="Planta da simulação" onPointerDown={down} onPointerMove={drag}
        onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}
        onWheel={e=>zoom(e.deltaY<0?1.25:.8,offset(e))}/>
      <div className="vrm-buttons">
        <button title="Ampliar planta" aria-label="Ampliar planta" onClick={()=>zoom(2)}><Plus/></button>
        <button title="Reduzir planta" aria-label="Reduzir planta" onClick={()=>zoom(.5)}><Minus/></button>
        {current&&<button title="Enquadrar traçado" aria-label="Enquadrar traçado" onClick={()=>move(fit([current],w,h))}><Focus/></button>}
        <button title="Ver planta inteira" aria-label="Ver planta inteira" onClick={()=>{liveView.current=all;setCamera('all');}}><LocateFixed/></button>
      </div>
      <div className="vrm-north">↑ N</div>
      {view&&<div className="vrm-scale"><span>{metres(step)}</span><i style={{width:step*view.k}}/></div>}
    </div>
    <footer>
      <div aria-live="polite">
        <strong>{free?'Vista livre':(current?.closed?'Contorno · ':'')+(current?.label||'Escolha o traçado')}</strong>
        <small>{free?(range!=null?metres(range)+(sight?' · '+Math.round(sight.heading)+'°':''):'Defina a posição e o rumo'):
          candidate?candidate.length?metres(candidate.hit.progress)+' de '+metres(candidate.length):'Ponto selecionado':current?(current.closed?'O percurso acompanha o contorno em verde.':'Traçado em verde'):'Toque na planta'}</small>
      </div>
      <button disabled={!station} title="Refazer" aria-label="Refazer" onClick={reset}><RotateCcw/></button>
      <button className="vrm-apply" disabled={!canApply} onClick={()=>onApply(free?
        {station:coords(pin),target}:{id:candidate.item.id,progress:candidate.hit.progress})}>Simular daqui</button>
    </footer>
  </dialog>;
}
