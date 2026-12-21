import React,{useEffect,useMemo,useRef,useState} from 'react';
import {ArrowLeft,Camera,CameraOff,Compass,FileImage,Flag,Focus,Layers,LocateFixed,Map as MapIcon,MapPin,Pause,ScanLine,TriangleAlert,Video,X} from 'lucide-react';
import {num,quantityText,sectionMetrics,download,uid} from './model.js';
import {areaRows} from './areaSchema.js';
import {metersToPlan,resolveCRS} from './geoReference.js';
import {canLocate,mapLocation,metricPlan} from './geoRecords.js';
import {visionLayers,visionStatusColors} from './visionLayers.js';
import {headingOf} from './visionPose.js';
import {fitCalibration} from './visionCalibration.js';
import {availableControls} from './visionControls.js';
import {inspectPoint,preparePaths,paintFrame} from './visionFrame.js';
import {readStill,screenRotation,stillFrame,useVisionDevice,visionPhoto} from './visionDevice.js';
import {drawingSources,sourceLabel} from './drawingSources.js';
import VisionStation from './VisionStation.jsx';
import VisionModes from './VisionModes.jsx';
import {pointRequest,pointPath} from './visionPoint.js';
import {firstGuideObject} from './visionAuto.js';
import VisionPractice from './VisionPractice.jsx';
import VisionCanvas,{canRotate} from './VisionCanvas.jsx';
import VisionAlignment from './VisionAlignment.jsx';
import VisionControls from './VisionControls.jsx';
import './vision.css';
import {paintRibbon,routeLine} from './visionNavigation.js';
import {RouteSelect,RouteMap,meters} from './VisionGuide.jsx';
import './visionNavigation.css';

const modes={guide:'Guia',project:'Projeto',inspection:'Inspeção',underground:'Subterrâneo',planning:'Planejamento'};
const panels={layers:'Camadas',align:'Calibrar',points:'Marcos',settings:'Orientação',detail:'Inspeção'};
const defaults={opacity:85,labels:true,extend:false,radius:75,eyeHeight:1.6,fov:65,manual:false,heading:0,pitch:-15,trim:0};

function Slider({label,name,value,min,max,step=1,unit='',update}){
  return <label className="mv-range"><span>{label}<b>{num(value)}{unit}</b></span>
    <input type="range" aria-label={label} value={value} min={min} max={max} step={step}
      onChange={e=>update({[name]:Number(e.target.value)})}/></label>;
}

function Info({selection,data,onAction,log,allowed,camera}){
  const {item,ground,offset}=selection;
  const area=useMemo(()=>item?.areaId&&areaRows(data).find(a=>a.id===item.areaId),[data,item]);
  return <>
    <div className="mv-quality"><small>{camera?'Ponto estimado no terreno':'Ponto na planta'}</small>
      <b>E {num(ground[0])} m</b><b>N {num(ground[1])} m</b>
    </div>
    {item&&<>
      <h3>{item.label}</h3>
      <p>{[item.kindLabel,item.layer,item.status].filter(Boolean).join(' · ')}</p>
      <div className="mv-distance"><span>Distância ao traçado visível</span><strong>{num(offset)} m</strong></div>
      <small>Distância no plano até a linha selecionada pelo toque. Não comprova desvio de execução.</small>
    </>}
    {area?.services.map(s=>{
      const m=sectionMetrics(data,s);
      return <div className="mv-task" key={s.id}>
        <b>{s.service||s.discipline||s.name} · {m.status}</b>
        <span>{quantityText(m.approved)} de {quantityText(s.target)} {s.unit} aprovados</span>
        <progress value={m.pct} max={100}/>
        <small>{quantityText(m.pending)} {s.unit} em conferência</small>
      </div>;
    })}
    <button className="mv-action primary" onClick={log}><Flag/>{camera&&allowed?'Ocorrência com imagem':'Registrar ocorrência'}</button>
    {camera&&allowed&&<small>Revise a imagem com a projeção antes de salvar no diário.</small>}
    {area&&<button className="mv-action" onClick={()=>onAction({type:'areaMap',areaId:area.id})}><MapIcon/>Ver trecho na planta</button>}
  </>;
}

export default function Vision(props){
  const [practice,setPractice]=useState(!!props.demoTest);
  const [initial,setInitial]=useState(()=>pointRequest(props.initial||{},props.pointTarget));
  if(!props.data.demo)return <VisionModes {...props} initial={initial} workspace={VisionWorkspace}/>;
  if(props.data.demo&&practice)return <VisionPractice data={props.data} initial={initial} dialogOpen={props.dialogOpen}
    onVision={sectionId=>{if(sectionId)setInitial({sectionId});setPractice(false);}}
    onLeave={sectionId=>props.onAction({type:'map',sectionId})}/>;
  return <VisionWorkspace {...props} initial={initial} onPractice={selection=>{setInitial(selection);setPractice(true);}}/>;
}

function VisionWorkspace({data,onSave,onAction,context,dialogOpen,initialFile,initial,onPractice,modeBar,onDestination,automatic=false,autoFix,changeModeChoice}){
  const section=data.sections.find(s=>s.id===initial.sectionId);
  const [target,setTarget]=useState(null),[reverse,flip]=useState(false);
  const [fileId,chooseFile]=useState(initial.fileId||section?.takeoff?.fileId||section?.source?.fileId||initialFile||''),[station,setStation]=useState(null),[placing,place]=useState(false);
  const [visible,setVisible]=useState(0);
  const drawings=useMemo(()=>drawingSources(data),[data]);
  const [notice,report]=useState(''),[mode,changeMode]=useState('guide'),[panel,show]=useState(null);
  const [discipline,filter]=useState('Todas'),[hidden,hide]=useState([]),[options,configure]=useState(defaults);
  const [frame,freeze]=useState(null),[pairs,setPairs]=useState([]),[active,choose]=useState('');
  const [applied,accept]=useState(false),[rotating,track]=useState(false),[selection,select]=useState(null);
  const [pending,pendingSave]=useState(false);
  const file=useRef(),scene=useRef(),drawer=useRef(),mount=useRef(true);
  const rawDevice=useVisionDevice(data,report);
  // One GPS watch per session. Manual positioning never reuses an old GPS fix.
  const device=automatic?{...rawDevice,fix:autoFix||null,locating:!autoFix}:rawDevice;
  const manual=()=>{if(automatic)changeModeChoice('field');};
  const [arrival]=useState(()=>autoFix);
  const {live,orientation,sensor}=device;
  const fix=station||device.fix;
  const metric=metricPlan(data),crs=resolveCRS(data.mapReference),gpsReady=canLocate(data);
  const available=useMemo(()=>availableControls(data),[data]);
  const controls=useMemo(()=>new Map(available.map(p=>[p.id,p])),[available]);
  const point=initial.pointTarget;
  const pinned=useMemo(()=>pointPath(data,initial,fileId,target),[data,initial,fileId,target]);
  const geometry=useMemo(()=>{
    const items=visionLayers(data,mode,{discipline,fileId});
    return mode==='guide'&&pinned?[pinned,...items]:items;
  },[data,mode,discipline,fileId,pinned]);
  const chosen=useMemo(()=>{
    if(mode!=='guide')return pinned;
    if(target)return geometry.find(g=>g.id===target);
    return target===null?firstGuideObject(geometry,initial,arrival):geometry[0];
  },[geometry,initial,mode,target,arrival,pinned]);
  const route=useMemo(()=>routeLine(chosen,reverse),[chosen,reverse]);
  const destination={fileId:fileId||chosen?.fileId,sectionId:chosen?.serviceId,areaId:chosen?.areaId,navTarget:chosen?.id,pointTarget:chosen?.pointTarget};
  useEffect(()=>{
    if(chosen)onDestination?.(destination);
    else onDestination?.({fileId,navTarget:mode==='guide'&&target===null?initial.navTarget:undefined});
  },[mode,fileId,chosen,onDestination,target,initial]);
  const [cadLayer,setLayer]=useState('');
  const layerNames=useMemo(()=>[...new Set(geometry.map(item=>item.layer).filter(Boolean))]
    .sort((a,b)=>a.localeCompare(b,'pt-BR',{numeric:true})),[geometry]);
  const layerGeometry=useMemo(()=>mode==='guide'?(chosen?[chosen]:[]):
    cadLayer?geometry.filter(g=>g.layer===cadLayer):geometry,[geometry,cadLayer,mode,chosen]);
  // The base map is a visual guide only. Bounds and snapping always follow the active selection.
  const backdrop=useMemo(()=>{
    if(!placing)return [];
    if(mode==='guide'){
      const context=visionLayers(data,'project').filter(i=>i.id!==chosen?.id);
      return preparePaths(context.map(i=>({...i,color:'#456271',dash:false})));
    }
    if(!fileId)return [];
    const ids=new Set(drawings.filter(s=>s.discipline==='urbanismo'&&s.fileId!==fileId).map(s=>s.fileId));
    if(!ids.size)return [];
    return preparePaths(visionLayers(data,'project').filter(i=>ids.has(i.fileId)).map(i=>({...i,color:'#456271',dash:false})));
  },[data,placing,fileId,drawings,mode,chosen]);
  const groups=useMemo(()=>{
    const byType=new Map();
    for(const item of layerGeometry){
      const key=item.kind;
      if(!byType.has(key))byType.set(key,{key,name:item.kindLabel||item.layer||key,color:item.color,count:0});
      byType.get(key).count++;
    }
    return [...byType.values()];
  },[layerGeometry]);
  const paths=useMemo(()=>{
    const visible=preparePaths(layerGeometry.filter(l=>!hidden.includes(l.kind)));
    // A destination stays independent of CAD-layer visibility.
    return pinned&&mode!=='guide'?[...visible,pinned]:visible;
  },[layerGeometry,hidden,pinned,mode]);
  const emptyText=point&&!pinned&&target===null?'O ponto não corresponde mais a esta revisão. Selecione o item novamente na planta.':hidden.length&&geometry.length?'Todas as camadas estão ocultas. Abra Camadas para exibir.':
    mode==='guide'?(geometry.length?'Escolha um trecho disponível neste projeto.':'Sem trechos ou eixos visíveis. Confira a revisão em Quantitativos ou escolha outro projeto.'):
    mode==='planning'?'Não há trechos neste filtro. Confira o projeto e as definições em Quantitativos.':
    mode==='underground'?'Sem redes identificadas nesta seleção. Confira o desenho em Projeto.':
      'Nenhuma geometria nesta seleção. Confira o arquivo em Projetos.';
  const mismatch=pairs.some(p=>{
    const control=controls.get(p.id);
    return !control||control.easting!==p.easting||control.northing!==p.northing||control.elevation!==p.elevation;
  });
  const {fit,error}=useMemo(()=>{
    if(!frame||mismatch||pairs.filter(p=>!p.check).length<4)return {};
    try{return {fit:fitCalibration(pairs,frame)};}catch(e){return {error:e.message};}
  },[frame,pairs,mismatch]);
  const canTrack=canRotate(frame,live,orientation);
  const editing=!!frame&&!applied;
  const camera=!!(frame||live);
  const allowed=!!(context?.client?.storage&&context?.owner&&context?.project);
  const heading=headingOf(orientation);
  function update(patch){
    configure(v=>({...v,...patch}));
    select(null);
  }
  function invalidate(){
    setStation(null);place(false);accept(false);track(false);setPairs([]);choose('');select(null);
    configure(v=>({...v,extend:false}));
  }
  function discard(){
    if(pairs.length&&!window.confirm('Descartar a marcação desta imagem? Os marcos cadastrados continuarão na obra.'))return false;
    invalidate();freeze(null);report('');return true;
  }
  function leave(type='map'){
    if(pending||!discard())return;
    device.close();
    onAction({type,...destination});
  }
  useEffect(()=>{mount.current=true;return ()=>{mount.current=false;};},[]);
  useEffect(()=>{drawer.current?.scrollTo(0,0);},[panel]);
  useEffect(()=>{
    if(!mismatch)return;
    invalidate();show('align');report('Um marco usado no ajuste foi modificado. Confira os pontos novamente.');
  },[mismatch]);
  const startManual=useRef(false);
  useEffect(()=>{
    place(!!live&&startManual.current);startManual.current=false;setStation(null);
    if(!live)return;
    update({fov:Math.round(live.fov),manual:false,trim:0});
  },[live]);
  useEffect(()=>{
    if(rotating&&!canTrack){
      track(false);report('O acompanhamento de giro parou. A imagem de referência foi mantida.');
    }
  },[rotating,canTrack]);
  useEffect(()=>{
    if(!frame&&!fix){select(null);if(panel==='detail')show(null);}
  },[frame,fix]);
  useEffect(()=>{
    function escape(e){
      if(e.key==='Escape'&&placing){place(false);return;}
      if(e.key!=='Escape'||dialogOpen||document.querySelector('[role=dialog],dialog[open]'))return;
      if(panel)show(null);else leave();
    }
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  });

  const requested=useRef(false);
  useEffect(()=>{
    if(!automatic||!autoFix||requested.current||dialogOpen||frame||placing||pending||!paths.length||document.hidden)return;
    requested.current=true;
    if(!device.live&&!device.busy){startManual.current=false;device.open(false);}
  },[automatic,autoFix,dialogOpen,frame,placing,pending,paths.length]);
  useEffect(()=>{
    const resume=()=>{if(automatic&&!document.hidden)requested.current=false;};
    window.addEventListener('manny-foreground',resume);
    document.addEventListener('visibilitychange',resume);
    return ()=>{window.removeEventListener('manny-foreground',resume);document.removeEventListener('visibilitychange',resume);};
  },[automatic]);
  function start(withGPS){
    if(!discard())return;
    if(!withGPS)manual();
    if(withGPS&&changeModeChoice&&!automatic){changeModeChoice('auto');return;}
    startManual.current=mode==='guide'&&!withGPS;
    show(null);device.open(withGPS&&!automatic);
  }
  function setSight(sight){
    device.stopGps();
    setStation(sight);place(false);report('');show(null);
    update({manual:true,heading:sight.heading,pitch:sight.pitch,radius:Math.min(180,Math.max(options.radius,Math.ceil(sight.distance+2)))});
  }
  function toggleGPS(){
    if(changeModeChoice){changeModeChoice(automatic?'field':'auto');return;}
    setStation(null);place(false);update({manual:false});device.gps();
  }
  function pickSource(id){
    setTarget('');flip(false);chooseFile(id);setLayer('');hide([]);filter('Todas');select(null);report('');
    if(panel==='detail')show(null);
  }
  function position(){
    manual();show(null);select(null);report('');place(true);
  }
  function setStill(canvas,anchor=null,session=null,selected=''){
    freeze({canvas,width:canvas.width,height:canvas.height,anchor,session,angle:screenRotation()});
    choose(selected||available[0]?.id||'');show('align');report('');
  }
  function pause(pointId=''){
    if(!live||!discard())return;
    try{
      const image=stillFrame(device.video.current);manual();
      const pose=sensor.current;
      device.stopGps();
      setStill(image,pose&&performance.now()-pose.time<1000?pose:null,live.session,pointId);
    }catch(e){report(e.message);}
  }
  async function photo(e){
    const input=e.target.files[0];e.target.value='';
    if(!input||!discard())return;
    try{
      manual();device.close();pendingSave(true);
      const canvas=await readStill(input);
      if(mount.current)setStill(canvas);
    }catch{report('Não foi possível ler a foto. Use JPG, PNG ou WebP de até 20 MB e 36 MP.');}
    finally{pendingSave(false);}
  }
  function modeOf(value){
    changeMode(value);setLayer('');hide([]);filter('Todas');select(null);
    if(panel==='detail')show(null);
  }
  function align(pointId=''){
    manual();
    if(!frame&&live){pause(pointId);return;}
    accept(false);track(false);select(null);show('align');
    choose(pointId||active||available[0]?.id||'');
    if(!frame&&pointId)report('Marco disponível. Abra a câmera ou uma foto para localizar os controles.');
  }
  function apply(follow){
    if(!fit||(follow&&!canTrack))return;
    track(follow);accept(true);select(null);show(null);report('');
  }
  function tap([x,y],result){
    if(!camera||panel==='points'||pending)return;
    report('');
    if(editing){
      const p=controls.get(active);
      if(!p){show('align');report('Selecione um marco na lista e toque onde ele aparece.');return;}
      const prev=pairs.find(entry=>entry.id===active);
      const entry={...p,x,y,check:prev?prev.check:pairs.filter(q=>!q.check).length>=4};
      const next=prev?pairs.map(q=>q===prev?entry:q):[...pairs,entry];
      setPairs(next);
      if(!prev)choose(available.find(c=>!next.some(q=>q.id===c.id))?.id||'');
      show('align');
      return;
    }
    if(!result?.h){if(live&&paths.length)position();else show('layers');return;}
    const hit=inspectPoint(result,[x,y]);
    if(!hit){report('Toque no terreno dentro da área de projeção.');return;}
    try{
      // Bind the evidence to the exact view used for the tap, before the
      // operator changes direction or opens the inspection drawer.
      const geo=mapLocation(data,metersToPlan(data.mapReference,hit.ground));
      let picture=null;
      if(allowed){
        const {source,canvas}=scene.current;
        const traces=document.createElement('canvas');
        traces.width=result.width;traces.height=result.height;
        paintFrame(traces.getContext('2d'),result,{unit:Math.max(.32,result.width/canvas.clientWidth),
          opacity:options.opacity/100,labels:options.labels&&(!route||!!pinned&&mode!=='guide'),focus:hit});
        if(route)paintRibbon(traces.getContext('2d'),route,result,options.opacity/100);
        picture=stillFrame(source);
        picture.getContext('2d').drawImage(traces,0,0,picture.width,picture.height);
      }
      select({...hit,geo,picture,method});show('detail');
    }catch(e){report(e.message);}
  }
  const method=frame?(rotating?'Marcos · giro fixo':'Marcos · quadro fixo'):station?'Posição e rumo manuais':('GPS ± '+num(fix?.accuracy)+' m'+(options.manual?' · rumo manual':''));
  async function log(){
    if(!selection||pending)return;
    try{
      pendingSave(true);
      const {geo,picture,method}=selection;
      const location=selection.item?.label||'Ponto do projeto';
      const description='Manny Vision · '+modes[mode]+' · '+method+' · '+location+
        (selection.item?' · Distância estimada ao traçado visível '+num(selection.offset)+' m':'')+
        (fit?' · '+pairs.filter(p=>!p.check).length+' marcos · '+(fit.checkMeters==null?'Sem verificação independente':'Verificação '+num(fit.checkMeters)+' m'):'')+
        '. Ponto projetado no plano do terreno, sem valor topográfico.';
      const image=allowed&&picture?await visionPhoto(picture,null,modes[mode]+'  ·  '+method,geo.timestamp):null;
      if(!mount.current)return;
      if(live){track(false);device.close();}
      onAction({type:'occurrence',geo,areaId:selection.item?.areaId,vision:{description:description.slice(0,1950),
        files:image?[{key:uid(),file:image,kind:'Foto',geo}]:[]}});
    }catch(e){report(e.message);}finally{pendingSave(false);}
  }
  async function exportView(){
    const shot=scene.current;
    if(!shot?.result.h||!shot.result.objects.length||!shot.source||pending)return;
    pendingSave(true);
    try{
      const image=await visionPhoto(shot.source,shot.canvas,modes[mode]+'  ·  '+method);
      download(image.name,image,'image/jpeg');
    }catch(e){report(e.message);}finally{pendingSave(false);}
  }
  const slider=(name,label,min,max,step=1,unit='')=><Slider {...{label,name,min,max,step,unit,update}} value={options[name]}/>;
  const action=(key,label,Icon,fn=()=>show(panel===key?null:key),disabled=false)=>
    <button type="button" aria-pressed={panel===key} onClick={fn} disabled={disabled}><Icon/><span>{label}</span></button>;
  const liveGps=!!live&&!frame;
  const emptyProjectView=mode==='project'&&!fileId&&!geometry.length;
  const noData=!metric||!(data.roads?.length||data.lots?.length||data.cadDetails?.length||data.sections.some(s=>s.points?.length));
  const sourceName=frame&&!rotating?'Quadro fixo':live?'Ao vivo':'Em planta';
  return <div className="mv" inert={dialogOpen||undefined} data-vision="" aria-label="Manny Vision">
    <header className="mv-header">
      <button className="mv-icon" aria-label="Voltar à planta" onClick={()=>leave()}><ArrowLeft/></button>
      <div className="mv-brand"><img src="/icon.svg" alt=""/><span>Manny <b>Vision</b></span></div>
      <span className="mv-project">{data.name}</span>
      <div className="mv-source"><i className={live&&(!frame||rotating)?'on':''}/>{sourceName}</div>
      <button className="mv-icon" aria-label="Abrir prancha" title="Abrir prancha" onClick={()=>leave('sheets')}><FileImage/></button>
      {(live||frame||device.busy)&&<button className="mv-icon" aria-label="Encerrar visualização" onClick={()=>{
        if(discard()){manual();device.close();show(null);}
      }}><CameraOff/></button>}
    </header>
    {modeBar&&<div className="vmodes-holder" inert={pending||placing||panel==='points'||undefined}
      onClickCapture={e=>{if(pairs.length&&e.target.closest('button')&&!discard())e.stopPropagation();}}>{modeBar}</div>}
    <div inert={placing||undefined} className="mv-switches">
    <nav className="mv-modes" aria-label="Modo do Vision">{Object.entries(modes).map(([key,label])=>
      <button type="button" key={key} aria-pressed={mode===key} onClick={()=>modeOf(key)}>{label}</button>)}</nav>
    {drawings.length>0&&<select aria-label="Projeto no Vision" value={fileId} onChange={e=>pickSource(e.target.value)}>
      <option value="">Todos os projetos</option>
      {drawings.map(s=><option value={s.fileId} key={s.fileId}>{sourceLabel(s)}</option>)}
    </select>}
    </div>
    {mode==='guide'&&!!geometry.length&&!placing&&<RouteSelect items={geometry} route={route} flip={()=>flip(!reverse)}
      onChange={id=>{setTarget(id);flip(false);select(null);hide([]);if(panel==='detail')show(null);}}/>}
    <div className={'mv-work'+(panel?' expanded':'')}>
      <div className="mv-body">
        <VisionCanvas {...{data,device,paths,route,placing,frame,rotating,fit,pairs,active,editing,options,selection,scene,station,gpsReady,emptyText,mode}} onVisible={setVisible} onTap={tap}>
          {!camera&&<div className="mv-start">
            {route?<RouteMap route={route}/>:<div className="mv-emblem"><ScanLine/></div>}
            <h2>{pinned?pinned.label:noData?'Prepare a planta da obra':!paths.length?'Sem traçados visíveis' :route?(route.length?(chosen.closed?'Contorno':'Traçado')+' de '+meters(route.length):'Ponto de referência'):'Veja o projeto no terreno'}</h2>
            <p>{pinned?gpsReady?'Aponte a câmera para o terreno. O círculo amarelo indica a projeção aproximada do destino.':'Sem GPS disponível. Posicione a câmera pela planta ou calibre por marcos.':noData?'Abra um empreendimento com desenho em metros. Use os marcos topográficos para uma área plana e o GPS se a projeção UTM estiver confirmada.':
              !paths.length?emptyText:route?(gpsReady?'Abra a câmera e aponte para o terreno. A seta mostra a direção do próximo ponto.':
              'Sem GPS no projeto. Ao abrir a câmera, marque na planta onde está e para onde olha. A vista ficará fixa.'):gpsReady?'A câmera usa a localização e a orientação do tablet para projetar o desenho.':
                'Planta sem referência UTM válida. Posicione o tablet na planta ou calibre com marcos topográficos.'}</p>
            {data.demo&&<button type="button" className="mv-action primary mvp-open" onClick={()=>onPractice(destination)} disabled={device.busy||pending}>
              <ScanLine/>Testar realidade aumentada</button>}
            {noData?<button className="mv-action primary" onClick={()=>onAction({type:data.demo?'directory':'projects'})}>
              <MapIcon/>{data.demo?'Abrir empreendimento':'Projetos e arquivos'}</button>:<>
              {!paths.length?<button className="mv-action primary" onClick={()=>{modeOf(emptyProjectView?'inspection':'project');pickSource('');}}>{emptyProjectView?'Ver trechos em Inspeção':'Ver todos os projetos'}</button>:<>
              <button className="mv-action primary" disabled={device.busy||pending} onClick={()=>start(gpsReady)}><Camera/>{device.busy?'Abrindo…':gpsReady?'Abrir câmera com GPS':'Abrir câmera'}</button>
              {gpsReady&&<button className="mv-action glass" disabled={device.busy||pending} onClick={()=>start(false)}>Abrir sem GPS</button>}
              </>}
              <button className="mv-action glass" disabled={pending||device.busy} onClick={()=>file.current.click()}><FileImage/>Usar foto do terreno</button>
            </>}
          </div>}
          {placing&&liveGps&&<VisionStation paths={paths} backdrop={backdrop} fix={device.fix} eyeHeight={options.eyeHeight} onApply={setSight} onClose={()=>place(false)}/>}
        </VisionCanvas>
        <input hidden type="file" aria-label="Foto do terreno" ref={file} onChange={photo} accept="image/jpeg,image/png,image/webp"/>
        <div className="mv-status" inert={placing||undefined}>
          <span><i/>{camera&&!editing?visible+' de '+paths.length+' no quadro':paths.length+(paths.length===1?' objeto':' objetos')}</span>
          {editing?<b>{controls.has(active)?'Toque em '+controls.get(active).name:available.length?'Confira o ajuste dos marcos':'Calibração opcional · Cadastre marcos para usar'}</b>:
            applied?<b>{method} · {fit?.checkMeters!=null?'Verificação '+num(fit.checkMeters)+' m':'Sem verificação independente'}</b>:
              fix?<b>{method} · {options.manual?'Azimute '+num(options.heading)+'°':heading===null?'Sem rumo':'Sensor '+Math.round(heading)+'°'}</b>:
                <b>{crs?.label||(metric?'Planta em metros':'Sem referência')}</b>}
          {liveGps&&!!paths.length&&<button className="mv-position" onClick={position}><MapIcon/>Posicionar na planta</button>}
          {liveGps&&gpsReady&&<button onClick={toggleGPS} aria-pressed={!!device.fix||device.locating}><LocateFixed/>{device.fix?'Parar GPS':device.locating?'Cancelar GPS':changeModeChoice?'GPS automático':'Ativar GPS'}</button>}
          {applied&&canTrack&&<button onClick={()=>apply(!rotating)}><Video/>{rotating?'Voltar ao quadro':'Ao vivo no mesmo ponto'}</button>}
        </div>
        {mode==='planning'&&<div className="mv-legend">
          {['Concluído','Pendente','Em atraso'].map((s,i)=><span key={s}><i style={{background:visionStatusColors[s]}}/>{['Concluído','Pendente ou sem serviço','Atraso ou bloqueio'][i]}</span>)}
        </div>}
      </div>
      {panel&&<div className="mv-drawer" ref={drawer}>
        {panel==='points'?<VisionControls data={data} onSave={onSave} onClose={()=>show(frame?'align':null)} onUse={p=>align(p.id)}/>:
          <section className="mv-stack">
            <div className="mv-title"><h2>{panels[panel]}</h2><button className="mv-icon" aria-label="Fechar painel" onClick={()=>show(null)}><X/></button></div>
            {panel==='align'&&<VisionAlignment controls={available} {...{pairs,frame,live,fit,error,active,choose,apply,canTrack}}
              change={setPairs} freeze={()=>pause()} catalog={()=>show('points')}/>}
            {panel==='detail'&&(selection?<Info {...{selection,data,onAction,log,allowed,camera}}/>:<p>Toque no terreno para consultar o projeto.</p>)}
            {panel==='layers'&&<>
              {mode==='planning'&&<label>Disciplina<select value={discipline} onChange={e=>{filter(e.target.value);setLayer('');hide([]);select(null);}}>
                <option>Todas</option>{[...new Set(data.sections.map(s=>s.discipline).filter(Boolean))].map(d=><option key={d}>{d}</option>)}
              </select></label>}
              {mode!=='guide'&&(layerNames.length>1||cadLayer)&&<label>Camada CAD<select aria-label="Camada CAD" value={cadLayer} onChange={e=>{setLayer(e.target.value);hide([]);select(null);}}>
                <option value="">Todas as camadas</option>
                {layerNames.map(name=><option key={name}>{name}</option>)}
              </select></label>}
              {slider('opacity','Opacidade',10,100,5,'%')}
              {mode!=='guide'&&<label className="mv-check"><input type="checkbox" checked={options.labels} onChange={()=>update({labels:!options.labels})}/>Nomes dos objetos</label>}
              {mode!=='guide'&&groups.map(g=><label key={g.key} className="mv-check"><input type="checkbox" checked={!hidden.includes(g.key)}
                onChange={e=>{hide(e.target.checked?hidden.filter(k=>k!==g.key):[...hidden,g.key]);select(null);}}/>
                <i style={{background:g.color}}/>{g.name}<b>{g.count}</b></label>)}
              {!groups.length&&<p>Não há objetos compatíveis com este modo e filtro na revisão atual.</p>}
              {frame&&<label className="mv-check"><input type="checkbox" checked={options.extend}
                onChange={()=>update({extend:!options.extend})}/>Estender 10 m além dos marcos</label>}
              {frame&&<small>Fora dos marcos a projeção é extrapolada e pode divergir mais do terreno.</small>}
            </>}
            {panel==='settings'&&<>
              <p>{orientation?(orientation.absolute?'Orientação do dispositivo':'Orientação relativa')+' · '+(heading===null?'Vertical':num(heading)+'°'):'Sem leitura dos sensores.'}</p>
              {orientation?.headingAccuracy!=null&&<small>Incerteza de rumo informada · ± {num(orientation.headingAccuracy)}°</small>}
              {slider('fov','Campo de visão horizontal',15,140,1,'°')}
              <small>Estimativa da lente. O recorte da câmera pode variar. Confira o alinhamento ao girar.</small>
              {!frame&&<>
                {slider('eyeHeight','Altura da lente ao solo',.4,3,.05,' m')}
                {slider('radius','Alcance do GPS na imagem',10,180,5,' m')}
                {!station&&<label className="mv-check"><input type="checkbox" checked={options.manual} onChange={()=>update({manual:!options.manual})}/>Orientação manual fixa</label>}
                {options.manual?<>{slider('heading','Azimute da quadrícula',0,359,1,'°')}{slider('pitch','Inclinação',-90,45,1,'°')}
                  <small>Mantenha o tablet nivelado e parado. O ângulo manual não acompanha giros.</small></>:
                  <>{slider('trim','Correção do rumo',-180,180,1,'°')}<small>Confira o norte em uma direção conhecida. Evite interferências magnéticas.</small></>}
                {!gpsReady&&<p>O GPS exige referência UTM válida. Confira a projeção na planta da obra.</p>}
              </>}
              <button className="mv-action" onClick={()=>{setStation(null);update({...defaults,fov:Math.round(live?.fov||65)});}}>Restaurar ajustes</button>
            </>}
          </section>}
      </div>}
    </div>
    {notice&&<div className="mv-alert" role="alert"><TriangleAlert/><span>{notice}</span><button className="mv-icon" onClick={()=>report('')} aria-label="Dispensar aviso"><X/></button></div>}
    <div className="mv-tools" inert={placing||undefined}>
      {action('layers','Camadas',Layers)}
      {action('points','Marcos',MapPin,()=>{manual();show(panel==='points'?null:'points');})}
      {action('align',liveGps?'Calibrar por marcos':'Calibrar',liveGps?Pause:Focus,()=>align(),!metric)}
      {action('settings','Orientação',Compass,undefined,!camera)}
      {action('save','Salvar imagem',Camera,exportView,pending||!visible||(!applied&&!fix))}
    </div>
    <div className="mv-caution">{mode==='underground'?'Redes em planta. Profundidade e existência não verificadas. Não use para escavar.':
      rotating?'Gire sem mudar de lugar. Se deslocar a câmera, recalibre.':
        options.extend&&frame?'Projeção extrapolada até 10 m. Confira no terreno.':
          fix&&fix.accuracy>10?'GPS com baixa precisão. Use marcos para conferir a posição.':
          options.manual&&fix?'Orientação fixa. Não acompanha giros. Mantenha o tablet na posição ajustada.':
          pinned?'Ponto aproximado em plano horizontal. Não use para locação ou escavação.':
          route?'Referência visual em plano horizontal. Não indica passagem segura ou local para escavar.':
          'Plano local estimado · Não use para locação topográfica.'}</div>
  </div>;
}
