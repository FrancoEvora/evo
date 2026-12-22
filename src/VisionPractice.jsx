import {NetworkPicker,useNetworks} from './NetworkPicker.jsx';
import {pathShown,networkKinds} from './networks.js';
import {visionLayers} from './visionLayers.js';
import {preparePaths} from './visionFrame.js';
import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,ArrowLeftRight,Pause,Play,Camera,ChevronLeft,ChevronRight,Crosshair,Focus,Image,Rotate3D,ScanLine,X} from 'lucide-react';
import {num,sectionMetrics,quantityText} from './model.js';
import {areaRows} from './areaSchema.js';
import {useVisionDevice,screenRotation} from './visionDevice.js';
import {paintFrame,inspectPoint} from './visionFrame.js';
import {practiceRoutes,practiceView} from './visionPractice.js';
import {practiceGround} from './practiceGround.js';

import {GuideHUD,meters} from './VisionGuide.jsx';
import {routeLine,walkRoute,paintRibbon} from './visionNavigation.js';

export function PracticeView({device,route,path,turn,anchor,resetAnchor,hit,inspect,groundPainter,context,openMap}){
  const remote=!!groundPainter;
  const {video,live,sensor}=device;
  const holder=useRef(),ground=useRef(),overlay=useRef(),scene=useRef();
  const [size,setSize]=useState([500,300]),[message,setMessage]=useState('');
  const [w,h]=size;
  const virtualWidth=Math.min(w,2.4*h),virtualHeight=Math.min(h,1.9*w);
  const resolution=Math.min(2,1680/Math.max(virtualWidth,virtualHeight));
  const width=live?.width||Math.round(virtualWidth*resolution);
  const height=live?.height||Math.round(virtualHeight*resolution);
  const fov=live?.fov||2*Math.atan(Math.tan(Math.PI*65/360)*Math.min(1,width/height))*180/Math.PI;
  const scale=Math.min(w/width,h/height);
  useLayoutEffect(()=>{
    const node=holder.current;
    const resize=()=>setSize([Math.max(1,node.clientWidth),Math.max(1,node.clientHeight)]);
    const watcher=new ResizeObserver(resize);
    watcher.observe(node);resize();
    return ()=>watcher.disconnect();
  },[]);
  useLayoutEffect(()=>{
    if(live)return;
    const ctx=ground.current.getContext('2d'),options={width,height,fov,turn};
    if(groundPainter)groundPainter(ctx,route,path,options);
    else practiceGround(ctx,route,options);
  },[live,route,width,height,fov,turn,path,groundPainter]);
  useLayoutEffect(()=>{
    const ctx=overlay.current.getContext('2d');
    let animation,lastPose,lastDraw=0;
    function render(){
      const pose=anchor?sensor.current:null;
      if(anchor&&(!live||live!==anchor.live||!pose||anchor.angle!==screenRotation()||
          pose.source!==anchor.pose.source||pose.absolute!==anchor.pose.absolute||performance.now()-pose.time>2500)){
        resetAnchor();return;
      }
      if(lastPose===pose)return;
      lastPose=pose;
      try{
        const result=practiceView(route,{width,height,fov,turn,anchor:anchor?.pose,pose,context});
        paintFrame(ctx,result,{tubes:true,unit:1/scale,labels:false,focus:hit});
        paintRibbon(ctx,path,result);
        scene.current=result;
        const visible=result.objects.some(o=>o.item.id===path.item.id&&(o.lines.length||o.point));
        setMessage(route.free?(result.objects.length?'':'Sem objetos neste enquadramento. Gire ou escolha outra posição.'):
          remote&&path.length&&path.length-route.walk<.01?'Fim do traçado. Reinicie ou inverta o sentido.':
          visible?'':path.length&&path.length-route.walk<3?'Fim do trecho. Reinicie o percurso.':'Traçado fora do quadro. Toque em Recentralizar.');
      }catch{
        scene.current=null;ctx.clearRect(0,0,width,height);
        if(anchor)resetAnchor();
        else setMessage('Projeção indisponível. Escolha outro trecho.');
      }
    }
    function loop(now){
      if(now-lastDraw>=35){render();lastDraw=now;}
      animation=requestAnimationFrame(loop);
    }
    render();if(anchor)animation=requestAnimationFrame(loop);
    return ()=>{cancelAnimationFrame(animation);scene.current=null;};
  },[route,path,width,height,scale,turn,anchor,sensor,fov,live,hit,resetAnchor,context,remote]);
  function tap(e){
    if(!scene.current)return;
    const box=overlay.current.getBoundingClientRect();
    const hit=inspectPoint(scene.current,[(e.clientX-box.left)/scale,(e.clientY-box.top)/scale]);
    if(hit?.item){inspect(hit);setMessage('');}
    else setMessage('Toque no traçado ou no terreno à frente.');
  }
  return <div className="mv-stage" ref={holder}>
    <div className="mv-picture" style={{width:scale*width,height:scale*height}}>
      <video playsInline muted autoPlay ref={video} className={live?'':'mv-inactive'}/>
      <canvas ref={ground} width={width} height={height} hidden={!!live} aria-label="Via simulada"/>
      <canvas className="mv-traces" ref={overlay} width={width} height={height} onPointerUp={tap} aria-label="Projeção do projeto"/>
    </div>
    {!anchor&&!route.free?<GuideHUD route={path} fix={route.station} manual simulated heading={route.bearing+turn}
      simulatedLabel={remote?(path.item.closed?'Contorno · Posição simulada':'Posição simulada'):undefined} progress={remote?route.walk:undefined}/>:
      <div className="mvp-badge">{remote?route.free?'Vista livre · Posição simulada':'Giro · Posição simulada':'Demonstração · Posição simulada'}</div>}
    {route.free&&!turn&&!anchor&&<div className="mv-aim" aria-label="Ponto de mira">＋</div>}
    {openMap&&!anchor&&!route.free&&<button type="button" className="mvr-minimap" aria-label="Abrir mapa da simulação" onClick={openMap}/>}
    {message&&<div role="status" className="mv-toast">{message}</div>}
  </div>;
}

export default function VisionPractice({data,initial,dialogOpen,onLeave,onVision}){
  const {show}=useNetworks();
  const all=useMemo(()=>practiceRoutes(data),[data]);
  const routes=useMemo(()=>all.filter(({item})=>pathShown(item,show)),[all,show]);
  const context=useMemo(()=>preparePaths(visionLayers(data,'project').filter(p=>networkKinds.has(p.kind)&&show(p.kind))),[data,show]);
  const [id,choose]=useState(''),[turn,pan]=useState(0),[hit,inspect]=useState(null);
  const [message,report]=useState(''),[anchor,track]=useState(null);
  const device=useVisionDevice(data,report);
  const {live,busy,orientation}=device;
  const [playing,play]=useState(false),[progress,seek]=useState(0),[reverse,flip]=useState(false);
  const sample=routes.find(r=>r.item.id===id)||routes.find(r=>r.item.serviceId===initial?.sectionId)||
    routes.find(r=>r.item.serviceId==='D01')||routes[0];
  const path=useMemo(()=>routeLine(sample?.item,reverse),[sample,reverse]);
  const route=useMemo(()=>path?walkRoute(sample,path,progress):null,[sample,path,progress]);
  const ended=path&&progress>=path.length;
  useEffect(()=>{
    if(!path||!playing||ended||dialogOpen)return;
    const timer=setInterval(()=>seek(p=>Math.min(path.length,p+.3)),100);
    const pause=()=>{if(document.hidden)play(false);};
    document.addEventListener('visibilitychange',pause);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',pause);};
  },[path,playing,ended,dialogOpen]);
  function relocate(d=0){
    adjust();play(false);seek(d);
  }
  const services=useMemo(()=>areaRows(data).find(a=>a.id===sample?.item.areaId)?.services||[],[data,sample]);
  const service=services.find(s=>s.id===route?.item.serviceId)||services[0];
  const resetAnchor=React.useCallback(()=>{
    track(null);pan(0);inspect(null);report('Giro interrompido. Traçado centralizado na posição simulada.');
  },[]);
  function adjust(degrees=0){
    track(null);pan(degrees);inspect(null);report('');
  }
  function follow(){
    const pose=device.sensor.current;
    adjust();play(false);
    if(!anchor&&pose&&live)track({pose,live,angle:screenRotation()});
  }
  function leave(action){
    device.close();action(route?.item.serviceId);
  }
  useEffect(()=>{
    const escape=e=>{if(e.key==='Escape'&&!dialogOpen&&!document.querySelector('dialog[open]'))leave(onLeave);};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  });
  const distance=hit&&route?Math.hypot(hit.ground[0]-route.station.easting,hit.ground[1]-route.station.northing):0;
  return <div className="mv mv-practice" inert={dialogOpen||undefined} data-vision="" aria-label="Teste de realidade aumentada">
    <header className="mv-header">
      <button className="mv-icon" aria-label="Voltar à planta" onClick={()=>leave(onLeave)}><ArrowLeft/></button>
      <div className="mv-brand"><img src="/icon.svg" alt=""/><span>Manny <b>Vision</b></span></div>
      <span className="mv-project">Teste de realidade aumentada</span>
      <NetworkPicker onOpen={()=>{play(false);inspect(null);}} onChange={()=>{flip(false);relocate();}}/>
      <div className="mv-source"><i className={live?'on':''}/>{live?'Câmera ao vivo':'Cenário virtual'}</div>
      <button className="mv-icon" aria-label="Fechar teste" onClick={()=>leave(onVision)}><X/></button>
    </header>
    {route?<>
      <div className="mvp-bar">
        <label>Trecho<select aria-label="Trecho do teste" value={route.item.id} onChange={e=>{choose(e.target.value);flip(false);relocate();}}>
          {routes.map(r=><option key={r.item.id} value={r.item.id}>{r.item.label}</option>)}
        </select></label>
        <button className="mv-action primary" onClick={()=>{
          adjust();if(live||busy)device.close();else device.open(false);
        }}>{live?<><Image/>Usar cenário</>:busy?<><X/>Cancelar</>:<><Camera/>Usar câmera</>}</button>
      </div>
      <PracticeView {...{device,route,path,turn,anchor,resetAnchor,hit,context}} inspect={value=>{play(false);inspect(value);}}/>
      <div className="mv-route mv-walk">
        <button className="mv-play" onClick={()=>{
          if(ended)seek(0);adjust();play(ended||!playing);
        }}>{playing&&!ended?<><Pause/>Pausar</>:<><Play/>{ended?'Reiniciar':'Simular percurso'}</>}</button>
        <input type="range" min="0" max={path.length} step="any" value={progress}
          onChange={e=>relocate(Number(e.target.value))} aria-label="Posição no percurso simulado"/>
        <output>{meters(progress)} / {meters(path.length)}</output>
        <button aria-label="Inverter sentido" aria-pressed={reverse} onClick={()=>{flip(!reverse);relocate();}}>
          <ArrowLeftRight/><span>{reverse?'Invertido':'Inverter sentido'}</span></button>
      </div>
      <div className="mvp-inspector">
        <div><i/><strong>{route.item.discipline||'Trecho'} · {route.item.status}</strong>
          {service&&<span>{quantityText(sectionMetrics(data,service).approved)} de {quantityText(service.target)} {service.unit} aprovados</span>}
        </div>
        {hit?<span role="status">A {num(distance)} m da estação simulada · {num(hit.offset)} m do traçado</span>:
          <span>{anchor?'Gire o tablet devagar, sem sair do lugar.':'Use as setas para girar a vista e toque no traçado verde para inspecionar.'}</span>}
      </div>
      {message&&<div className="mv-alert" role="alert"><span>{message}</span><button className="mv-icon" aria-label="Dispensar aviso" onClick={()=>report('')}><X/></button></div>}
      <div className="mv-tools">
        <button aria-label="Girar à esquerda" disabled={turn<=-45} onClick={()=>adjust(turn-5)}><ChevronLeft/></button>
        <button aria-label="Recentralizar" onClick={()=>adjust()}><Crosshair/><span>Recentralizar{turn?' · '+turn+'°':''}</span></button>
        <button aria-label="Girar à direita" disabled={turn>=45} onClick={()=>adjust(turn+5)}><ChevronRight/></button>
        {live&&<button aria-pressed={!!anchor} onClick={follow} disabled={!orientation&&!anchor}><Rotate3D/><span>{anchor?'Fixar vista':orientation?'Acompanhar giro':'Sem sensor'}</span></button>}
        <button onClick={()=>leave(onVision)}><ScanLine/><span>Sair do teste</span></button>
      </div>
      <div className="mv-caution">{live?'Vídeo real com posição simulada. '+(anchor?'Giro relativo.':'Vista fixa.'):'Cenário ilustrativo com o trecho da demonstração.'} Sem GPS ou registro na obra.</div>
    </>:<div className="mv-stage"><div className="mv-start"><Focus/><h2>Sem trechos para testar</h2>
      <p>Reabra a demonstração para restaurar os trechos de exemplo.</p>
      <button className="mv-action primary" onClick={()=>leave(onVision)}>Sair do teste</button></div></div>}
  </div>;
}
