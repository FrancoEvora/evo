import React,{useEffect,useRef,useState} from 'react';
import {ArrowLeft,Camera,Compass,LocateFixed,Map,RefreshCw,X} from 'lucide-react';
import {useVisionDevice} from './visionDevice.js';
import {monitorVision} from './visionAuto.js';
import VisionRemote from './VisionRemote.jsx';
import './visionModes.css';

const idle={mode:'waiting',reason:'Verificando sua posição…'};
const buttons=[['auto','Automático',LocateFixed],['field','Campo',Camera],['remote','Simular',Map]];
function ModeBar({choice,info,change}){
 const automatic=choice==='auto';
 const message=info.fix?(info.distance>15?'Perto da obra':'Na obra')+' · GPS ± '+Math.ceil(info.fix.accuracy)+' m':
   info.mode==='remote'&&info.zone?'Fora da obra · Simulação do projeto':info.reason;
 return <div className="vmodes">
   <nav aria-label="Modo de localização">{buttons.map(([key,name,Icon])=>
    <button type="button" key={key} aria-pressed={choice===key} onClick={()=>change(key)}><Icon/>{name}</button>)}
   </nav>
   <div className="vmodes-caption" role="status">
    <span>{message}</span>
    {automatic&&(info.unverified||info.paused&&info.mode==='field')&&<button type="button" onClick={()=>change('auto')} title="Verificar GPS novamente" aria-label="Verificar GPS novamente"><RefreshCw/></button>}
   </div>
 </div>;
}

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
   if(next.mode!==screen.current){
     initial.current=current.current;
     screen.current=next.mode;
   }
   status(next);
 },[]);
 const change=React.useCallback(mode=>{
   choose(mode);
   if(mode==='auto'){setScreen(idle);retry(n=>n+1);}
   else setScreen({mode,reason:mode==='remote'?'Simulação manual · Sem GPS':'Campo manual · GPS em pausa'});
 },[setScreen]);
 useEffect(()=>{
   if(choice!=='auto'||dialogOpen)return;
   return monitorVision(data,setScreen);
 },[choice,pass,data,dialogOpen,setScreen]);
 const leave=dest=>onAction({type:'map',...(dest||current.current)});
 const field=dest=>{if(dest)remember(dest);change('field');};
 const bar=<ModeBar choice={choice} info={state} change={change}/>;
 useEffect(()=>{
   if(state.mode!=='waiting')return;
   const back=e=>{if(e.key==='Escape')onAction({type:'map',...current.current});};
   window.addEventListener('keydown',back);
   return ()=>window.removeEventListener('keydown',back);
 },[onAction,state.mode]);
 if(state.mode==='remote')return <Remote data={data} initial={initial.current} dialogOpen={dialogOpen}
   onLeave={leave} onVision={field} bar={bar} onDestination={remember}/>;
 if(state.mode==='field')return <Workspace {...props} initial={initial.current} onDestination={remember}
   automatic={choice==='auto'} autoFix={state.fix} changeModeChoice={change} modeBar={bar}/>;
 return <div className="mv" data-vision="" aria-label="Manny Vision">
   <header className="mv-header"><button className="mv-icon" aria-label="Voltar à planta" onClick={()=>leave()}><ArrowLeft/></button>
    <div className="mv-brand">Manny <b>Vision</b></div><span className="mv-project">{data.name}</span></header>
   {bar}
   <div className="mv-stage"><section className="vmodes-wait"><Compass/>
    <h2>{initial.current.pointTarget?.label||'Localizando a obra'}</h2>{initial.current.pointTarget&&<b>{initial.current.pointTarget.title}</b>}<p>Na obra, o guia abre a câmera com o GPS. À distância, você percorre o projeto em simulação.</p>
    <button type="button" className="mv-action primary" onClick={()=>change('remote')}>Simular agora</button></section>
   </div>
 </div>;
}
