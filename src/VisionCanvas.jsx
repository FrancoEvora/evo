import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {gpsMatrix,gridOffset,manualPose,rotateCalibration} from './visionPose.js';
import {guideText,hasNorth,nearestPath} from './visionGuide.js';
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

export default function VisionCanvas({data,device,paths,route,mode,placing,frame,rotating,fit,pairs,active,editing,options,selection,scene,onTap,children,station,gpsReady,emptyText,onVisible}){
  const holder=useRef(),overlay=useRef(),still=useRef(),lastTouch=useRef(null);
  const {live,video,sensor,locating}=device;
  const fix=station||device.fix;
  const point=route?.item.pointTarget;
  const nearest=useMemo(()=>nearestPath(point?[route.item]:paths,fix),[paths,fix,route,point]);
  const [area,resize]=useState({w:1,h:1});
  const [message,tell]=useState('');
  const snapshot=frame&&!rotating;
  const {width,height}=frame||live||previewSize;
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
    const moving=rotating||(!frame&&live&&fix&&(!options.manual||!station));
    function draw(){
      let pose=sensor.current;
      if(pose&&performance.now()-pose.time>3000)pose=null;
      const gpsOk=!!station||freshFix(fix);
      const issue=route&&fix&&!frame&&navigationQuality(fix,pose,{manual:options.manual});
      if(previous&&previous.pose===pose&&previous.gpsOk===gpsOk&&previous.issue===issue)return;
      previous={pose,gpsOk,issue};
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
          notice='A incerteza do GPS cobre o destino. Confira pelos marcos topográficos.';
        else if(issue)notice='Projeção pausada. Aguarde os sensores ou use Posicionar na planta.';
        else if(!gpsOk)notice=locating?'Buscando a posição do tablet…':gpsReady?
          'Sem posição. Ative o GPS ou marque sua posição na planta.':
          'Planta sem referência UTM válida. Marque sua posição na planta ou use marcos.';
        else if(!options.manual&&!hasNorth(pose))
          notice='GPS localizado, sem rumo confiável. Marque a direção na planta ou use marcos.';
        else{
          matrix=gpsMatrix({width,height,fov:options.fov,eyeHeight:options.eyeHeight,
            easting:fix.easting,northing:fix.northing,
            pose:options.manual?manualPose(options.heading,options.pitch):pose,
            headingOffset:options.manual?0:correction+options.trim});
          range={fix,radius:options.radius};
        }
        const result=matrix?projectFrame(paths,matrix,width,height,range):{objects:[],width,height};
        if(!editing&&!paths.length)notice=emptyText;
        else if(point&&matrix&&!editing&&!isPlan&&!result.objects.some(o=>o.item.id===route.item.id)){
          notice=frame?'Destino fora do enquadramento ou da área calibrada. Confira os marcos.':
            pointHint(nearest,pose,options,correction+options.trim);
        }else if(!result.objects.length&&matrix&&!editing&&!isPlan){
          if(frame)notice='Nenhum traçado no quadro calibrado. Confira os marcos e as camadas.';
          else if(route)notice=nearest?.distance>options.radius?
            'Traçado além do alcance de '+options.radius+' m. Consulte a planta.':
            options.manual?'Fora do quadro. Confira a posição e ajuste o azimute em Orientação.':
            'Fora do quadro. Aponte a câmera para o terreno na direção da seta.';
          else if(options.manual)notice=nearest?.distance>options.radius?
            'Traçado a '+Math.round(nearest.distance)+' m. Ajuste o alcance em Orientação.':
            'Fora do quadro. Marque a direção de um traçado na planta ou ajuste o azimute.';
          else notice=guideText(nearest,pose,correction+options.trim,options.radius);
        }
        scene.current={result,canvas:overlay.current,source:snapshot?frame.canvas:video.current};
        paintFrame(ctx,result,{unit,opacity:options.opacity/100,labels:options.labels&&!editing&&(!route||!!point&&mode!=='guide'),showDestination:!editing,
          focus:selection,pairs:editing?pairs:[],active,hull:editing?fit?.hull:null});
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
    draw();if(moving)animation=requestAnimationFrame(loop);
    return ()=>{cancelAnimationFrame(animation);scene.current=null;};
  },[width,height,live,frame,paths,route,mode,point,options,selection,editing,active,pairs,rotating,fix,fit,unit,correction,snapshot,sensor,video,scene,station,nearest,gpsReady,emptyText,onVisible,locating]);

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
    {route&&live&&!frame&&!placing&&<GuideHUD {...{route,fix}} pose={device.orientation} manual={options.manual}
      heading={options.heading} correction={correction+options.trim}/>}
    {station&&<span className="mv-aim" aria-hidden="true">+</span>}
    {message&&<div className="mv-toast" role="status">{message}</div>}
    {children}
  </div>;
}
