import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ArrowRight,Undo2} from 'lucide-react';
import {screenRotation,stillFrame} from './visionDevice.js';
import {alignedPose} from './visionAim.js';
import {fitKerb} from './visionKerb.js';
import './visionKerb.css';

export function kerbImage(device,route,fix,sign,fov){
  const {sensor,live,video}=device;
  const anchor=sensor.current;
  if(!anchor||performance.now()-anchor.time>1000)throw Error('Aguarde a leitura da inclinação do tablet.');
  const canvas=stillFrame(video.current);
  return {route,fix,sign,anchor,canvas,width:canvas.width,height:canvas.height,fov,
    angle:screenRotation(),session:live.session,videoWidth:live.width,videoHeight:live.height};
}

// The frozen frame and its attitude belong to the same session. Keep the
// stream mounted below the dialog so relative rotation remains continuous.
export default function VisionKerb({frame,device,roadWidth,eyeHeight,direction,onApply,onClose}){
  const dialog=useRef(),canvas=useRef();
  const [points,setPoints]=useState([]),[error,report]=useState('');
  const [height,setHeight]=useState(String(eyeHeight).replace('.',',')),[width,setWidth]=useState(String(roadWidth??''));
  const {live}=device;
  useLayoutEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  useEffect(()=>{
    if(!live||live.session!==frame.session||live.width!==frame.videoWidth||live.height!==frame.videoHeight||
      frame.angle!==screenRotation())onClose();
  },[live,frame,onClose]);
  useLayoutEffect(()=>{
    const ctx=canvas.current.getContext('2d');
    ctx.drawImage(frame.canvas,0,0);
    const unit=Math.max(1,frame.width/canvas.current.clientWidth);
    if(points.length===2){
      ctx.beginPath();ctx.moveTo(...points[0]);ctx.lineTo(...points[1]);
      ctx.lineWidth=5*unit;ctx.strokeStyle='#061b29';ctx.stroke();
      ctx.lineWidth=2.5*unit;ctx.strokeStyle='#76ffd7';ctx.stroke();
    }
    for(const point of points){
      ctx.beginPath();ctx.arc(...point,8*unit,0,Math.PI*2);
      ctx.fillStyle='#75efd0';ctx.fill();ctx.lineWidth=2.5*unit;ctx.strokeStyle='#092739';ctx.stroke();
    }
  },[frame,points]);
  function mark(e){
    const r=canvas.current.getBoundingClientRect();
    const pt=[(e.clientX-r.left)*frame.width/r.width,(e.clientY-r.top)*frame.height/r.height];
    setPoints(list=>[...list.slice(0,1),pt]);report('');
  }
  function apply(side){
    try{
      const meters=s=>Number(s.trim().replace(',','.'));
      const station=fitKerb(frame,points,side,meters(width),meters(height));
      const pose=device.sensor.current;
      if(!pose||performance.now()-pose.time>1500||!alignedPose(station,pose,screenRotation(),live?.session))
        throw Error('O giro foi interrompido. Cancele e refaça o ajuste.');
      onApply(station);
    }catch(e){report(e.message);}
  }
  const prompt=['Toque no meio-fio mais perto de você.','Toque mais longe no mesmo meio-fio, em linha reta.',
    'Qual lado da pista você marcou olhando para a frente?'][points.length];
  return <dialog className="kerb-dialog" ref={dialog} aria-label="Alinhar pelo meio-fio"
    onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="kerb-inner">
      <div className="kerb-title"><strong>{points.length+1}/3 · {prompt}</strong>
        <span>Imagem congelada · Fique no mesmo lugar{direction?' · Sentido '+direction:''}</span></div>
      <div className="kerb-photo"><canvas className="kerb-view" ref={canvas} width={frame.width} height={frame.height}
        aria-label="Toque no meio-fio na imagem" onClick={mark}/></div>
      {error&&<div role="alert" className="kerb-error">{error}</div>}
      <div className="kerb-buttons">
        <button onClick={onClose}>Cancelar</button>
        {!!points.length&&<button onClick={()=>{setPoints(p=>p.slice(0,-1));report('');}}><Undo2/>Desfazer</button>}
        {points.length===2&&<>
          <button className="kerb-confirm" onClick={()=>apply(-1)}><ArrowLeft/>Guia esquerda</button>
          <button className="kerb-confirm" onClick={()=>apply(1)}>Guia direita<ArrowRight/></button>
        </>}
      </div>
      <div className="kerb-size">
        {roadWidth?<span>Pista simulada de {roadWidth} m</span>:<label>Largura da pista (m)
          <input inputMode="decimal" value={width} placeholder="Medida" onChange={e=>setWidth(e.target.value)}/></label>}
        <label>Altura da câmera (m)<input inputMode="decimal" value={height} onChange={e=>setHeight(e.target.value)}/></label>
      </div>
    </div>
  </dialog>;
}
