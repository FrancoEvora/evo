import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {gpsMatrix,gridOffset,manualPose,rotateCalibration} from './visionPose.js';
import {freshFix} from './geoRecords.js';
import {paintFrame,projectFrame,planView} from './visionFrame.js';
import {screenRotation} from './visionDevice.js';

export function canRotate(frame,live,pose){
  return !!(frame?.anchor&&pose&&live&&frame.session===live.session&&
    frame.anchor.source===pose.source&&frame.anchor.absolute===pose.absolute&&
    frame.angle===screenRotation()&&live.width===frame.width&&live.height===frame.height);
}
const previewSize={width:1100,height:740};

export default function VisionCanvas({data,device,paths,frame,rotating,fit,pairs,active,editing,options,selection,scene,onTap,children}){
  const holder=useRef(),overlay=useRef(),still=useRef(),lastTouch=useRef(null);
  const {live,video,fix,sensor}=device;
  const [area,resize]=useState({w:1,h:1});
  const [message,tell]=useState('');
  const snapshot=frame&&!rotating;
  const {width,height}=frame||live||previewSize;
  const factor=Math.min(area.w/width,area.h/height);
  const unit=Math.max(.32,1/factor);
  const correction=useMemo(()=>{
    if(!fix)return 0;
    const declination=Number(window.MannyAndroid?.visionDeclination?.(fix.latitude,fix.longitude)||0);
    return gridOffset(data,fix)+(Number.isFinite(declination)?declination:0);
  },[fix,data]);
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
    const moving=rotating||(!frame&&live&&fix&&!options.manual);
    function draw(){
      let pose=sensor.current;
      if(pose&&performance.now()-pose.time>3000)pose=null;
      const gpsOk=freshFix(fix);
      if(previous&&previous.pose===pose&&previous.gpsOk===gpsOk)return;
      previous={pose,gpsOk};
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
        }else if(!gpsOk)notice='Ative o GPS ou calibre com pontos de controle.';
        else if(!options.manual&&(!pose?.absolute||(pose.source==='native'&&pose.accuracy===0)))
          notice='Sem rumo absoluto confiável. Use marcos ou ajuste manual em Orientação.';
        else{
          matrix=gpsMatrix({width,height,fov:options.fov,eyeHeight:options.eyeHeight,
            easting:fix.easting,northing:fix.northing,
            pose:options.manual?manualPose(options.heading,options.pitch):pose,
            headingOffset:options.manual?0:correction+options.trim});
          range={fix,radius:options.radius};
        }
        const result=matrix?projectFrame(paths,matrix,width,height,range):{objects:[],width,height};
        if(!result.objects.length&&matrix&&!editing)
          notice=paths.length?'Nenhum traçado visível neste enquadramento.':'Sem geometria visível. Confira o modo e as camadas.';
        scene.current={result,canvas:overlay.current,source:snapshot?frame.canvas:video.current};
        paintFrame(ctx,result,{unit,opacity:options.opacity/100,labels:options.labels&&!editing,
          focus:selection,pairs:editing?pairs:[],active,hull:editing?fit?.hull:null});
      }catch(e){
        scene.current=null;ctx.clearRect(0,0,width,height);
        notice=e.message;
      }
      tell(notice);
    }
    function loop(now){
      if(now-last>40){draw();last=now;}
      animation=requestAnimationFrame(loop);
    }
    draw();if(moving)animation=requestAnimationFrame(loop);
    return ()=>{cancelAnimationFrame(animation);scene.current=null;};
  },[width,height,live,frame,paths,options,selection,editing,active,pairs,rotating,fix,fit,unit,correction,snapshot,sensor,video,scene]);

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
    {message&&<div className="mv-toast" role="status">{message}</div>}
    {children}
  </div>;
}
