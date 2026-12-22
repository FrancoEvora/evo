import test from 'node:test';
import assert from 'node:assert/strict';
import {visionLayers} from '../src/visionLayers.js';
import {manualPose,gpsMatrix} from '../src/visionPose.js';
import {preparePaths,projectFrame,inspectPoint,paintFrame} from '../src/visionFrame.js';
import {emptyProject} from '../src/model.js';

const fix={easting:700000,northing:8000000},eyeHeight=1.6,width=1280,height=720;
const camera=gpsMatrix({...fix,width,height,eyeHeight,pose:manualPose(0,0),fov:90});
const range={fix,radius:60,eyeHeight};
const at=(x,y)=>[fix.easting+x,fix.northing+y];
const pipe={id:'T',kind:'drenagem',points:[at(0,8),at(0,40)],color:'#48baff',diameterMeters:.6};
const view=(...items)=>projectFrame(preparePaths(items),camera,width,height,range);
const size=([x,y],[u,v])=>Math.hypot(u-x,v-y);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b);

test('a silhueta do tubo acompanha as tangentes do cilindro em perspectiva e independe do sentido do CAD',()=>{
  const [{surfaces:[[a,b,c,d]],lines:[line]}]=view(pipe).objects;
  // At zero pitch, the projected tangents of a northbound cylinder are
  // x = ± f * r / (distance * sqrt(1-r²/eyeHeight²)) from the optical axis.
  const r=.3,f=width/2;
  for(const [p,q,depth] of [[a,d,8],[b,c,40]]){
    near(size(p,q),2*f*r/(depth*Math.sqrt(1-r*r/eyeHeight**2)));
    near(p[0]+q[0],width);
    near(p[1],height/2+eyeHeight*f/depth);
  }
  const [end,start]=line;
  near(size(end,start),f*eyeHeight*(1/8-1/40));
  const reverse=view({...pipe,points:[...pipe.points].reverse()}).objects[0];
  for(const [i,v] of [b,a,d,c].entries())near(size(v,reverse.surfaces[0][i]),0);
  const [[p,,,q]]=view({...pipe,diameterMeters:.3}).objects[0].surfaces;
  assert.ok(size(p,q)<size(a,d));
});

test('o toque no corpo do tubo preserva o afastamento real até o eixo e dá acesso aos dispositivos',()=>{
  const frame=view(pipe);
  const picked=inspectPoint(frame,[658,480]);
  assert.equal(picked.item.id,pipe.id);
  assert.equal(picked.px,0);
  near(picked.offset,18*eyeHeight/120);
  near(picked.nearest[0],fix.easting);
  assert.ok(inspectPoint(frame,[680,480]).px>28);
  const marker={...pipe,marker:true,id:'PV',points:[at(0,8)]};
  assert.equal(inspectPoint(view(pipe,marker),[640,488]).item.id,'PV');
  const fills=[],ctx={beginPath(){},moveTo(){},lineTo(){},stroke(){},save(){},restore(){},
    clearRect(){},setLineDash(){},fill(){fills.push(this.fillStyle);},
    createLinearGradient:()=>assert.fail('a perspectiva requer iluminação cônica'),
    createConicGradient:(angle,x,y)=>{
      near(x,width/2);near(y,height/2);
      return {addColorStop(t){assert.ok(t>=0&&t<=1);}};
    }};
  paintFrame(ctx,frame,{tubes:true,labels:false});
  assert.equal(fills[0],pipe.color);
  assert.ok(fills.length>1);
});

test('cortes e limites de leitura não deslocam o eixo, nem criam diâmetro sem medida ou posição',()=>{
  const points=[at(0,-20),at(0,80)];
  const [object]=view({...pipe,points,diameterMeters:1.8}).objects;
  const [a,b,c,d]=object.surfaces[0];
  near(size(a,d),height*.15);
  near(object.lines[0][0][1],height);
  assert.ok(size(b,c)<size(a,d));
  const [[p,,,q]]=view({...pipe,diameterMeters:.001}).objects[0].surfaces;
  near(size(p,q),3);
  for(const diameterMeters of [0,-1,undefined,NaN,Infinity,eyeHeight*2])
    assert.equal(view({...pipe,diameterMeters}).objects[0].surfaces,undefined);
  assert.equal(projectFrame(preparePaths([pipe]),camera,width,height).objects[0].surfaces,undefined);
});

test('a borda do quadro corta o tubo inteiro quando a câmera está inclinada',()=>{
  const points=[at(-12,7),at(1,16)];
  const matrix=gpsMatrix({...fix,width,height,eyeHeight,pose:manualPose(0,-10,8),fov:65});
  const scene=projectFrame(preparePaths([{...pipe,points}]),matrix,width,height,range);
  const [obj]=scene.objects;
  near(obj.lines[0][0][0],0);
  const [[a,,,d]]=obj.surfaces;
  assert.ok(Math.max(a[0],d[0])<1e-4);
  assert.ok(Math.abs(a[1]-d[1])>10);
});

test('usa somente diâmetros métricos explícitos e consolida as bordas de um tubo anotado',()=>{
  const mapReference={coordinateMode:'meters',minX:700000,minY:8000000,scale:2,metersPerUnit:.5,ratio:1,crs:'SA-SIR-23S'};
  const cad=(id,properties,drainage,x=60)=>({id,layer:'Rede',name:id,properties,drainage,semantic:'drenagem',
    source:{objectId:id,sourceType:properties?'pipe':'drawing',fileId:'f',layer:'Rede'},points:[[x,740],[x,710]]});
  const pair={kind:'TUBO',pairId:'a',label:'T1',diameterMm:600,objectIds:['left','right']};
  const data={...emptyProject('Ensaio'),mapReference,cadDetails:[
    cad('A',{shape:'CircPipe',diameterMeters:.4}),cad('B',{shape:'ElliPipe',diameterMeters:.7}),
    cad('C',{shape:'CircPipe',diameterValue:250}),cad('D',null,{kind:'RAMAL',typical:{diameterMm:500}}),
    cad('E',null,{kind:'RAMAL',diameterMm:300}),cad('F',null,{kind:'TUBO',diameterMm:300,conflict:true}),
    cad('left',null,pair,65),cad('right',null,pair,66.2)]};
  const layers=visionLayers(data,'project',{pipeAxes:true});
  assert.equal(layers.length,7);
  assert.equal(layers.find(p=>p.pipe).diameterMeters,.6);
  for(const [key,d] of Object.entries({A:.4,B:undefined,C:undefined,D:undefined,E:.3,F:undefined}))
    assert.equal(layers.find(p=>p.id==='cad:'+key).diameterMeters,d);
  assert.ok(visionLayers(data).filter(p=>['cad:left','cad:right'].includes(p.id)).every(p=>!p.diameterMeters));
});
