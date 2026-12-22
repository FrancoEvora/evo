import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {fixedView} from './visionAnchor.js';
import {alignedPose} from './visionAim.js';
import {gpsMatrix,gridOffset,manualPose,rotateCalibration} from './visionPose.js';
import {guideText,nearestPath} from './visionGuide.js';
import {inGPSMargin,pointHint} from './visionPoint.js';
import {freshFix} from './geoRecords.js';
import {paintFrame,projectFrame,planView} from './visionFrame.js';
import {GuideHUD} from './VisionGuide.jsx';
import {navigationQuality,paintRibbon} from './visionNavigation.js';
import {screenRotation} from './visionDevice.js';

export function canRotate(frame,live,pose){
  return !!(frame?.anchor&&pose&&live&&frame.session===live.session&&
    frame.anchor.source===pose.source&&frame.anchor.absolute===pose.absolute&&
    frame.angle===screenRotation()&&live.width===frame.width&&live.height===frame.height);
}
const previewSize={width:1100,height:740};

export default function VisionCanvas({data,device,paths,route,surroundings,mode,placing,frame,rotating,fit,pairs,active,editing,options,selection,scene,onTap,children,station,gpsReady,emptyText,onVisible,trial=false}){
  const holder=useRef(),overlay=useRef(),still=useRef(),lastTouch=useRef(null);
  const {live,video,sensor,locating}=device;
  // Preserve reported GPS uncertainty in the HUD and proximity checks.
  // This projected observation is local to the renderer.
  const fix=useMemo(()=>station?.sample?{source:'gps',timestamp:station.sample.timestamp,
    accuracy:station.sample.accuracy,easting:station.easting,northing:station.northing}:station||device.fix,
    [station,device.fix]);
  const point=route?.item.pointTarget;
  const nearest=useMemo(()=>nearestPath(point?[route.item]:paths,fix),[paths,fix,route,point]);
  // Cull distant objects once per position instead of scanning an entire
  // multi-discipline drawing for each frame on the tablet.
  const [local,nearby]=useMemo(()=>{
    if(frame||!live||!fix)return [paths,[]];
    const {easting:x,northing:y}=fix,r=options.radius;
    const near=({bounds:[l,b,h,t]})=>x+r>=l&&x-r<=h&&y+r>=b&&y-r<=t;
    return [paths.filter(near),surroundings.filter(near)];
  },[frame,live,fix,paths,surroundings,options.radius]);
  const [area,resize]=useState({w:1,h:1});
  const [message,tell]=useState('');
  const relative=station?.anchor;
  const adjusted=relative?alignedPose(station,device.orientation,screenRotation(),live?.session):device.orientation;
  const snapshot=frame&&!rotating;
  const {width,height}=frame||live||previewSize;
  // A fixed physical viewpoint is required. Never reuse a reference
  // across GPS tracking, recalibration, rotation or a camera restart.
  const stabilize=useMemo(()=>station?.anchor&&!station.origin&&live&&!frame?
    fixedView(width,height,options.fov):null,[station,live,frame,width,height,options.fov]);
  const factor=Math.min(area.w/width,area.h/height);
  const unit=Math.max(.32,1/factor);
  const correction=useMemo(()=>{
    if(!fix||station)return 0;
    const declination=Number(window.MannyAndroid?.visionDeclination?.(fix.latitude,fix.longitude)||0);
    return gridOffset(data,fix)+(Number.isFinite(declination)?declination:0);
  },[fix,data,station]);
  useLayoutEffect(()=>{
    const node=holder.current;
    const measure=()=>resize({w:Math.max(1,node.clientWidth),h:Math.max(1,node.clientHeight)});
    measure();
    const watcher=new ResizeObserver(measure);
    watcher.observe(node);return ()=>watcher.disconnect();
  },[]);
  useLayoutEffect(()=>{
    if(snapshot)still.current.getContext('2d').drawImage(frame.canvas,0,0,width,height);
  },[frame,snapshot,width,height]);

  useLayoutEffect(()=>{
    const ctx=overlay.current.getContext('2d');
    let animation,last=-Infinity,previous;
    const isPlan=!frame&&!live;
    const plan=isPlan&&planView(paths,width,height);
    const moving=rotating||relative||(!frame&&live&&fix&&(!options.manual||!station));
    function draw(){
      let pose=sensor.current;
      if(pose&&performance.now()-pose.time>3000)pose=null;
      if(placing){scene.current=null;ctx.clearRect(0,0,width,height);onVisible(0);tell('');return;}
      const gpsOk=station?!station.sample||!navigationQuality(station.sample,null,{manual:true}):freshFix(fix);
      const issue=fix&&!frame&&navigationQuality(fix,pose,{manual:options.manual});
      const sight=relative&&alignedPose(station,pose,screenRotation(),live?.session);
      if(previous&&previous.pose===pose&&previous.aligned===!!sight&&previous.gpsOk===gpsOk&&previous.issue===issue)return;
      previous={pose,gpsOk,issue,aligned:!!sight};
      let matrix=null,range=null,notice='';
      try{
        if(isPlan)matrix=plan;
        else if(frame){
          if(fit){
            if(rotating&&!canRotate(frame,live,pose))notice='Giro indisponível. Volte ao quadro de referência.';
            else{
              matrix=rotating?rotateCalibration({matrix:fit.matrix,anchor:frame.anchor,pose,width,height,fov:options.fov}):fit.matrix;
              range={hull:fit.hull,margin:options.extend?10:0};
            }
          }else if(!editing)notice='Calibre esta imagem com os marcos do levantamento.';
        }else if(gpsOk&&inGPSMargin(route,fix,nearest?.distance)&&!navigationQuality(fix,null,{manual:true}))
          notice='Você está dentro da margem do GPS. Alinhe pela planta usando uma referência visível.';
        else if(relative&&!sight)notice='O giro foi interrompido. Toque em Reposicionar para alinhar de novo.';
        else if(issue)notice=issue==='Sem rumo confiável'?
          'Sem leitura confiável da bússola. Toque em Alinhar pela planta.':issue+'. Aguarde o GPS ou alinhe pela planta.';
        else if(!gpsOk)notice=locating?'Buscando a posição do tablet…':gpsReady?
          'Toque em Alinhar pela planta para indicar onde você está.':
          'Planta sem referência UTM válida. Marque sua posição na planta ou use marcos.';
        else{
          matrix=gpsMatrix({width,height,fov:options.fov,eyeHeight:options.eyeHeight,
            easting:fix.easting,northing:fix.northing,
            pose:sight||(options.manual?manualPose(options.heading,options.pitch):pose),
            headingOffset:options.manual?0:correction+options.trim});
          if(stabilize)matrix=stabilize(matrix,video.current,pose,performance.now());
          range={fix,radius:options.radius,eyeHeight:options.eyeHeight};
        }
        const result=matrix?projectFrame(local,matrix,width,height,range):{objects:[],width,height};
        if(!editing&&!paths.length)notice=emptyText;
        else if(point&&matrix&&!editing&&!isPlan&&!result.objects.some(o=>o.item.id===route.item.id)){
          notice=frame?'Destino fora do enquadramento ou da área calibrada. Confira os marcos.':
            pointHint(nearest,sight||pose,relative?{...options,manual:false}:options,station?0:correction+options.trim);
        }else if(!result.objects.length&&matrix&&!editing&&!isPlan){
          if(frame)notice='Nenhum traçado no quadro calibrado. Confira os marcos e as camadas.';
          else if(route)notice=nearest?.distance>options.radius?
            'O traçado está além dos '+options.radius+' m de alcance. Toque em Ver na planta.':
            station?.sample?'Gire o tablet na direção da seta. Confira o GPS.':
            relative?'Gire o tablet na direção da seta, sem sair do lugar.':options.manual?'Vista fixa. Toque em Reposicionar para escolher outra direção.':
            'Fora do quadro. Aponte a câmera para o terreno na direção da seta.';
          else if(relative)notice=guideText(nearest,sight,0,options.radius);
          else if(options.manual)notice=nearest?.distance>options.radius?
            'Traçado a '+Math.round(nearest.distance)+' m. Ajuste o alcance em Orientação.':
            'Fora do quadro. Alinhe a câmera com uma referência visível na planta.';
          else notice=guideText(nearest,pose,correction+options.trim,options.radius);
        }
        if(matrix&&nearby.length&&result.objects.length&&!editing&&!isPlan&&!frame){
          // Show context only in a valid projection. A neighbouring item is
          // never a substitute for the selected destination in the HUD.
          const background=projectFrame(nearby,matrix,width,height,range);
          result.objects.unshift(...background.objects);
        }
        scene.current={result,canvas:overlay.current,source:snapshot?frame.canvas:video.current};
        paintFrame(ctx,result,{unit,opacity:options.opacity/100,labels:options.labels&&!editing&&(!route||!!point&&mode!=='guide'),showDestination:!editing,
          tubes:!isPlan&&!editing,focus:selection,pairs:editing?pairs:[],active,hull:editing?fit?.hull:null});
        if(route&&!editing&&!isPlan)paintRibbon(ctx,route,result,options.opacity/100);
      }catch(e){
        scene.current=null;ctx.clearRect(0,0,width,height);
        notice=e.message;
      }
      onVisible(scene.current?.result.objects.length||0);
      tell(notice);
    }
    function loop(now){
      if(now-last>40){draw();last=now;}
      animation=requestAnimationFrame(loop);
    }
    draw();if(moving&&!placing)animation=requestAnimationFrame(loop);
    return ()=>{cancelAnimationFrame(animation);scene.current=null;};
  },[width,height,live,frame,paths,local,nearby,relative,placing,route,mode,point,options,selection,editing,active,pairs,rotating,fix,fit,unit,correction,snapshot,sensor,video,scene,station,nearest,gpsReady,emptyText,onVisible,locating,stabilize]);

  function touch(e){
    const down=lastTouch.current;
    lastTouch.current=null;
    if(!down||e.pointerId!==down.id||Math.hypot(down.x-e.clientX,down.y-e.clientY)>12)return;
    const r=overlay.current.getBoundingClientRect();
    const x=(e.clientX-r.left)*width/r.width,y=(e.clientY-r.top)*height/r.height;
    if(x>=0&&x<=width&&y>=0&&y<=height)onTap([x,y],scene.current?.result);
  }
  return <div ref={holder} className={'mv-stage'+(!live&&!frame?' mv-map':'')}>
    <div className="mv-picture" style={{width:factor*width,height:factor*height}}>
      <video ref={video} playsInline muted autoPlay className={snapshot||!live?'mv-inactive':''}/>
      <canvas ref={still} width={width} height={height} hidden={!snapshot}/>
      <canvas ref={overlay} width={width} height={height} aria-label="Projeção do projeto"
        className="mv-traces" onPointerDown={e=>{lastTouch.current={id:e.pointerId,x:e.clientX,y:e.clientY};}}
        onPointerCancel={()=>{lastTouch.current=null;}} onPointerUp={touch}/>
    </div>
    {route&&live&&!frame&&!placing&&(!relative||adjusted)&&<GuideHUD {...{route,fix}} pose={adjusted} manual={options.manual&&!relative}
      heading={options.heading} correction={station?0:correction+options.trim}/>}
    {station&&!placing&&!trial&&<span className="mv-aim" aria-hidden="true">+</span>}
    {message&&!trial&&<div className="mv-toast" role="status">{message}</div>}
    {children}
  </div>;
}
