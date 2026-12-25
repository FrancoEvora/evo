import React,{createContext,useContext,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Layers,Check,X,Eye,EyeOff} from 'lucide-react';
import {networkStyles,projectNetworks,readNetworks,updateNetworks} from './networks.js';
import {withTrialNetworks} from './trialNetworks.js';
import './networkPicker.css';

const NetworkContext=createContext({has:false,kinds:[],hidden:new Set(),show:()=>true,toggle:()=>{}});
export const useNetworks=()=>useContext(NetworkContext);

// The provider is keyed by project. Never save display preferences in a project
// payload or pass the street exercise's additional geometry to a write path.
export function NetworkProvider({data,project,children}){
  const key='manny.networks.v1.'+project;
  const [hidden,setHidden]=useState(()=>{
    try{return readNetworks(window.localStorage,key);}catch{return new Set();}
  });
  const drawing=useMemo(()=>withTrialNetworks(data),[data]);
  const kinds=useMemo(()=>projectNetworks(drawing),[drawing]);
  const value=useMemo(()=>({
    hidden,kinds,has:kinds.length>0,drawing,trial:!!drawing.visionTrial,
    show:kind=>!kinds.includes(kind)||!hidden.has(kind),
    toggle:(keys,checked)=>setHidden(prev=>updateNetworks(prev,keys,checked)),
    isolate:key=>setHidden(new Set(kinds.filter(k=>k!==key)))
  }),[kinds,hidden,drawing]);
  useEffect(()=>{
    try{window.localStorage.setItem(key,JSON.stringify([...hidden]));}catch{}
  },[hidden,key]);
  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

function NetworkPanel({close,onChange,onAllProjects,scope}){
  const ref=useRef(null);
  const {show,kinds,toggle,isolate,trial}=useNetworks();
  const count=kinds.filter(show).length;
  useEffect(()=>{
    const node=ref.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  function set(keys,checked){
    toggle(keys,checked);
    onChange?.(keys,checked,k=>keys.includes(k)?checked:show(k));
  }
  function only(key){
    isolate(key);
    onChange?.([key],true,k=>k===key||!kinds.includes(k));
  }
  return createPortal(<dialog ref={ref} className="net-dialog" aria-label="Redes da obra"
    onKeyDown={e=>{if(e.key==='Escape')e.stopPropagation();}}
    onCancel={e=>{e.preventDefault();close();}}
    onClick={e=>{if(e.target===ref.current)close();}}>
    <div className="net-panel">
      <div className="net-heading">
        <div><h2>Redes da obra</h2><p>{trial?'Teste com redes fictícias':'Planta e realidade aumentada'}</p></div>
        <button type="button" aria-label="Fechar redes" onClick={close}><X size={20}/></button>
      </div>
      <div className="net-options">
        <button type="button" onClick={()=>set(kinds,true)}><Eye size={16}/>Mostrar todas</button>
        <button type="button" onClick={()=>set(kinds,false)}><EyeOff size={16}/>Ocultar todas</button>
      </div>
      <div className="net-list">
        {kinds.map(key=>{
          const {label,color,bright}=networkStyles[key],active=show(key);
          return <div className="net-row" key={key} data-active={active} style={{'--ink':color,'--lit':bright}}>
            <label>
              <input type="checkbox" checked={active} onChange={e=>set([key],e.target.checked)}/>
              <i aria-hidden="true"/>{label}
            </label>
            <button type="button" aria-label={'Isolar '+label} onClick={()=>only(key)}>Isolar</button>
          </div>;
        })}
        {kinds.some(k=>['agua','esgoto','drenagem'].includes(k))&&<div className="net-flow-key">
          <b>➜ Fluxo na linha</b> · <b>➜ Queda junto ao %</b>
          <p>{trial?'Sentidos e percentuais simulados.':'Amplie a planta e toque na tubulação para consultar os dados ou informar sentidos ausentes.'}</p>
        </div>}
        {(scope||onAllProjects)&&<div className="net-scope">{scope}
          {onAllProjects&&<button type="button" onClick={()=>{close();onAllProjects();}}>Ver todos os projetos</button>}
        </div>}
      </div>
      <div className="net-footer"><span role="status">{count===0?'Redes ocultas':count+' de '+kinds.length+' marcadas'}</span>
        <button type="button" onClick={close}><Check size={17}/>Concluir</button>
      </div>
    </div>
  </dialog>,document.body);
}

export function NetworkPicker({onOpen,onChange,scope,onAllProjects}){
  const [open,setOpen]=useState(false);
  const {kinds,show,has}=useNetworks();
  if(!has)return null;
  const count=kinds.filter(show).length;
  return <>
    <button type="button" className="net-trigger" aria-haspopup="dialog" aria-expanded={open}
      aria-label={'Redes · '+count+' de '+kinds.length+' marcadas'}
      onClick={()=>{onOpen?.();setOpen(true);}}>
      <Layers size={17}/><span>Redes</span><b>{count}/{kinds.length}</b>
    </button>
    {open&&<NetworkPanel {...{scope,onChange,onAllProjects}} close={()=>setOpen(false)}/>}
  </>;
}

export function NetworkLegend(){
  const {kinds,show}=useNetworks();
  return <div className="net-legend" aria-label="Redes selecionadas">
    {kinds.filter(show).map(k=><span key={k}><i style={{background:networkStyles[k].bright}}/>{networkStyles[k].label}</span>)}
    {['drenagem','agua','esgoto'].some(k=>kinds.includes(k)&&show(k))&&<span>➜ Fluxo <b style={{color:'#ffcc75'}}>➜ Queda %</b></span>}
  </div>;
}
