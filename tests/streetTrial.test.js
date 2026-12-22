import test from 'node:test';
import assert from 'node:assert/strict';
import {createStreetTrial} from '../scripts/streetTrialProject.js';
import {unprojectGPS} from '../src/geoReference.js';
import {gpsMatrix,manualPose} from '../src/visionPose.js';
import {projectFrame} from '../src/visionFrame.js';
import {trialEnabled,trialScene,trialLocation,trialHeading,trialAim,virtualObserver} from '../src/streetTrial.js';

// An invented eastbound road, centred on a UTM central meridian.
const crs='EPSG:32728',east=500000,north=9000000;
const coordinates=[-60,60].map(dx=>{
  const {longitude,latitude}=unprojectGPS(crs,[east+dx,north]);
  return [longitude,latitude];
});
const data=createStreetTrial({name:'Teste',street:'Rua virtual',coordinates,crs});
const {route,paths}=trialScene(data);
const gps=()=>({source:'gps',easting:east,northing:north+4.5,accuracy:3,timestamp:Date.now(),crs});
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b);

test('exige projeto de ensaio, eixo identificado, rede disponível e referência compatível',()=>{
  assert.equal(trialEnabled(data),true);
  for(const patch of [{demo:true},{visionTrial:null},{roads:null},{cadDetails:undefined},
    {mapReference:null},{visionTrial:{...data.visionTrial,roadId:'ausente'}}]){
    assert.equal(trialScene({...data,...patch}),null);
  }
  assert.equal(trialScene({...data,visionTrial:{...data.visionTrial,width:0}}),null);
  near(route.length,120);
  const count=kind=>paths.filter(p=>p.trialKind===kind).length;
  assert.deepEqual(['edge','pipe','pit','inlet','branch'].map(count),[2,5,6,6,6]);
  for(const path of paths.filter(p=>p.trialKind==='edge')){
    for(const [,y] of path.points)near(Math.abs(y-north),3.5);
  }
});

test('o modo de campo só usa GPS recente e preciso a até 35 metros do traçado',()=>{
  const fix=gps(),now=fix.timestamp;
  const locate=(patch={},mode='field')=>trialLocation(route,{mode,fix:{...fix,...patch}},now);
  near(locate().position.progress,60);
  near(locate().position.offset,4.5);
  assert.ok(locate({timestamp:now-10000,accuracy:15,northing:north+34.99}));
  for(const patch of [{source:'map'},{accuracy:0},{accuracy:15.1},{timestamp:now-10001},
    {timestamp:now+2001},{northing:north+35.01},{easting:NaN}]){
    assert.equal(locate(patch),null);
  }
  assert.equal(locate({},'manual'),null);
  assert.equal(trialLocation(route,null),null);
});

test('o rumo aplica a declinação e rejeita fix antigo, orientação duvidosa e fuso incompatível',()=>{
  const fix=gps(),pose=manualPose(95,-8);
  near(trialHeading(data,fix,pose,-5),90);
  near(trialHeading(data,fix,pose,NaN),95);
  for(const patch of [{timestamp:fix.timestamp-20000},{accuracy:21},{crs:'EPSG:32729'}]){
    assert.equal(trialHeading(data,{...fix,...patch},pose),null);
  }
  for(const invalid of [null,{...pose,absolute:false},{...pose,headingAccuracy:36},
    {...pose,source:'native',accuracy:0},manualPose(90,-90)]){
    assert.equal(trialHeading(data,fix,invalid),null);
  }
});

test('seleciona o sentido da câmera, inverte a mira e limita o alvo às extremidades da rua',()=>{
  const fix={...gps(),easting:east+20};
  assert.equal(trialAim(route,fix,null).sign,-1);
  assert.equal(trialAim(route,fix,90).sign,1);
  assert.equal(trialAim(route,fix,90,true).sign,-1);
  assert.equal(trialAim(route,fix,270).sign,-1);
  const end=trialAim(route,{...fix,easting:east+54},90);
  near(end.target[0],east+60);
  assert.equal(end.canReverse,true);
  const last=trialAim(route,{...fix,easting:east+59},90,true);
  assert.equal(last.canReverse,false);
  assert.equal(last.sign,-1);
  assert.equal(trialAim(route,{...fix,northing:north+40},90),null);
});

test('campo e posição virtual projetam o PV à frente no centro e mantêm a rede visível nos dois sentidos',()=>{
  const observer=virtualObserver(route);
  near(observer.easting,east);
  near(observer.northing,north+4.5);
  assert.equal(trialLocation(route,{mode:'field',fix:observer}),null);
  const {fix}=trialLocation(route,{mode:'field',fix:gps()});
  const heading=trialHeading(data,fix,manualPose(90,-10));
  const width=720,height=1280;
  for(const station of [fix,observer]){
    const bearing=station===fix?heading:null;
    const aims=[false,true].map(reverse=>trialAim(route,station,bearing,reverse));
    assert.equal(aims[0].sign,-aims[1].sign);
    for(const {sign,sight,target} of aims){
      near(target[0],east+12*sign);
      near(target[1],north);
      const pose=manualPose(sight.heading,sight.pitch);
      const h=gpsMatrix({...station,width,height,fov:55,eyeHeight:1.6,pose});
      const {objects}=projectFrame(paths,h,width,height,{fix:station,radius:30});
      const labels=kind=>objects.filter(o=>o.item.trialKind===kind).map(o=>o.item.label);
      const id=sign>0?'04':'03';
      assert.deepEqual(labels('inlet'),['BL-0'+id]);
      assert.deepEqual(labels('pit'),['PV'+id]);
      assert.deepEqual(labels('branch'),['R'+id]);
      assert.equal(labels('edge').length,2);
      assert.ok(labels('pipe').some(label=>label.includes('600 mm')));
      const [u,v]=objects.find(o=>o.item.trialKind==='pit').point;
      near(u,width/2);
      near(v,height/2);
    }
  }
});
