import test from 'node:test';
import assert from 'node:assert/strict';
import {rearCamera,screenRotation} from '../src/visionDevice.js';
import {devicePose} from '../src/visionPose.js';

function camera(facingMode,label='',deviceId=''){
  const track={label,readyState:'live',getSettings:()=>({facingMode,deviceId}),
    stop(){this.readyState='ended';}};
  return {track,getVideoTracks:()=>[track],getTracks:()=>[track]};
}

test('a câmera traseira abre uma vez e sem pedir microfone',async()=>{
  const back=camera('environment');
  const requests=[];
  const result=await rearCamera({getUserMedia:async options=>{requests.push(options);return back;}},()=>false);
  assert.equal(result,back);
  assert.equal(requests.length,1);
  assert.equal(requests[0].audio,false);
  assert.equal(requests[0].video.facingMode.ideal,'environment');
  assert.equal(back.track.readyState,'live');
});

test('se o WebView escolher a frontal, libera a lente e tenta a traseira identificada',async()=>{
  for(const front of [camera('user'),camera(undefined,'Câmera frontal'),camera(undefined,'camera2 1, facing front')]){
    const back=camera('environment');
    let count=0;
    const devices={
      async getUserMedia(options){
        if(++count===1)return front;
        assert.equal(options.audio,false);
        assert.equal(options.video.deviceId.exact,'rear-id');
        return back;
      },
      async enumerateDevices(){
        assert.equal(front.track.readyState,'ended');
        return [{kind:'audioinput',deviceId:'audio',label:'Rear microphone'},
          {kind:'videoinput',deviceId:'rear-id',label:'Câmera traseira'}];
      }
    };
    assert.equal(await rearCamera(devices,()=>false),back);
    assert.equal(count,2);
  }
});

test('sem lista confiável de lentes exige a traseira e não mantém a frontal ligada',async()=>{
  const a=camera('user'),b=camera('user');
  let attempts=0;
  await assert.rejects(rearCamera({
    enumerateDevices:async()=>{throw Error();},
    async getUserMedia({video}){
      if(++attempts===1)return a;
      assert.equal(video.facingMode.exact,'environment');
      return b;
    }
  },()=>false),{name:'NotFoundError'});
  assert.equal(attempts,2);
  assert.equal(a.track.readyState,'ended');
  assert.equal(b.track.readyState,'ended');
});

test('permissão de câmera negada encerra a tentativa sem outro pedido',async()=>{
  let attempts=0;
  const devices={async getUserMedia(){attempts++;throw new DOMException('','NotAllowedError');}};
  await assert.rejects(rearCamera(devices,()=>false),{name:'NotAllowedError'});
  assert.equal(attempts,1);
});

test('saída durante uma permissão ou troca de lente descarta respostas atrasadas',async()=>{
  const back=camera('environment'),front=camera('user');
  let closed=false,attempts=0;
  const devices={
    async getUserMedia(){attempts++;return attempts===1?back:front;},
    async enumerateDevices(){closed=true;return [];}
  };
  const pending=rearCamera(devices,()=>closed);
  closed=true;
  assert.equal(await pending,null);
  assert.equal(back.track.readyState,'ended');
  closed=false;
  assert.equal(await rearCamera(devices,()=>closed),null);
  assert.equal(front.track.readyState,'ended');
  assert.equal(attempts,2);
});

test('os dois sentidos de paisagem preservam os eixos do vídeo traseiro',t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'window');
  t.after(()=>{if(original)Object.defineProperty(globalThis,'window',original);else delete globalThis.window;});
  for(const [alpha,gamma,angle] of [[90,-90,90],[270,90,-90]]){
    globalThis.window={orientation:angle};
    const modern=(angle+360)%360;
    assert.equal(screenRotation(),modern);
    globalThis.window.screen={orientation:{angle:modern}};
    const pose=devicePose({alpha,beta:0,gamma,absolute:true},screenRotation());
    assert.ok(pose.right[0]>.999&&pose.forward[1]>.999&&pose.up[2]>.999);
  }
});
