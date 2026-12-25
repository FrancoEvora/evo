import {flowSummary} from './hydraulics.js';
import {remoteGround} from './remoteGround.js';
import {remoteStation} from './visionRemote.js';
import {gpsMatrix,manualPose} from './visionPose.js';
import {inspectPoint,paintFrame,projectFrame} from './visionFrame.js';
import {PlayCircle} from 'lucide-react';
import {NetworkPicker,NetworkLegend,useNetworks} from './NetworkPicker.jsx';
import React,{useLayoutEffect,useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeftRight,Camera,Crosshair,LocateFixed,Map as MapIcon,RefreshCw,X} from 'lucide-react';
import {monitorVision} from './visionAuto.js';
import {alignSight,alignedPose} from './visionAim.js';
import {useVisionDevice,screenRotation} from './visionDevice.js';

import {trialAim,trialLocation,trialHeading,virtualObserver} from './streetTrial.js';
import VisionCanvas from './VisionCanvas.jsx';
import VisionKerb,{kerbImage} from './VisionKerb.jsx';
import {useWalk,canFollow,followedStation,freezeStation,startFollowing} from './visionFollow.js';
import './streetTrial.css';

const empty=[],waiting={mode:'waiting',reason:'Verificando sua posição…'};
function gpsMessage(reading){
  if(reading.mode!=='waiting'&&window.MannyAndroid?.visionLocationPrecision?.()==='approximate')
    return 'Ative a localização precisa nas permissões do Manny no Android.';
  if((reading.mode==='field'&&reading.fix)||(reading.mode==='remote'&&!reading.unverified))
    return 'O GPS indica que você está longe da rua de teste.';
  return reading.reason.replace('Simulação disponível.','').replace('ou escolha Simular.', 'ou simule sem GPS.');
}
function describe(item){
  return [caption(item),flowSummary(item.hydraulic)].filter(Boolean).join(' · ');
}
function caption(item){
  const q=item.quantities;
  if(q)return item.label+' · '+q.lengthMeters.toLocaleString('pt-BR',{maximumFractionDigits:2})+
    ' m · Estimativa de '+q.count+' manilhas de '+q.usefulMeters.toLocaleString('pt-BR')+' m';
  const name={inlet:'Boca de lobo',pit:'Poço de visita',branch:'Ramal'};
  return [name[item.trialKind],item.label].filter(Boolean).join(' ');
}
function offset(fix){
  try{return Number(window.MannyAndroid?.visionDeclination?.(fix.latitude,fix.longitude)||0);}
  catch{return 0;}
}

export default function VisionStreet({data,model,onAction,onPreview}){
  const [reading,read]=useState(waiting),[simulation,simulate]=useState(false);
  const [retry,restart]=useState(0),[notice,report]=useState('');
  const [adjusting,adjust]=useState(false),[lock,hold]=useState(null);
  const [reversed,reverse]=useState(false),[count,showCount]=useState(0),[hit,select]=useState(null);
  const [curb,setCurb]=useState(null),[eye,setEye]=useState(1.6);
  const raw=useVisionDevice(data,report);
  const {live,busy,orientation,sensor,open}=raw;
  const scene=useRef(null),opened=useRef(false);
  const {route}=model;
  const {show,kinds}=useNetworks();
  const paths=useMemo(()=>model.paths.filter(item=>show(item.kind)),[model,show]);
  const hasNetworks=kinds.some(show);
  const location=simulation?null:trialLocation(route,reading);
  const virtual=useMemo(()=>virtualObserver(route),[route]);
  const walk=useWalk(location?.fix,route);
  const fix=simulation?virtual:walk?.fix;
  const declination=useMemo(()=>location?offset(location.fix):0,[location?.fix]);
  const heading=orientation&&performance.now()-orientation.time<2500?
    trialHeading(data,fix,orientation,declination):null;
  const aim=fix&&trialAim(route,fix,heading,reversed,eye);
  const anchor=live&&fix&&lock?.session===live.session&&lock.simulation===simulation?lock.station:null;
  const station=useMemo(()=>followedStation(anchor,walk),[anchor,walk]);
  const following=!!station?.origin;
  const lost=station?.anchor&&!alignedPose(station,orientation,screenRotation(),live.session);
  const aligning=!!(live&&aim&&(adjusting||lost||(!station&&(simulation||heading===null))));
  const current=!!(live&&fix&&!aligning&&(!simulation||station));
  const options=useMemo(()=>({manual:!!station,heading:station?.heading??0,pitch:station?.pitch??-8,
    trim:0,radius:55,eyeHeight:eye,fov:live?.fov||65,opacity:96,labels:true}),[station,live,eye]);
  const leave=()=>onAction({type:'map',resetField:true});
  const trial=data.visionTrial;
  const direction=aim?.sign===1?trial.endLabel:trial.startLabel;

  useEffect(()=>{
    if(!simulation)return monitorVision(data,read);
  },[data,simulation,retry]);
  useEffect(()=>{
    if(!location||live||busy||opened.current||document.hidden)return;
    opened.current=true;
    open(false);
  },[location,live,busy,open]);
  useEffect(()=>{
    if(!live||!fix){hold(null);select(null);adjust(false);reverse(false);setCurb(null);}
    if(anchor?.origin&&!station){hold(null);select(null);adjust(true);}
  },[live,fix,anchor,station]);
  useEffect(()=>{
    const back=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))leave();};
    window.addEventListener('keydown',back);
    return ()=>window.removeEventListener('keydown',back);
  },[onAction]);
  // Only a deliberate choice can put a virtual viewpoint over a live image.
  function changeSource(virtualPosition){
    hold(null);adjust(false);reverse(false);select(null);report('');
    read(waiting);simulate(virtualPosition);
    opened.current=virtualPosition;
    if(virtualPosition&&!live&&!busy)open(false);
    if(!virtualPosition)restart(v=>v+1);
  }
  function lockAt(station){
    hold({station,simulation,session:live.session});
    if(station.eyeHeight)setEye(station.eyeHeight);
    adjust(false);select(null);reverse(false);setCurb(null);report('');
  }
  function align(){
    lockAt(alignSight(aim.sight,sensor.current,screenRotation(),live.session,performance.now()));
  }
  function markKerb(){
    try{
      const shot=kerbImage(raw,route,fix,aim.sign,options.fov);
      setCurb({...shot,direction});report('');
    }catch(e){report(e.message);}
  }
  function tap(point,result){
    if(!current||!result?.h||!result.objects.length)return;
    const pick=inspectPoint(result,point);
    select(pick?.item&&pick.px*scene.current.canvas.clientWidth/result.width<=28?pick:null);
  }
  const cameraMessage=notice.replace(' ou abra uma foto.', '.').replace(' Você também pode abrir uma foto.', '');
  const state=simulation?'Posição simulada':location?'GPS ±'+Math.ceil(location.fix.accuracy)+' m':'GPS pendente';
  const turn=aim&&Number.isFinite(heading)?((aim.sight.heading-heading+900)%360)-180:0;
  const hint=Math.abs(turn)>25?'Gire o tablet para a '+(turn>0?'direita':'esquerda')+
    (direction?' em direção à '+direction:'')+'.':'Aponte ao longo da rua e incline um pouco para baixo.';
  const guide=following?'Acompanhando GPS · '+(walk.moving?'Em movimento':'Aguardando deslocamento'):
    station?.kerb?'Meio-fio alinhado · Posição fixa':station?.anchor?'Alinhado · Gire sem sair do lugar':station?'Mira fixa · Mantenha o tablet parado':
    hint;
  return <div className="mv mv-street" data-vision="" aria-label="Teste de realidade aumentada na rua">
    {curb&&<VisionKerb frame={curb} device={raw} roadWidth={trial.width} eyeHeight={eye}
      direction={curb.direction} onClose={()=>setCurb(null)} onApply={lockAt}/>}
    <header className="street-head">
      <button onClick={leave}><MapIcon/>Ver planta</button>
      <div className="street-title"><b>Teste AR · Redes fictícias</b><span>{trial.street}</span></div>
      <NetworkPicker onOpen={()=>select(null)}/>
      <strong className={simulation?'virtual':''}>{state}</strong>
    </header>
    <VisionCanvas data={data} device={{...raw,fix:walk?.fix,locating:!location}} paths={paths}
      surroundings={empty} mode="project" placing={!!live&&(!current||!!curb)} frame={null} rotating={false}
      pairs={empty} editing={false} options={options} scene={scene} station={station} gpsReady
      emptyText="Não há rede nesta planta." onVisible={showCount} onTap={tap} selection={hit} trial>
      {aligning&&<>
        <div className="street-reticle" aria-hidden="true">+</div>
        <div className="street-hint">Mire o centro da pista a cerca de {Math.round(aim.sight.distance)} m de você.
          {notice&&<small role="status">{notice}</small>}
          {direction&&<small>Sentido {direction}</small>}</div>
      </>}
      {current&&<div className="street-hint">{!hasNetworks?'Redes ocultas. Toque em Redes para exibir.':count?guide:
        station?'Rede fora da tela. Gire devagar ou ajuste novamente.':hint+' Se a rede não aparecer, toque em Ajustar à rua.'}</div>}
      {current&&hit&&count>0&&<button className="street-hit" onClick={()=>select(null)}>{describe(hit.item)}<X/></button>}
    </VisionCanvas>
    <div className="street-dock">
      {!fix?<div className="street-controls">
        <span role="status">{gpsMessage(reading)}</span>
        {reading.mode!=='waiting'&&<button onClick={()=>changeSource(false)}><RefreshCw/>Tentar GPS</button>}
        <button className="go" disabled={busy} onClick={()=>changeSource(true)}><Camera/>Simular sem GPS</button>
      </div>:!live?<div className="street-controls">
        <span role="status">{busy?'Abrindo a câmera traseira…':cameraMessage||'Autorize o acesso à câmera.'}</span>
        {!busy&&<button className="go" onClick={()=>open(false)}><Camera/>Abrir câmera</button>}
        {simulation&&!busy&&<button onClick={()=>changeSource(false)}>Usar GPS</button>}
      </div>:<div className="street-controls">
        {aligning?<>
          {aim.canReverse&&<button onClick={()=>{reverse(v=>!v);report('');}}><ArrowLeftRight/>Inverter sentido</button>}
          {orientation&&<button onClick={markKerb}>Usar meio-fio</button>}
          <button className="go" onClick={align}><Crosshair/>Alinhar aqui</button>
        </>:<>
          <NetworkLegend/>
          {!simulation&&!lost&&(following||canFollow(station,walk))&&
            <button className={following?'street-follow':''} onClick={()=>lockAt(following?freezeStation(station):startFollowing(station,walk))}>
              <LocateFixed/>{following?'Fixar posição':'Acompanhar GPS'}
            </button>}
          <button className="go" onClick={()=>{adjust(true);select(null);report('');}}><Crosshair/>Ajustar à rua</button>
        </>}
        {(simulation||station||adjusting)&&<button onClick={()=>changeSource(false)}><RefreshCw/>{simulation?'Usar GPS':'Restaurar GPS'}</button>}
      </div>}
      {!live&&!busy&&<button type="button" className="street-virtual" onClick={onPreview}><PlayCircle/>Simular sem câmera</button>}
      <div className="street-foot"><b>Fique na calçada. Redes fictícias · Sem profundidade · Não use para escavar.</b>
        <span>© OpenStreetMap contributors · ODbL 1.0 · openstreetmap.org/copyright</span></div>
    </div>
  </div>;
}

// Local perspective check of the same paths used by VisionStreet. The
// virtual observer has no access to media streams, sensors or GPS.
export function StreetPreview({data,model,onAction,onCamera}){
  const {show,kinds}=useNetworks();
  const {route}=model;
  const [distance,seek]=useState(route.length*.4),[hit,select]=useState(null);
  const path=useMemo(()=>remoteStation(route,distance),[route,distance]);
  const canvas=useRef(null),scene=useRef(null);
  const visible=useMemo(()=>model.paths.filter(p=>show(p.kind)),[model,show]);
  const leave=()=>onAction({type:'map',resetField:true});
  useEffect(()=>{
    const back=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]'))leave();};
    window.addEventListener('keydown',back);
    return ()=>window.removeEventListener('keydown',back);
  },[onAction]);
  useLayoutEffect(()=>{
    const node=canvas.current,overlay=document.createElement('canvas');
    const render=()=>{
      const width=node.clientWidth,height=node.clientHeight;
      if(!width||!height)return;
      const unit=Math.min(window.devicePixelRatio||1,2,1920/Math.max(width,height));
      const w=node.width=overlay.width=Math.round(width*unit),h=node.height=overlay.height=Math.round(height*unit);
      const context=node.getContext('2d');
      const fov=2*Math.atan(Math.tan(37*Math.PI/180)*Math.min(1,width/height))*180/Math.PI;
      const frame={width:w,height:h,fov,eyeHeight:path.eyeHeight,...path.station};
      remoteGround(context,path,route,frame);
      const camera=gpsMatrix({...frame,pose:manualPose(path.bearing,path.pitch)});
      const view=projectFrame(visible,camera,w,h,{fix:path.station,radius:55,eyeHeight:path.eyeHeight});
      paintFrame(overlay.getContext('2d'),view,{unit,tubes:true,labels:true,focus:hit});
      context.drawImage(overlay,0,0);
      scene.current=view;
    };
    render();
    const observer=new ResizeObserver(render);
    observer.observe(node);
    return ()=>{observer.disconnect();scene.current=null;};
  },[path,route,visible,hit]);
  function inspect(e){
    const view=scene.current;
    if(!view)return;
    const rect=canvas.current.getBoundingClientRect(),unit=view.width/rect.width;
    const pick=inspectPoint(view,[(e.clientX-rect.left)*unit,(e.clientY-rect.top)*unit]);
    select(pick?.item&&pick.px<=24*unit?pick:null);
  }
  return <div className="mv mv-street street-simulation" data-vision="" aria-label="Simulação de redes">
    <header className="street-head">
      <button type="button" onClick={leave}><MapIcon/>Ver planta</button>
      <div className="street-title"><b>Simulação · Redes fictícias</b><span>{data.visionTrial.street}</span></div>
      <NetworkPicker onOpen={()=>select(null)}/>
      <button type="button" className="street-camera" onClick={onCamera}><Camera/>Usar câmera</button>
    </header>
    <div className="mv-stage">
      <canvas ref={canvas} onClick={inspect} aria-label="Perspectiva das redes fictícias"/>
      <div className="street-hint">{kinds.some(show)?'Toque em um tubo ou dispositivo para ver os detalhes.':'Redes ocultas. Toque em Redes para exibir.'}</div>
      {hit&&<button className="street-hit" onClick={()=>select(null)}>{describe(hit.item)}<X/></button>}
    </div>
    <div className="street-dock">
      <NetworkLegend/>
      <label className="street-distance">Posição na via
        <input type="range" min="0" max={Math.max(0,route.length-4)} step=".25" value={distance}
          onChange={e=>{select(null);seek(+e.target.value);}}/>
        <output>{Math.round(distance)} m</output>
      </label>
      <div className="street-foot"><b>Cenário ilustrativo, sem GPS ou câmera. Não use para locação ou escavação.</b>
        <span>© OpenStreetMap contributors · ODbL 1.0 · openstreetmap.org/copyright</span></div>
    </div>
  </div>;
}
