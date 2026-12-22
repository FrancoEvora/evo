import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeftRight,Camera,Crosshair,LocateFixed,Map as MapIcon,RefreshCw,X} from 'lucide-react';
import {monitorVision} from './visionAuto.js';
import {alignSight,alignedPose} from './visionAim.js';
import {useVisionDevice,screenRotation} from './visionDevice.js';
import {inspectPoint} from './visionFrame.js';
import {trialAim,trialLocation,trialHeading,virtualObserver} from './streetTrial.js';
import VisionCanvas from './VisionCanvas.jsx';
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

export default function VisionStreet({data,model,onAction}){
  const [reading,read]=useState(waiting),[simulation,simulate]=useState(false);
  const [retry,restart]=useState(0),[notice,report]=useState('');
  const [adjusting,adjust]=useState(false),[lock,hold]=useState(null);
  const [reversed,reverse]=useState(false),[count,showCount]=useState(0),[hit,select]=useState(null);
  const raw=useVisionDevice(data,report);
  const {live,busy,orientation,sensor,open}=raw;
  const scene=useRef(null),opened=useRef(false);
  const {paths,route}=model;
  const location=simulation?null:trialLocation(route,reading);
  const virtual=useMemo(()=>virtualObserver(route),[route]);
  const fix=simulation?virtual:location?.fix;
  const declination=useMemo(()=>location?offset(location.fix):0,[location?.fix]);
  const heading=orientation&&performance.now()-orientation.time<2500?
    trialHeading(data,fix,orientation,declination):null;
  const aim=fix&&trialAim(route,fix,heading,reversed);
  const station=live&&fix&&lock?.session===live.session&&lock.simulation===simulation?lock.station:null;
  const lost=station?.anchor&&!alignedPose(station,orientation,screenRotation(),live.session);
  const aligning=!!(live&&aim&&(adjusting||lost||(!station&&(simulation||heading===null))));
  const current=!!(live&&fix&&!aligning&&(!simulation||station));
  const options=useMemo(()=>({manual:!!station,heading:station?.heading??0,pitch:station?.pitch??-8,
    trim:0,radius:55,eyeHeight:1.6,fov:live?.fov||65,opacity:96,labels:true}),[station,live]);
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
    if(!live||!fix){hold(null);select(null);adjust(false);reverse(false);}
  },[live,fix]);
  useEffect(()=>{
    const back=e=>{if(e.key==='Escape')leave();};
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
  function align(){
    const station=alignSight(aim.sight,sensor.current,screenRotation(),live.session,performance.now());
    hold({station,simulation,session:live.session});
    adjust(false);select(null);reverse(false);
  }
  function tap(point,result){
    if(!current||!result?.h||!result.objects.length)return;
    const pick=inspectPoint(result,point);
    select(pick?.item&&pick.px*scene.current.canvas.clientWidth/result.width<=28?pick:null);
  }
  const cameraMessage=notice.replace(' ou abra uma foto.', '.').replace(' Você também pode abrir uma foto.', '');
  const state=simulation?'Posição simulada':location?'GPS ±'+Math.ceil(fix.accuracy)+' m':'GPS pendente';
  const turn=aim&&Number.isFinite(heading)?((aim.sight.heading-heading+900)%360)-180:0;
  const hint=Math.abs(turn)>25?'Gire o tablet para a '+(turn>0?'direita':'esquerda')+
    (direction?' em direção à '+direction:'')+'.':'Aponte ao longo da rua e incline um pouco para baixo.';
  const guide=station?.anchor?'Alinhado · Gire sem sair do lugar':station?'Mira fixa · Mantenha o tablet parado':
    hint;
  return <div className="mv mv-street" data-vision="" aria-label="Teste de realidade aumentada na rua">
    <header className="street-head">
      <button onClick={leave}><MapIcon/>Ver planta</button>
      <div><b>Teste AR · Rede fictícia</b><span>{trial.street}</span></div>
      <strong className={simulation?'virtual':''}>{state}</strong>
    </header>
    <VisionCanvas data={data} device={{...raw,fix:location?.fix,locating:!location}} paths={paths}
      surroundings={empty} mode="project" placing={!!live&&!current} frame={null} rotating={false}
      pairs={empty} editing={false} options={options} scene={scene} station={station} gpsReady
      emptyText="Não há rede nesta planta." onVisible={showCount} onTap={tap} selection={hit} trial>
      {aligning&&<>
        <div className="street-reticle" aria-hidden="true">+</div>
        <div className="street-hint">Mire o centro da pista a cerca de {Math.round(aim.sight.distance)} m de você.
          {direction&&<small>Sentido {direction}</small>}</div>
      </>}
      {current&&<div className="street-hint">{count?guide:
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
          {aim.canReverse&&<button onClick={()=>reverse(v=>!v)}><ArrowLeftRight/>Inverter sentido</button>}
          <button className="go" onClick={align}><Crosshair/>Alinhar aqui</button>
        </>:<>
          <div className="street-key"><span>Tubos</span><span>Poços</span><span>Bocas de lobo</span></div>
          <button className="go" onClick={()=>{adjust(true);select(null);}}><Crosshair/>Ajustar à rua</button>
        </>}
        {(simulation||station||adjusting)&&<button onClick={()=>changeSource(false)}><LocateFixed/>Usar GPS</button>}
      </div>}
      <div className="street-foot"><b>Fique na calçada. Rede fictícia, sem valor para locação ou escavação.</b>
        <span>© OpenStreetMap contributors · ODbL 1.0 · openstreetmap.org/copyright</span></div>
    </div>
  </div>;
}
