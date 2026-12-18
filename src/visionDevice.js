import {useCallback,useEffect,useRef,useState} from 'react';
import {watchLocation} from './geoRecords.js';
import {sensorRank} from './visionGuide.js';
import {devicePose} from './visionPose.js';

export function screenRotation(){
  return window.screen?.orientation?.angle??window.orientation??0;
}
function readFov(width,height){
  const estimate=Number(window.MannyAndroid?.visionFov?.(width,height));
  if(estimate>15&&estimate<140)return estimate;
  return width>=height?65:2*Math.atan(Math.tan(65*Math.PI/360)*width/height)*180/Math.PI;
}

export function useVisionDevice(data,report){
  const video=useRef(null),stream=useRef(null),sensor=useRef(null),watch=useRef(null),sequence=useRef(0);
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
    stopGps();
    window.MannyAndroid?.visionSensors?.(false);
    sensor.current=null;
    stream.current?.getTracks().forEach(track=>{track.onended=null;track.stop();});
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

  useEffect(()=>{
    if(!live)return;
    let last=0;
    function update(value,source){
      const time=performance.now(),prev=sensor.current;
      if(!value||!stream.current)return;
      const next={...value,source,time};
      if(prev&&time-prev.time<1500&&sensorRank(prev)>sensorRank(next))return;
      sensor.current=next;
      if(!prev||time-last>350){orient(sensor.current);last=time;}
    }
    const native=e=>update(e.detail,'native');
    const web=e=>update(devicePose(e,screenRotation()),'web');
    window.addEventListener('manny-orientation',native);
    window.addEventListener('deviceorientationabsolute',web);
    window.addEventListener('deviceorientation',web);
    window.MannyAndroid?.visionSensors?.(true);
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
      window.MannyAndroid?.visionSensors?.(false);
    };
  },[live]);

  async function open(withGPS=false){
    if(!navigator.mediaDevices?.getUserMedia){
      report('A câmera requer o app atualizado ou um navegador com HTTPS. Você também pode abrir uma foto.');return;
    }
    close();
    const session=sequence.current;
    setBusy(true);report('');
    const cancel=()=>sequence.current!==session||!video.current;
    try{
      if(typeof window.DeviceOrientationEvent?.requestPermission==='function'){
        try{await window.DeviceOrientationEvent.requestPermission();}catch{/* Fixed frame still works. */}
      }
      if(cancel())return;
      const media=await navigator.mediaDevices.getUserMedia({
        video:{facingMode:{ideal:'environment'},width:{ideal:1280},height:{ideal:720},frameRate:{ideal:30}},
        audio:false
      });
      if(cancel()){media.getTracks().forEach(t=>t.stop());return;}
      stream.current=media;
      const track=media.getVideoTracks()[0],element=video.current;
      if(track?.getSettings?.().facingMode==='user'){
        close();report('A câmera frontal está ativa. Selecione a câmera traseira ou abra uma foto.');return;
      }
      track.onended=()=>{if(!cancel()){close();report('A câmera foi interrompida. Abra novamente para continuar.');}};
      element.srcObject=media;
      await element.play();
      if(cancel())return;
      function dimensions(){
        const width=element.videoWidth,height=element.videoHeight;
        if(!width||!height||cancel())return;
        setLive(v=>v&&v.width===width&&v.height===height?v:
          {width,height,session,fov:readFov(width,height)});
      }
      element.onresize=dimensions;dimensions();
      // Request location only after video permission has settled on Android.
      if(withGPS&&!cancel())gps();
      setBusy(false);
    }catch(e){
      if(cancel())return;
      close();
      report(e.name==='NotAllowedError'?'Autorize a câmera nas configurações e tente novamente.':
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
