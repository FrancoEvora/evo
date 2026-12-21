import {useCallback,useEffect,useRef,useState} from 'react';
import {watchLocation} from './geoRecords.js';
import {sensorRank} from './visionGuide.js';
import {devicePose} from './visionPose.js';

export function screenRotation(){
  const angle=window.screen?.orientation?.angle??window.orientation;
  return Number.isFinite(angle)?(angle%360+360)%360:0;
}
function readFov(width,height){
  try{
    const estimate=Number(window.MannyAndroid?.visionFov?.(width,height));
    if(estimate>15&&estimate<140)return estimate;
  }catch{/* A missing camera characteristic should not stop the video. */}
  return width>=height?65:2*Math.atan(Math.tan(65*Math.PI/360)*width/height)*180/Math.PI;
}

function sensors(enable){
  try{window.MannyAndroid?.visionSensors?.(enable);}catch{/* Browser events remain available. */}
}

function release(media){
  media?.getTracks().forEach(track=>{track.onended=null;track.stop();});
}

// Some WebViews honor the resolution hint before facingMode. Never attach
// a known selfie camera to the viewfinder, even briefly. Device labels may
// only become available after the first permission grant.
export async function rearCamera(devices,cancelled){
  const request=constraints=>devices.getUserMedia({audio:false,video:{
    ...constraints,width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}
  }});
  let constraints={facingMode:{ideal:'environment'}};
  for(let attempt=0;attempt<2;attempt++){
    const media=await request(constraints);
    if(cancelled()){release(media);return null;}
    const track=media.getVideoTracks()[0];
    if(!track||track.readyState==='ended'){release(media);throw Error('Camera unavailable');}
    const settings=track.getSettings?.()||{};
    if(settings.facingMode!=='user'&&(settings.facingMode||!/\b(front|frontal|selfie)\b/i.test(track.label)))return media;
    release(media);
    if(attempt)break;
    let cameras;
    try{cameras=await devices.enumerateDevices?.();}catch{/* Try a mandatory facingMode instead. */}
    if(cancelled())return null;
    const rear=cameras?.find(c=>c.kind==='videoinput'&&c.deviceId&&c.deviceId!==settings.deviceId&&
      /\b(back|rear|environment|traseira)\b/i.test(c.label));
    constraints=rear?{deviceId:{exact:rear.deviceId}}:{facingMode:{exact:'environment'}};
  }
  throw new DOMException('Rear camera unavailable','NotFoundError');
}

export function useVisionDevice(data,report){
  const video=useRef(null),stream=useRef(null),sensor=useRef(null),watch=useRef(null),sequence=useRef(0);
  const opening=useRef(null);
  const [live,setLive]=useState(null),[busy,setBusy]=useState(false),[fix,setFix]=useState(null);
  const [locating,setLocating]=useState(false),[orientation,orient]=useState(null);
  const stopGps=useCallback(()=>{
    watch.current?.();watch.current=null;setFix(null);setLocating(false);
  },[]);
  function gps(){
    if(watch.current){stopGps();return;}
    setLocating(true);report('');
    try{
      watch.current=watchLocation(data,p=>{setLocating(false);setFix(p);},e=>{
        stopGps();report(e.message);
      });
    }catch(e){stopGps();report(e.message);}
  }

  const close=useCallback(()=>{
    sequence.current++;
    clearTimeout(opening.current);opening.current=null;
    stopGps();
    sensor.current=null;
    release(stream.current);
    stream.current=null;
    if(video.current){video.current.onresize=null;video.current.srcObject=null;}
    setLive(null);setBusy(false);orient(null);
  },[stopGps]);

  useEffect(()=>{
    const stop=()=>{
      const active=stream.current!=null;
      close();
      if(active)report('Câmera e sensores pausados. Reabra a câmera e confira a posição.');
    };
    const visibility=()=>{if(document.hidden)stop();};
    window.addEventListener('manny-background',stop);
    window.addEventListener('pagehide',stop);
    document.addEventListener('visibilitychange',visibility);
    return ()=>{
      window.removeEventListener('manny-background',stop);
      window.removeEventListener('pagehide',stop);
      document.removeEventListener('visibilitychange',visibility);
      close();
    };
  },[close,report]);

  const sessionId=live?.session;
  useEffect(()=>{
    if(sessionId==null)return;
    let last=0;
    function update(value,source){
      const time=performance.now(),prev=sensor.current;
      if(!value||!stream.current||sessionId!==sequence.current)return;
      const next={...value,source,time};
      // An unreliable update from the active compass must invalidate the old
      // heading immediately. A relative web sample is a separate sensor.
      const same=prev?.source===source&&(source==='native'||prev.absolute===next.absolute);
      if(prev&&!same&&time-prev.time<1500&&sensorRank(prev)>sensorRank(next))return;
      sensor.current=next;
      if(!prev||sensorRank(prev)!==sensorRank(next)||time-last>350){orient(next);last=time;}
    }
    const native=e=>update(e.detail,'native');
    const web=e=>update(devicePose(e,screenRotation()),'web');
    window.addEventListener('manny-orientation',native);
    window.addEventListener('deviceorientationabsolute',web);
    window.addEventListener('deviceorientation',web);
    sensors(true);
    const check=setInterval(()=>{
      if(sensor.current&&performance.now()-sensor.current.time>3000){
        sensor.current=null;orient(null);
      }
    },500);
    return ()=>{
      clearInterval(check);
      window.removeEventListener('manny-orientation',native);
      window.removeEventListener('deviceorientationabsolute',web);
      window.removeEventListener('deviceorientation',web);
      sensors(false);
    };
  },[sessionId]);

  async function open(withGPS=false){
    if(!navigator.mediaDevices?.getUserMedia){
      report('A câmera requer o app atualizado ou um navegador com HTTPS. Você também pode abrir uma foto.');return;
    }
    close();
    const session=sequence.current;
    setBusy(true);report('');
    const cancel=()=>sequence.current!==session||!video.current;
    function deadline(ms,message){
      clearTimeout(opening.current);
      opening.current=setTimeout(()=>{if(!cancel()){close();report(message);}},ms);
    }
    try{
      deadline(30000,'A câmera não abriu. Confira a permissão da câmera e tente novamente.');
      if(typeof window.DeviceOrientationEvent?.requestPermission==='function'){
        try{await window.DeviceOrientationEvent.requestPermission();}catch{/* Fixed frame still works. */}
      }
      if(cancel())return;
      const media=await rearCamera(navigator.mediaDevices,cancel);
      if(cancel()){release(media);return;}
      stream.current=media;
      const track=media.getVideoTracks()[0],element=video.current;
      track.onended=()=>{if(!cancel()){close();report('A câmera foi interrompida. Abra novamente para continuar.');}};
      deadline(10000,'A câmera abriu sem imagem. Feche outros aplicativos que usam a câmera e tente novamente.');
      element.srcObject=media;
      await element.play();
      if(cancel())return;
      let started=false;
      function dimensions(){
        const width=element.videoWidth,height=element.videoHeight;
        if(!width||!height||cancel())return;
        setLive(v=>v&&v.width===width&&v.height===height?v:
          {width,height,session,fov:readFov(width,height)});
        if(started)return;
        started=true;
        clearTimeout(opening.current);opening.current=null;
        setBusy(false);
        // Request location only after video permission has settled on Android.
        if(withGPS)gps();
      }
      element.onresize=dimensions;dimensions();
    }catch(e){
      if(cancel())return;
      close();
      report(e.name==='NotAllowedError'?(window.MannyAndroid?
        'Nas configurações do Android, abra Aplicativos → Manny Obras Campo → Permissões e autorize a câmera.':
        'Autorize a câmera nas permissões do site e tente novamente.'):
        e.name==='NotFoundError'||e.name==='OverconstrainedError'?'Câmera traseira indisponível. Confira a seleção da câmera ou abra uma foto.':
        'Não foi possível abrir a câmera traseira. Feche outros aplicativos que usam a câmera ou abra uma foto.');
    }
  }
  return {video,live,busy,open,close,sensor,orientation,gps,fix,locating,stopGps};
}

export function stillFrame(source){
  const width=source.videoWidth||source.naturalWidth||source.width;
  const height=source.videoHeight||source.naturalHeight||source.height;
  if(!width||!height||width*height>36000000)throw Error('A imagem está indisponível ou é grande demais. Use até 36 MP.');
  const factor=Math.min(1,2560/Math.max(width,height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.round(width*factor);canvas.height=Math.round(height*factor);
  canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
  return canvas;
}

export async function readStill(file){
  if(!file||file.size>20000000||!/^image\/(jpeg|webp|png)$/i.test(file.type))
    throw Error('Abra uma foto JPG, PNG ou WebP de até 20 MB.');
  const url=URL.createObjectURL(file);
  try{
    const image=new Image();
    image.src=url;
    await image.decode();
    return stillFrame(image);
  }finally{URL.revokeObjectURL(url);}
}

export async function visionPhoto(source,overlay,caption,timestamp=Date.now()){
  const canvas=stillFrame(source),{width,height}=canvas;
  const ctx=canvas.getContext('2d'),unit=Math.max(1,width/1000);
  if(overlay)ctx.drawImage(overlay,0,0,width,height);
  ctx.fillStyle='rgba(4,21,33,0.9)';
  ctx.fillRect(0,height-58*unit,width,58*unit);
  ctx.fillStyle='#a4ffe0';ctx.font='bold '+(16*unit)+'px sans-serif';
  ctx.fillText('Manny Vision  •  '+caption,14*unit,height-34*unit,width-28*unit);
  ctx.fillStyle='white';ctx.font=(13*unit)+'px sans-serif';
  ctx.fillText('Sobreposição estimada no plano do terreno  •  Sem valor topográfico  •  '+new Date(timestamp).toLocaleString('pt-BR'),14*unit,height-12*unit,width-28*unit);
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.91));
  if(!blob)throw Error('Falha ao gerar imagem.');
  return new File([blob],'Manny-Vision-'+Date.now()+'.jpg',{type:'image/jpeg'});
}
