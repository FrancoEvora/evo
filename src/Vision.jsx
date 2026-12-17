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
import VisionCanvas,{canRotate} from './VisionCanvas.jsx';
import VisionAlignment from './VisionAlignment.jsx';
import VisionControls from './VisionControls.jsx';
import './vision.css';

const modes={project:'Projeto',inspection:'Inspeção',underground:'Subterrâneo',planning:'Planejamento'};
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

export default function Vision({data,onSave,onAction,context,dialogOpen}){
  const [notice,report]=useState(''),[mode,changeMode]=useState('project'),[panel,show]=useState(null);
  const [discipline,filter]=useState('Todas'),[hidden,hide]=useState([]),[options,configure]=useState(defaults);
  const [frame,freeze]=useState(null),[pairs,setPairs]=useState([]),[active,choose]=useState('');
  const [applied,accept]=useState(false),[rotating,track]=useState(false),[selection,select]=useState(null);
  const [pending,pendingSave]=useState(false);
  const file=useRef(),scene=useRef(),drawer=useRef(),mount=useRef(true);
  const device=useVisionDevice(data,report);
  const {live,fix,orientation,sensor}=device;
  const metric=metricPlan(data),crs=resolveCRS(data.mapReference),gpsReady=canLocate(data);
  const available=useMemo(()=>availableControls(data),[data]);
  const controls=useMemo(()=>new Map(available.map(p=>[p.id,p])),[available]);
  const geometry=useMemo(()=>visionLayers(data,mode,{discipline}),[data,mode,discipline]);
  const groups=useMemo(()=>{
    const byType=new Map();
    for(const item of geometry){
      const key=item.kind;
      if(!byType.has(key))byType.set(key,{key,name:item.kindLabel||item.layer||key,color:item.color,count:0});
      byType.get(key).count++;
    }
    return [...byType.values()];
  },[geometry]);
  const paths=useMemo(()=>preparePaths(geometry.filter(l=>!hidden.includes(l.kind))),[geometry,hidden]);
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
    accept(false);track(false);setPairs([]);choose('');select(null);
    configure(v=>({...v,extend:false}));
  }
  function discard(){
    if(pairs.length&&!window.confirm('Descartar a marcação desta imagem? Os marcos cadastrados continuarão na obra.'))return false;
    invalidate();freeze(null);report('');return true;
  }
  function leave(){
    if(pending||!discard())return;
    device.close();
    onAction({type:'map'});
  }
  useEffect(()=>{mount.current=true;return ()=>{mount.current=false;};},[]);
  useEffect(()=>{drawer.current?.scrollTo(0,0);},[panel]);
  useEffect(()=>{
    if(!mismatch)return;
    invalidate();show('align');report('Um marco usado no ajuste foi modificado. Confira os pontos novamente.');
  },[mismatch]);
  useEffect(()=>{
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
      if(e.key!=='Escape'||dialogOpen||document.querySelector('[role=dialog],dialog[open]'))return;
      if(panel)show(null);else leave();
    }
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  });

  function start(){
    if(!discard())return;
    show(null);device.open();
  }
  function setStill(canvas,anchor=null,session=null,selected=''){
    freeze({canvas,width:canvas.width,height:canvas.height,anchor,session,angle:screenRotation()});
    choose(selected||available[0]?.id||'');show('align');report('');
  }
  function pause(pointId=''){
    if(!live||!discard())return;
    try{
      const image=stillFrame(device.video.current);
      const pose=sensor.current;
      device.stopGps();
      setStill(image,pose&&performance.now()-pose.time<1000?pose:null,live.session,pointId);
    }catch(e){report(e.message);}
  }
  async function photo(e){
    const input=e.target.files[0];e.target.value='';
    if(!input||!discard())return;
    try{
      device.close();pendingSave(true);
      const canvas=await readStill(input);
      if(mount.current)setStill(canvas);
    }catch{report('Não foi possível ler a foto. Use JPG, PNG ou WebP de até 20 MB e 36 MP.');}
    finally{pendingSave(false);}
  }
  function modeOf(value){
    changeMode(value);hide([]);filter('Todas');select(null);
    if(panel==='detail')show(null);
  }
  function align(pointId=''){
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
    if(!result?.h){report('Para projetar, use o GPS com orientação ou calibre pelos marcos.');return;}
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
          opacity:options.opacity/100,labels:options.labels,focus:hit});
        picture=stillFrame(source);
        picture.getContext('2d').drawImage(traces,0,0,picture.width,picture.height);
      }
      select({...hit,geo,picture,method});show('detail');
    }catch(e){report(e.message);}
  }
  const method=frame?(rotating?'Marcos · giro fixo':'Marcos · quadro fixo'):('GPS ± '+num(fix?.accuracy)+' m'+(options.manual?' · rumo manual':''));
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
    if(!shot?.result.h||!shot.source||pending)return;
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
  const noData=!metric||!(data.roads?.length||data.lots?.length||data.cadDetails?.length||data.sections.some(s=>s.points?.length));
  const sourceName=frame&&!rotating?'Quadro fixo':live?'Ao vivo':'Em planta';
  return <div className="mv" inert={dialogOpen||undefined} data-vision="" aria-label="Manny Vision">
    <header className="mv-header">
      <button className="mv-icon" aria-label="Voltar à planta" onClick={leave}><ArrowLeft/></button>
      <div className="mv-brand"><img src="/icon.svg" alt=""/><span>Manny <b>Vision</b></span></div>
      <span className="mv-project">{data.name}</span>
      <div className="mv-source"><i className={live&&(!frame||rotating)?'on':''}/>{sourceName}</div>
      {(live||frame||device.busy)&&<button className="mv-icon" aria-label="Encerrar visualização" onClick={()=>{
        if(discard()){device.close();show(null);}
      }}><CameraOff/></button>}
    </header>
    <nav className="mv-modes" aria-label="Modo do Vision">{Object.entries(modes).map(([key,label])=>
      <button type="button" key={key} aria-pressed={mode===key} onClick={()=>modeOf(key)}>{label}</button>)}</nav>
    <div className={'mv-work'+(panel?' expanded':'')}>
      <div className="mv-body">
        <VisionCanvas {...{data,device,paths,frame,rotating,fit,pairs,active,editing,options,selection,scene}} onTap={tap}>
          {!camera&&<div className="mv-start">
            <div className="mv-emblem"><ScanLine/></div>
            <h2>{noData?'Prepare a planta da obra':'Veja o projeto no terreno'}</h2>
            <p>{noData?'Abra um empreendimento com desenho em metros. Use os marcos topográficos para uma área plana e o GPS se a projeção UTM estiver confirmada.':
              'Use a câmera com GPS para caminhar pela obra ou alinhe uma imagem com marcos topográficos.'}</p>
            {noData?<button className="mv-action primary" onClick={()=>onAction({type:data.demo?'directory':'projects'})}>
              <MapIcon/>{data.demo?'Abrir empreendimento':'Projetos e arquivos'}</button>:<>
              <button className="mv-action primary" disabled={device.busy||pending} onClick={start}><Camera/>{device.busy?'Abrindo…':'Abrir câmera'}</button>
              <button className="mv-action glass" disabled={pending||device.busy} onClick={()=>file.current.click()}><FileImage/>Usar foto do terreno</button>
            </>}
          </div>}
        </VisionCanvas>
        <input hidden type="file" aria-label="Foto do terreno" ref={file} onChange={photo} accept="image/jpeg,image/png,image/webp"/>
        <div className="mv-status">
          <span><i/>{paths.length} {paths.length===1?'objeto':'objetos'}</span>
          {editing?<b>{controls.has(active)?'Toque em '+controls.get(active).name:'Confira o ajuste dos marcos'}</b>:
            applied?<b>{method} · {fit?.checkMeters!=null?'Verificação '+num(fit.checkMeters)+' m':'Sem verificação independente'}</b>:
              fix?<b>{method} · {options.manual?'Azimute '+options.heading+'°':heading===null?'Sem rumo':'Sensor '+Math.round(heading)+'°'}</b>:
                <b>{crs?.label||(metric?'Planta em metros':'Sem referência')}</b>}
          {liveGps&&<button disabled={!gpsReady} onClick={device.gps} aria-pressed={!!fix||device.locating}><LocateFixed/>{fix?'Parar GPS':device.locating?'Cancelar GPS':'Ativar GPS'}</button>}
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
              {mode==='planning'&&<label>Disciplina<select value={discipline} onChange={e=>{filter(e.target.value);select(null);}}>
                <option>Todas</option>{[...new Set(data.sections.map(s=>s.discipline).filter(Boolean))].map(d=><option key={d}>{d}</option>)}
              </select></label>}
              {slider('opacity','Opacidade',10,100,5,'%')}
              <label className="mv-check"><input type="checkbox" checked={options.labels} onChange={()=>update({labels:!options.labels})}/>Nomes dos objetos</label>
              {groups.map(g=><label key={g.key} className="mv-check"><input type="checkbox" checked={!hidden.includes(g.key)}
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
                <label className="mv-check"><input type="checkbox" checked={options.manual} onChange={()=>update({manual:!options.manual})}/>Orientação manual fixa</label>
                {options.manual?<>{slider('heading','Azimute da quadrícula',0,359,1,'°')}{slider('pitch','Inclinação',-90,45,1,'°')}
                  <small>Mantenha o tablet nivelado e parado. O ângulo manual não acompanha giros.</small></>:
                  <>{slider('trim','Correção do rumo',-180,180,1,'°')}<small>Confira o norte em uma direção conhecida. Evite interferências magnéticas.</small></>}
                {!gpsReady&&<p>O GPS exige referência UTM válida. Confira a projeção na planta da obra.</p>}
              </>}
              <button className="mv-action" onClick={()=>update({...defaults,fov:Math.round(live?.fov||65)})}>Restaurar ajustes</button>
            </>}
          </section>}
      </div>}
    </div>
    {notice&&<div className="mv-alert" role="alert"><TriangleAlert/><span>{notice}</span><button className="mv-icon" onClick={()=>report('')} aria-label="Dispensar aviso"><X/></button></div>}
    <div className="mv-tools">
      {action('layers','Camadas',Layers)}
      {action('points','Marcos',MapPin)}
      {action('align',liveGps?'Congelar e calibrar':'Calibrar',liveGps?Pause:Focus,()=>align(),!metric)}
      {action('settings','Orientação',Compass,undefined,!camera)}
      {action('save','Salvar imagem',Camera,exportView,pending||(!applied&&!fix))}
    </div>
    <div className="mv-caution">{mode==='underground'?'Redes em planta. Profundidade e existência não verificadas. Não use para escavar.':
      rotating?'Gire sem mudar de lugar. Se deslocar a câmera, recalibre.':
        options.extend&&frame?'Projeção extrapolada até 10 m. Confira no terreno.':
          fix&&fix.accuracy>10?'GPS com baixa precisão. Use marcos para conferir a posição.':
          options.manual&&fix?'Orientação fixa. Não acompanha giros. Mantenha o tablet na posição ajustada.':
          'Plano local estimado · Não use para locação topográfica.'}</div>
  </div>;
}
