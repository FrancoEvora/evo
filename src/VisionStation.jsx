import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {LocateFixed,Minus,Plus,RotateCcw,X} from 'lucide-react';
import {paintFrame,planView,projectFrame} from './visionFrame.js';
import {nearestPath,sightLine} from './visionGuide.js';
import {stationExtent} from './visionAim.js';
import {freshFix} from './geoRecords.js';
import {num} from './model.js';

// Both taps are in the original metric frame. Panning or zooming must never
// change a previously chosen station or direction.
export default function VisionStation({paths,backdrop,fix,eyeHeight,onApply,onClose}){
  const canvas=useRef(),gesture=useRef(),[view,move]=useState({zoom:1,x:0,y:0});
  const [size,resize]=useState([1,1]),[station,locate]=useState(null),[target,aim]=useState(null);
  const [width,height]=size;
  const [origin]=useState(()=>freshFix(fix)?fix:null);
  const base=useMemo(()=>planView(stationExtent(paths,origin),width,height),[paths,origin,width,height]);
  const single=paths.length===1&&paths[0].points.length===1?paths[0]:null;
  const sight=sightLine(station,target,eyeHeight);
  const matrix=useMemo(()=>{
    if(!base)return null;
    const scale=base[0]*view.zoom;
    return [scale,0,(base[2]-width/2)*view.zoom+width/2+view.x,
      0,-scale,(base[5]-height/2)*view.zoom+height/2+view.y,0,0,1];
  },[base,width,height,view]);
  useLayoutEffect(()=>{
    const node=canvas.current;
    const measure=()=>resize([Math.max(1,node.clientWidth),Math.max(1,node.clientHeight)]);
    measure();const observer=new ResizeObserver(measure);observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  useLayoutEffect(()=>{
    if(!matrix)return;
    const ctx=canvas.current.getContext('2d');
    const layer=projectFrame(paths,matrix,width,height);
    if(backdrop.length)layer.objects=[...projectFrame(backdrop,matrix,width,height).objects,...layer.objects];
    paintFrame(ctx,layer,{unit:1,opacity:.88,labels:false});
    const pixel=([x,y])=>[x*matrix[0]+matrix[2],y*matrix[4]+matrix[5]];
    function mark(pt,label,color){
      const [x,y]=pixel(pt);
      ctx.beginPath();ctx.arc(x,y,11,0,Math.PI*2);ctx.fillStyle=color;ctx.fill();
      ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.stroke();
      ctx.fillStyle='#0b1820';ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 12px system-ui';
      ctx.fillText(label,x,y);
    }
    if(station&&target){
      ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(...pixel(station));ctx.lineTo(...pixel(target));ctx.stroke();
    }
    if(station)mark(station,'1','#75efd0');
    if(target)mark(target,'2','#ffc75a');
    if(!station&&freshFix(fix))mark([fix.easting,fix.northing],'G','#72c8ff');
  },[paths,backdrop,matrix,width,height,station,target,fix]);
  function zoom(k){
    move(v=>{
      const next=Math.min(64,Math.max(.5,v.zoom*k)),factor=next/v.zoom;
      const center=station&&k>1;
      return {zoom:next,x:center?-(base[0]*station[0]+base[2]-width/2)*next:v.x*factor,
        y:center?-(base[4]*station[1]+base[5]-height/2)*next:v.y*factor};
    });
  }
  function drag(e,done=false){
    const g=gesture.current;
    if(!g||g.id!==e.pointerId)return;
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(Math.hypot(dx,dy)>6)g.dragged=true;
    if(g.dragged)move({...g.view,x:g.view.x+dx,y:g.view.y+dy});
    if(!done)return;
    gesture.current=null;
    if(g.dragged||!matrix)return;
    const rect=canvas.current.getBoundingClientRect();
    const pt=[(e.clientX-rect.left-matrix[2])/matrix[0],(e.clientY-rect.top-matrix[5])/matrix[4]];
    if(!station){locate(pt);return;}
    const near=nearestPath(paths,{easting:pt[0],northing:pt[1]});
    aim(near&&near.distance*matrix[0]<12?near.point:pt);
  }
  return <div className="mv-station" role="dialog" aria-label="Posicionar na planta">
    <div className="mv-station-top">
      <div><strong>{!station?'1 · Toque onde está o tablet':target?'Confira a linha de visão':'2 · Marque uma referência visível no terreno'}</strong>
        <small>{target?(!sight?'Escolha uma referência a pelo menos 1 m.':sight.distance>180?'Escolha uma referência até 180 m.':
          'Na próxima tela, aponte a câmera para o ponto 2.'):
          station?'Escolha um ponto que você reconheça, como uma caixa ou esquina.':'Arraste para mover a planta. Amplie com +.'}</small></div>
      <button className="mv-icon" aria-label="Fechar posicionamento" onClick={onClose}><X/></button>
    </div>
    <div className="mv-station-map">
      <canvas ref={canvas} width={width} height={height} aria-label="Planta para posicionar o tablet" onPointerDown={e=>{
        if(!e.isPrimary)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,view};
      }} onPointerMove={e=>drag(e)} onPointerUp={e=>drag(e,true)} onPointerCancel={()=>{gesture.current=null;}}/>
      <div><small>↑ N</small>
        <button className="mv-icon" aria-label="Ampliar planta" onClick={()=>zoom(2)}><Plus/></button>
        <button className="mv-icon" aria-label="Reduzir planta" onClick={()=>zoom(.5)}><Minus/></button>
        <button className="mv-icon" aria-label="Enquadrar planta" onClick={()=>move({zoom:1,x:0,y:0})}><LocateFixed/></button>
      </div>
    </div>
    <div className="mv-station-actions">
      {station?<button className="mv-icon" onClick={()=>{locate(null);aim(null);}}><RotateCcw/>Refazer</button>:
        freshFix(fix)&&<button className="mv-icon" onClick={()=>locate([fix.easting,fix.northing])}>Usar posição GPS</button>}
      {station&&single&&!target&&<button className="mv-icon mv-use-target" onClick={()=>aim(single.points[0])}>Mirar em {single.pointTarget?.label||single.label}</button>}
      {sight&&<span>{num(sight.distance)} m · {Math.round(sight.heading)}°</span>}
      <button className="mv-action primary" disabled={!sight||sight.distance>180} onClick={()=>onApply(sight)}>Abrir a mira</button>
    </div>
  </div>;
}
