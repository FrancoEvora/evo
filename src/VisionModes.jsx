import {NetworkPicker} from './NetworkPicker.jsx';
import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,Camera,LocateFixed,Map,MapPin,RefreshCw,X} from 'lucide-react';
import {useVisionDevice} from './visionDevice.js';
import {monitorVision} from './visionAuto.js';
import VisionRemote from './VisionRemote.jsx';
import './visionModes.css';

const idle={mode:'waiting',reason:'Verificando sua posição…'};

function Remote({bar,...props}){
 const [notice,report]=useState('');
 const device=useVisionDevice(props.data,report);
 const top=<>{bar}{notice&&<div className="mv-alert" role="alert"><span>{notice}</span><button className="mv-icon" onClick={()=>report('')} aria-label="Fechar aviso"><X/></button></div>}</>;
 return <VisionRemote {...props} device={device} top={top}/>;
}

export default function VisionModes({workspace:Workspace,...props}){
 const {data,onAction,dialogOpen}=props;
 const [choice,choose]=useState('auto'),[pass,retry]=useState(0);
 const [state,status]=useState(idle);
 const initial=useRef(props.initial||{}),current=useRef(initial.current),screen=useRef('waiting');
 const remember=React.useCallback(dest=>{current.current=dest;},[]);
 const setScreen=React.useCallback(next=>{
   // Weak or denied location is not evidence that the operator is off site.
   if(next.unverified)next={...next,mode:'waiting'};
   if(next.mode!==screen.current){
     initial.current=current.current;
     screen.current=next.mode;
   }
   status(next);
 },[]);
 const change=React.useCallback(mode=>{
   choose(mode);
   if(mode==='auto'){setScreen(idle);retry(n=>n+1);}
   else setScreen({mode,openManual:mode==='field'&&screen.current!=='field'});
 },[setScreen]);
 useEffect(()=>{
   if(choice!=='auto'||dialogOpen)return;
   return monitorVision(data,setScreen);
 },[choice,pass,data,dialogOpen,setScreen]);
 const leave=dest=>onAction({type:'map',...(dest||current.current)});
 const field=dest=>{if(dest)remember(dest);change('field');};
 useEffect(()=>{
   if(state.mode!=='waiting')return;
   const back=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))onAction({type:'map',...current.current});};
   window.addEventListener('keydown',back);
   return ()=>window.removeEventListener('keydown',back);
 },[onAction,state.mode]);
 if(state.mode==='remote'){
   const bar=<div className="vmodes">
     <span>{state.zone?'Fora da obra · ':''}Simulação sem registro de campo</span>
     <button type="button" onClick={()=>change('auto')}><LocateFixed/>Verificar GPS</button>
     <button type="button" onClick={()=>field()}><Camera/>Estou na obra</button>
   </div>;
   return <Remote data={data} initial={initial.current} dialogOpen={dialogOpen}
     onLeave={leave} onVision={field} bar={bar} onDestination={remember}/>;
 }
 if(state.mode==='field')return <Workspace {...props} initial={initial.current} onDestination={remember}
   automatic={choice==='auto'} autoFix={state.fix} autoReason={state.reason} openManual={state.openManual} changeModeChoice={change}/>;
 const point=initial.current.pointTarget;
 const failed=state.unverified;
 const approximate=failed&&window.MannyAndroid?.visionLocationPrecision?.()==='approximate';
 return <div className="mv" data-vision="" aria-label="Manny Vision">
   <header className="mv-header"><button className="mv-icon" aria-label="Voltar à planta" onClick={()=>leave()}><ArrowLeft/></button>
    <div className="mv-brand">Manny <b>Vision</b></div><span className="mv-project">{data.name}</span><NetworkPicker/></header>
   <div className="mv-stage mv-map"><section className="vmodes-wait mv-start">
    {failed?<MapPin/>:<LocateFixed/>}
    <h2>{point?.label||data.name}</h2>
    {point&&<b>{point.title}</b>}
    <p role="status">{failed?(approximate?'Ative a localização precisa do Manny nas permissões do Android ou marque sua posição na planta.':
      state.reason.replace(' Simulação disponível.','').replace(' ou escolha Simular.','.')):
      'Procurando sua posição pelo GPS. Na obra, a câmera abre automaticamente.'}</p>
    <button type="button" className={'mv-action '+(failed?'primary':'glass')} onClick={()=>change('field')}><Camera/>Abrir câmera sem GPS</button>
    {failed&&<button type="button" className="mv-action glass" onClick={()=>change('auto')}><RefreshCw/>Tentar GPS de novo</button>}
    <button type="button" className="mv-action glass" onClick={()=>change('remote')}><Map/>Simular à distância</button>
   </section></div>
 </div>;
}
