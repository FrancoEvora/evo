import test from 'node:test';
import assert from 'node:assert/strict';
import {createStreetTrial} from '../scripts/streetTrialProject.js';
import {planCatalog} from '../src/planCad.js';
import {unprojectGPS} from '../src/geoReference.js';
import {trialScene,trialAim,virtualObserver} from '../src/streetTrial.js';
import {withTrialNetworks,isTrialUtility} from '../src/trialNetworks.js';
import {visionLayers} from '../src/visionLayers.js';
import {locateRoute,routeLine} from '../src/visionNavigation.js';
import {gpsMatrix,manualPose} from '../src/visionPose.js';
import {preparePaths,projectFrame} from '../src/visionFrame.js';

const crs='EPSG:32728',east=500000,north=9000000;
function makeTrial(axis){
  const coordinates=axis.map(([x,y])=>{
    const {longitude,latitude}=unprojectGPS(crs,[east+x,north+y]);
    return [longitude,latitude];
  });
  return createStreetTrial({name:'Ensaio',street:'Via fictícia',coordinates,crs});
}
const data=makeTrial([[-60,0],[60,0]]);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b);
const ids=items=>items.map(item=>item.id).sort();

test('as redes adicionais existem só na vista do teste válido e não modificam o projeto',()=>{
  for(const patch of [{demo:true},{mapReference:null},{visionTrial:undefined},{roads:[]},{cadDetails:null},
    {visionTrial:{...data.visionTrial,version:2}},{visionTrial:{...data.visionTrial,width:NaN}},
    {roads:[{...data.roads[0],points:[[1,1],[1,1]]}]}]){
    const other={...data,...patch};
    assert.equal(withTrialNetworks(other),other);
  }
  const original=structuredClone(data);
  const view=withTrialNetworks(data);
  assert.deepEqual(data,original);
  assert.equal(withTrialNetworks(view),view);
  assert.notEqual(view.cadDetails,data.cadDetails);
  assert.deepEqual({...view,cadDetails:view.cadDetails.filter(item=>!isTrialUtility(item))},original);
  const pipes=project=>visionLayers(project,'guide').filter(item=>item.pipe);
  assert.ok(pipes(data).length>0);
  assert.deepEqual(pipes(view),pipes(data));
});

test('planta, câmera e subsolo reconhecem as mesmas redes sem duplicar desenhos',()=>{
  const view=withTrialNetworks(data);
  const catalog=planCatalog(view.roads,view.lots,view.cadDetails);
  const entries=catalog.entries.filter(({item})=>isTrialUtility(item));
  const layers=new Set(entries.map(e=>e.layer));
  assert.deepEqual(layers,new Set(['Água','Esgoto','Energia subterrânea','Telecomunicações']));
  const byId=new Map(entries.map(({item})=>['cad:'+item.id,item]));
  assert.equal(byId.size,entries.length);
  for(const mode of ['guide','project','underground']){
    const paths=visionLayers(view,mode).filter(isTrialUtility);
    assert.deepEqual(ids(paths),[...byId.keys()].sort());
    for(const path of paths){
      assert.match(path.label,/fictíci[oa]/);
      assert.equal(path.fileId,byId.get(path.id).source.fileId);
      assert.equal(path.layer,byId.get(path.id).layer);
    }
  }
  const drainage={fileId:'trial-drainage'};
  assert.deepEqual(visionLayers(view,'guide',drainage),visionLayers(data,'guide',drainage));
});

test('os afastamentos em metros acompanham a curva e cada dispositivo fica sobre sua rede',()=>{
  const view=withTrialNetworks(makeTrial([[0,0],[70,0],[70,60]]));
  const paths=visionLayers(view,'guide').filter(isTrialUtility);
  const lines=paths.filter(item=>item.points.length>1);
  assert.equal(lines.length,4);
  const offsets=[];
  for(const item of lines){
    const [a,b,c]=item.points;
    const offset=a[1]-north;
    offsets.push(offset);
    near(b[1],a[1]);near(b[0],c[0]);near(c[0]-(east+70),-offset);
    const points=paths.filter(p=>p.fileId===item.fileId&&p.points.length===1);
    assert.ok(points.length>0);
    for(const {points:[[easting,northing]]} of points)
      near(locateRoute(routeLine(item),{easting,northing}).offset,0);
  }
  offsets.sort((a,b)=>a-b);
  assert.ok(offsets[0]<-3.5&&offsets[3]>3.5&&offsets[1]<-1&&offsets[2]>1);
});

test('a simulação exibe os quatro traçados nos dois sentidos, em retrato e paisagem',()=>{
  const view=withTrialNetworks(data);
  const paths=preparePaths(visionLayers(view,'guide').filter(isTrialUtility));
  const {route}=trialScene(view),fix=virtualObserver(route);
  const lines=paths.filter(path=>path.points.length>1);
  for(const reverse of [true,false]){
    const {sight}=trialAim(route,fix,null,reverse);
    const pose=manualPose(sight.heading,sight.pitch);
    for(const [width,height] of [[720,1280],[1280,720]]){
      const h=gpsMatrix({...fix,width,height,fov:55,eyeHeight:1.6,pose});
      const {objects}=projectFrame(paths,h,width,height,{fix,radius:55});
      assert.deepEqual(ids(objects.filter(o=>o.lines.length).map(o=>o.item)),ids(lines));
      assert.equal(new Set(objects.filter(o=>o.point).map(o=>o.item.fileId)).size,4);
    }
  }
});
