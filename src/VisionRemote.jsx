import {flowSummary} from './hydraulics.js';
import {NetworkPicker,useNetworks} from './NetworkPicker.jsx';
import {pathShown} from './networks.js';
import React,{useEffect,useMemo,useState} from 'react';
import {ArrowLeft,ArrowLeftRight,Camera,ChevronLeft,ChevronRight,Crosshair,Image,Layers,Map as MapIcon,Pause,Play,Rotate3D,ScanLine,X} from 'lucide-react';
import {drawingSources,sourceLabel} from './drawingSources.js';
import {screenRotation} from './visionDevice.js';
import {pointPath} from './visionPoint.js';
import {routeLine} from './visionNavigation.js';
import {remoteProject,remoteSelection,remoteDestination,remoteStation,remoteContext} from './visionRemote.js';
import {remoteGround} from './remoteGround.js';
import {PracticeView} from './VisionPractice.jsx';
import {meters} from './VisionGuide.jsx';
import VisionRemoteMap from './VisionRemoteMap.jsx';
import './visionRemote.css';

const label=(item,i)=>[item.areaId?'':(i+1)+' · '+item.kindLabel,item.closed?'Contorno':'',item.label,item.dash&&!item.areaId?'A conferir':''].filter(Boolean).join(' · ');
const clamp=(v,max)=>Math.max(0,Math.min(v,max));
const normalize=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();

function PickRoute({paths,item,onChange}){
  const [query,find]=useState('');
  const options=useMemo(()=>paths.map((p,i)=>({id:p.id,name:label(p,i)})),[paths]);
  const choices=useMemo(()=>{
    const search=normalize(query.trim());
    if(options.length<=500)return options;
    const first=options.find(p=>p.id===item?.id);
    const others=options.filter(p=>p!==first&&(!search||normalize(p.name).includes(search))).slice(0,250);
    return first?[first,...others]:others;
  },[options,query,item]);
  return <>
    {options.length>500&&<input type="search" aria-label="Buscar traçado" placeholder="Buscar traçado" value={query} onChange={e=>find(e.target.value)}/>}
    <select aria-label="Traçado da simulação" value={item?.id||''} onChange={e=>{onChange(e.target.value);find('');}}>
      {!item&&<option value="" disabled>Escolha o traçado</option>}
      {choices.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
      {options.length>500&&<option disabled>Use a busca ou escolha na planta</option>}
    </select>
  </>;
}
const TraceSelect=React.memo(PickRoute);

export default function VisionRemote({data,device,top,initial={},onDestination,dialogOpen,onLeave,onVision}){
  const {live,busy,orientation}=device;
  const {show,has,drawing=data}=useNetworks();
  const files=useMemo(()=>drawingSources(data),[data]);
  const [fileId,file]=useState(()=>initial.fileId||'');
  const [{navTarget,areaId,sectionId},choose]=useState(()=>initial);
  const [reverse,flip]=useState(false),[progress,seek]=useState(0),[playing,play]=useState(false);
  const [free,setFree]=useState(null),[mapping,map]=useState(false),[layers,toggle]=useState(has);
  const [anchor,track]=useState(null),[turn,pan]=useState(0),[hit,inspect]=useState(null),[notice,warn]=useState('');
  const project=useMemo(()=>remoteProject(drawing,fileId),[drawing,fileId]);
  const context=useMemo(()=>project.context.filter(p=>pathShown(p,show)),[project,show]);
  const paths=useMemo(()=>{
    const marker=pointPath(data,initial,fileId,navTarget);
    const visible=project.paths.filter(p=>pathShown(p,show));
    return marker?[marker,...visible]:visible;
  },[data,initial,fileId,navTarget,project,show]);
  const item=useMemo(()=>remoteSelection(paths,{navTarget,sectionId,areaId}),[paths,navTarget,sectionId,areaId]);
  const path=useMemo(()=>routeLine(item,reverse),[item,reverse]);
  const route=useMemo(()=>remoteStation(path,progress,free),[path,progress,free]);
  const backdrop=useMemo(()=>layers||free?remoteContext(context,paths,item):undefined,[context,paths,item,layers,free]);
  const destination=useMemo(()=>item?{...remoteDestination(item,fileId),fileId}:{fileId,navTarget,areaId,sectionId},[fileId,item,navTarget,areaId,sectionId]);
  const ended=path&&progress>=path.length;
  const hiddenTarget=!route&&!!remoteSelection(project.paths,{navTarget,sectionId,areaId});
  useEffect(()=>{
    if(!route&&(live||busy))device.close();
  },[!!route,live,busy]);
  const currentFile=files.find(f=>f.fileId===fileId);
  const reversible=path?.length>0&&!free;
  const caption=live?'Câmera · Posição simulada':'Simulação';
  useEffect(()=>{onDestination?.(destination);},[destination,onDestination]);
  useEffect(()=>{
    if(!playing||ended||dialogOpen||!path||mapping)return;
    let last=performance.now();
    const timer=setInterval(()=>{
      const now=performance.now();
      const step=3*Math.min(.25,(now-last)/1000);
      last=now;seek(p=>Math.min(path.length,p+step));
    },65);
    const pause=()=>{if(document.hidden)play(false);};
    document.addEventListener('visibilitychange',pause);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',pause);};
  },[path,ended,playing,dialogOpen,mapping]);
  useEffect(()=>{
    const escape=e=>{if(e.key==='Escape'&&!dialogOpen&&!mapping&&!document.querySelector('dialog[open]'))leave(onLeave);};
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  });
  const resetAnchor=React.useCallback(()=>{
    track(null);pan(0);inspect(null);warn('Giro interrompido. Vista simulada recentralizada.');
  },[]);
  function adjust(angle=0){
    track(null);pan(angle);inspect(null);warn('');
  }
  function relocate(d=0){
    adjust();play(false);seek(d);
  }
  function openMap(){
    adjust();play(false);map(true);
  }
  function apply(value){
    map(false);
    if(value.id){
      choose({navTarget:value.id});setFree(null);
      const keep=value.id===item?.id&&reverse;
      flip(keep);
      relocate(keep?path.length-value.progress:value.progress);
    }else if(value.station&&value.target&&path){
      setFree(value);relocate(progress);
    }
  }
  const pick=React.useCallback(id=>{
    choose({navTarget:id});flip(false);setFree(null);relocate();
  },[]);
  function changeFile(id){
    // Do not leave a detached stream behind if the new drawing is empty.
    if(live||busy)device.close();
    file(id);pick('');
  }
  function leave(action){
    device.close();action(destination);
  }
  function camera(){
    adjust();play(false);
    if(live||busy)device.close();else device.open(false);
  }
  function follow(){
    const pose=device.sensor.current;
    adjust();play(false);
    if(!anchor&&pose&&live)track({pose,live,angle:screenRotation()});
  }
  return <div className="mv mv-practice mv-remote" inert={dialogOpen||undefined} data-vision="" aria-label="Simulação do projeto">
    <header className="mv-header">
      <button className="mv-icon" aria-label="Voltar à planta" onClick={()=>leave(onLeave)}><ArrowLeft/></button>
      <div className="mv-brand"><img src="/icon.svg" alt=""/><span>Manny <b>Vision</b></span></div>
      <span className="mv-project">{data.name}</span>
      <NetworkPicker onOpen={()=>{play(false);inspect(null);}} onChange={()=>{toggle(true);}}
        scope={fileId?'A simulação está limitada ao projeto em foco.':''} onAllProjects={fileId?()=>changeFile(''):undefined}/>
      <span className="mvr-badge">{caption}</span>
    </header>
    {top}
    <div className="mvr-select">
      {files.length>0&&<select value={fileId} aria-label="Projeto da simulação" onChange={e=>changeFile(e.target.value)}>
        <option value="">Todos os projetos</option>
        {fileId&&!currentFile&&<option disabled value={fileId}>Arquivo indisponível</option>}
        {files.map(f=><option key={f.fileId} value={f.fileId}>{sourceLabel(f)}</option>)}
      </select>}
      {!!paths.length&&<TraceSelect key={fileId} {...{paths,item}} onChange={pick}/>}
      {route&&<button className="mv-action primary" onClick={camera}>
        {live?<><Image/>Usar cenário</>:busy?<><X/>Cancelar</>:<><Camera/>Usar câmera</>}
      </button>}
    </div>
    {route?<>
      <PracticeView {...{device,route,path,turn,anchor,resetAnchor,hit,openMap}}
        groundPainter={remoteGround} context={backdrop} inspect={value=>{play(false);inspect(value);}}/>
      {hit?<div className="mvr-detail" role="status"><strong>{hit.item.label}</strong>{hit.item.hydraulic&&<span>{flowSummary(hit.item.hydraulic)}</span>}<span>A {meters(Math.hypot(hit.ground[0]-route.station.easting,hit.ground[1]-route.station.northing))} do observador virtual</span>
        <button className="mv-icon" aria-label="Fechar detalhe" onClick={()=>inspect(null)}><X/></button></div>:
        notice&&<div className="mvr-detail" role="status"><span>{notice}</span></div>}
      <div className="mv-route mv-walk">
        <button className="mvr-position" onClick={openMap} aria-label="Posição na planta"><MapIcon/><span>Posição na planta</span></button>
        {reversible?<>
          <button className="mv-play" onClick={()=>{
            if(ended)seek(0);adjust();play(ended||!playing);
          }}>{playing&&!ended?<><Pause/>Pausar</>:<><Play/>{ended?'Reiniciar':'Simular percurso'}</>}</button>
          <input type="range" min="0" max={path.length} step="any" value={progress} aria-label="Posição no percurso simulado"
            onChange={e=>relocate(clamp(Number(e.target.value),path.length))}/>
          <output>{meters(progress)} / {meters(path.length)}</output>
          <button aria-label="Inverter sentido" aria-pressed={reverse} onClick={()=>{
            flip(!reverse);relocate(progress>0&&!ended?path.length-progress:0);
          }}><ArrowLeftRight/><span>{reverse?'Invertido':'Inverter sentido'}</span></button>
        </>:free?<button className="mv-play" onClick={()=>{setFree(null);relocate(progress);}}>Voltar ao traçado</button>:
          <strong>{item.pointTarget?item.label:'Ponto isolado · sem percurso'}</strong>}
      </div>
      <div className="mv-tools">
        <button aria-label="Girar à esquerda" onClick={()=>adjust(turn<=-180?170:turn-10)}><ChevronLeft/></button>
        <button aria-label="Recentralizar" onClick={()=>adjust()}><Crosshair/><span>Recentralizar{turn?' · '+turn+'°':''}</span></button>
        <button aria-label="Girar à direita" onClick={()=>adjust(turn>=180?-170:turn+10)}><ChevronRight/></button>
        <button aria-label="Camadas vizinhas" aria-pressed={!!(layers||free)} disabled={!!free} onClick={()=>{toggle(!layers);inspect(null);}}><Layers/><span>Camadas</span></button>
        {live&&<button aria-pressed={!!anchor} onClick={follow} disabled={!orientation&&!anchor}><Rotate3D/><span>{anchor?'Fixar vista':orientation?'Acompanhar giro':'Sem sensor'}</span></button>}
        {!top&&<button onClick={()=>leave(onVision)}><ScanLine/>Campo</button>}
      </div>
      <div className="mv-caution">{live?'Imagem da câmera com posição simulada.':'Cenário ilustrativo do traçado selecionado.'} Sem registro na obra.</div>
    </>:<div className="mv-stage"><div className="mv-start">
      <MapIcon/><h2>{paths.length?'Escolha outro traçado':'Nenhum traçado disponível'}</h2>
      <p>{hiddenTarget?'O traçado foi ocultado. Abra Redes para reativá-lo ou escolha outro traçado.':initial.pointTarget&&navTarget===initial.navTarget?'O ponto não corresponde mais a esta revisão. Selecione o item novamente na planta.':paths.length?'O trecho solicitado não foi encontrado nesta revisão. Selecione outro trecho ou confira a origem na planta.':
        'Confira o projeto da disciplina e os trechos em metros. Uma prancha PDF avulsa pode ser consultada na obra.'}</p>
      {paths.length?<button className="mv-action primary" onClick={openMap}>Escolher na planta</button>:null}
      <button className="mv-action glass" onClick={()=>leave(onLeave)}>Voltar à planta</button>
    </div></div>}
    {mapping&&<VisionRemoteMap {...{paths,context,path,route}} onApply={apply} onClose={()=>map(false)}/>}
  </div>;
}
