import test from 'node:test';
import assert from 'node:assert/strict';
import {addEntry,emptyProject,today,validateData} from '../src/model.js';
import {openDiary,serializeDiary} from '../src/diary.js';
import {
  MAX_AGE_MS,canLocate,comparePoint,confirmFieldCRS,freshFix,geoLabel,gpsLocation,locateOnce,
  mapLocation,metricPlan,pointOnPlan,validateGeo,watchLocation
} from '../src/geoRecords.js';

const ref={coordinateMode:'meters',minX:236400,minY:7924900,scale:2,ratio:1,metersPerUnit:0.5,crs:'EPSG:31983'};
const data={mapReference:ref,sourceExtent:[236400,7924900,236500,7925000]};
const withRef=patch=>({...data,mapReference:{...ref,...patch}});
const local=withRef({crs:null});
const position=(age=0,accuracy=4)=>({
  coords:{latitude:-18.75,longitude:-47.5,accuracy},timestamp:Date.now()-age
});
const near=(a,b,tolerance=0.0001)=>assert.ok(Math.abs(a-b)<tolerance,`${a} ≠ ${b}`);
const backup=value=>JSON.parse(JSON.stringify(value));

test('GPS e toque na planta convergem no ponto de controle UTM, com Y invertido',()=>{
  assert.equal(canLocate(data),true);
  const gps=gpsLocation(data,position());
  near(gps.easting,236418.0024119052);
  near(gps.northing,7924984.866755689);
  near(gps.x,96.00482381);
  near(gps.y,570.26648862);
  const tap=mapLocation(data,[gps.x,gps.y]);
  near(tap.latitude,gps.latitude,1e-8);
  near(tap.longitude,gps.longitude,1e-8);
  assert.equal(tap.accuracy,null);
  assert.equal(freshFix(tap),false);
  assert.match(geoLabel(gps),/GPS ± 4 m · EPSG:31983/);
  assert.match(geoLabel(tap),/Ponto na planta/);
  assert.equal(geoLabel(null),'');
});

test('planta local permite registrar ponto, sem inferir projeção ou habilitar GPS',()=>{
  assert.equal(metricPlan(local),true);
  assert.equal(canLocate(local),false);
  const pin=mapLocation(local,[100,680]);
  assert.equal(pin.easting,236420);
  assert.equal(pin.northing,7924930);
  assert.equal(pin.latitude,null);
  assert.equal(pin.longitude,null);
  assert.deepEqual(pin.frame,[ref.minX,ref.minY,ref.scale]);
  assert.match(geoLabel(pin),/Referência local/);
  assert.throws(()=>gpsLocation(local,position()),/sistema de coordenadas/);
  for(const patch of [{scale:0},{ratio:0.5},{coordinateMode:'unscaled'}]){
    assert.equal(metricPlan(withRef(patch)),false);
    assert.equal(canLocate(withRef(patch)),false);
    assert.throws(()=>mapLocation(withRef(patch),[50,50]));
  }
  assert.equal(canLocate(withRef({minX:0,minY:0})),false);
});

test('GPS externo usa a distância até o retângulo da obra, inclusive fora pelo canto',()=>{
  const {easting:e,northing:n}=gpsLocation(data,position());
  const edge=[e+149,n+200,e+250,n+300];
  const far=[e+151,n+200,e+250,n+300];
  assert.doesNotThrow(()=>gpsLocation({...data,sourceExtent:edge},position()));
  for(const project of [{...data,sourceExtent:far},{mapReference:{...ref,sourceExtent:far}}])
    assert.throws(()=>gpsLocation(project,position()),/250 m/);
  assert.throws(()=>gpsLocation(data,{...position(),coords:{...position().coords,longitude:-40}}));
});

test('sem limites CAD válidos o GPS usa os objetos existentes ou o quadro de importação',()=>{
  const legacy={mapReference:ref};
  assert.doesNotThrow(()=>gpsLocation(legacy,position()));
  assert.throws(()=>gpsLocation({mapReference:{...ref,minX:ref.minX-3000}},position()),/250 m/);
  for(const key of ['roads','lots','cadDetails','sections']){
    const project={...legacy,[key]:[{points:[[810,300],[1000,670]]}]};
    assert.throws(()=>gpsLocation(project,position()),/250 m/);
    assert.throws(()=>gpsLocation({...project,sourceExtent:[1,2,0,3]},position()),/250 m/);
    const nearby={...legacy,[key]:[{points:[[40,500],[120,670]]}]};
    assert.doesNotThrow(()=>gpsLocation(nearby,position()));
  }
});

test('comparação respeita sentido leste/norte, sistema, origem e margem do GPS',()=>{
  const gps=gpsLocation(data,position());
  const target=mapLocation(data,[gps.x+6,gps.y+8]);
  const delta=comparePoint(gps,target);
  near(delta.east,3);
  near(delta.north,-4);
  near(delta.distance,5);
  assert.equal(delta.uncertain,false);
  assert.equal(comparePoint({...gps,accuracy:6},target).uncertain,true);
  assert.equal(comparePoint(gps,gps),null);
  assert.equal(comparePoint(target,gps),null);
  assert.equal(comparePoint(gps,{...target,crs:'EPSG:32723'}),null);
  assert.equal(comparePoint(gps,mapLocation(local,[60,740])),null);
  assert.equal(comparePoint(null,target),null);
});

test('backup preserva leituras históricas, rejeita campos corrompidos e mantém registros sem posição',()=>{
  const old=backup({...gpsLocation(data,position()),timestamp:Date.UTC(2020,1,2)});
  assert.equal(freshFix(old),false);
  assert.deepEqual(validateGeo(old),old);
  assert.doesNotThrow(()=>validateGeo(null));
  assert.doesNotThrow(()=>validateGeo(undefined));
  for(const patch of [{source:'street'},{easting:old.easting+1},{northing:old.northing-0.1},
    {longitude:old.longitude+0.001},{latitude:null},{accuracy:0},{accuracy:null},{x:null},{y:'2'},
    {crs:null},{crs:'EPSG:4326'},{timestamp:0},{timestamp:8.5},{timestamp:1e16}]){
    assert.throws(()=>validateGeo(backup({...old,...patch})),JSON.stringify(patch));
  }
  const localPoint=backup(mapLocation(local,[50,50]));
  assert.deepEqual(validateGeo(localPoint),localPoint);
  for(const patch of [{frame:null},{frame:[0,0,0]},{frame:[1,2]},{latitude:1},{accuracy:4}])
    assert.throws(()=>validateGeo({...localPoint,...patch}));
});

test('validação do backup do diário mantém a posição da execução avulsa e rejeita coordenadas divergentes',()=>{
  const project={...emptyProject('Jardins'),...data};
  const geo=gpsLocation(project,position());
  const input={kind:'standalone',activity:'Limpeza de área',date:today()};
  const saved=addEntry(project,input,'registro',geo);
  const disk=backup(serializeDiary(saved));
  const restored=validateData(openDiary(disk));
  assert.deepEqual(restored.entries[0].geo,geo);
  assert.equal(restored.entries[0].sectionId,null);
  assert.deepEqual(pointOnPlan(restored,restored.entries[0].geo),[geo.x,geo.y]);
  disk.standaloneEntries[0].geo.northing+=100;
  assert.throws(()=>validateData(openDiary(disk)));
  assert.throws(()=>addEntry(project,input,'invalido',{...geo,accuracy:-1}));
});

test('reexibição usa metros e a referência atual, ocultando pontos incompatíveis',()=>{
  const pin=backup(mapLocation(data,[100,680]));
  const localPoint=backup(mapLocation(local,[100,680]));
  const moved=withRef({minX:ref.minX+10,minY:ref.minY+20,scale:1,metersPerUnit:1});
  assert.deepEqual(pointOnPlan(moved,pin),[70,730]);
  assert.deepEqual(pointOnPlan(withRef({crs:'SIRGAS2000.UTM-23S'}),pin),[100,680]);
  assert.equal(pointOnPlan(withRef({crs:'EPSG:31982'}),pin),null);
  assert.equal(pointOnPlan(local,pin),null);
  assert.equal(pointOnPlan(data,localPoint),null);
  assert.deepEqual(pointOnPlan(local,localPoint),[100,680]);
  assert.equal(pointOnPlan(withRef({crs:null,minX:ref.minX+1}),localPoint),null);
  assert.equal(pointOnPlan(withRef({crs:null,scale:1,metersPerUnit:1}),localPoint),null);
  assert.equal(pointOnPlan({},pin),null);
  assert.equal(pointOnPlan(data,null),null);
});

// Simulate the browser without permission prompts, real timers or active watches.
// Restore the original descriptors, including Node's getter-only navigator.
function browser(t,available=true){
  const callbacks=[],cleared=[];
  const sensor={
    watchPosition(ok,error,options){return callbacks.push({ok,error,options})-1;},
    clearWatch(id){cleared.push(id);}
  };
  const window=new EventTarget(),document=Object.assign(new EventTarget(),{hidden:false});
  for(const [key,value] of Object.entries({window,document,navigator:available?{geolocation:sensor}:{}})){
    const before=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>{
      if(before)Object.defineProperty(globalThis,key,before);
      else delete globalThis[key];
    });
  }
  t.mock.timers.enable({apis:['Date','setTimeout'],now:Date.UTC(2026,11,16,12)});
  return {callbacks,cleared,window,document};
}

test('GPS de uso único pede precisão alta e encerra o sensor após o primeiro ponto',async t=>{
  const {callbacks,cleared}=browser(t);
  const controller=new AbortController();
  t.after(()=>controller.abort());
  const pending=locateOnce(data,controller.signal);
  const [sensor]=callbacks;
  assert.equal(sensor.options.enableHighAccuracy,true);
  assert.equal(sensor.options.maximumAge,0);
  const reading=position();
  sensor.ok(reading);
  assert.deepEqual(await pending,gpsLocation(data,reading));
  controller.abort();
  sensor.ok(position());
  t.mock.timers.tick(MAX_AGE_MS);
  assert.deepEqual(cleared,[0]);
});

test('permissão negada, sensor sem posição e tempo esgotado retornam erros sem repetir a leitura',async t=>{
  const {callbacks,cleared}=browser(t);
  for(const [code,reason] of [[1,/negada/],[2,/indisponível/],[3,/Sem sinal/]]){
    const controller=new AbortController();
    const pending=locateOnce(data,controller.signal);
    callbacks.at(-1).error({code});
    await assert.rejects(pending,reason);
    controller.abort();
  }
  assert.deepEqual(cleared,[0,1,2]);
});

test('GPS indisponível rejeita a leitura mesmo quando a planta permite localização',async t=>{
  browser(t,false);
  await assert.rejects(locateOnce(data,new AbortController().signal),/GPS indisponível/);
});

test('cancelar antes e durante a leitura dispensa o sensor e ignora eventos atrasados',async t=>{
  const {callbacks,cleared}=browser(t);
  await assert.rejects(locateOnce(data,AbortSignal.abort()),/cancelada/);
  assert.equal(callbacks.length,0);
  const controller=new AbortController();
  const pending=locateOnce(data,controller.signal);
  controller.abort();
  callbacks[0].ok(position());
  await assert.rejects(pending,/cancelada/);
  assert.deepEqual(cleared,[0]);
});

test('sair da tela, minimizar o app ou ocultar a aba interrompe a leitura em curso',async t=>{
  const {callbacks,cleared,window,document}=browser(t);
  for(const event of ['pagehide','manny-background','visibilitychange']){
    const pending=locateOnce(data,new AbortController().signal);
    document.dispatchEvent(new Event('visibilitychange'));
    assert.equal(cleared.length,callbacks.length-1);
    if(event==='visibilitychange'){
      document.hidden=true;
      document.dispatchEvent(new Event(event));
    }else window.dispatchEvent(new Event(event));
    await assert.rejects(pending,/pausado/);
    callbacks.at(-1).ok(position());
  }
  assert.deepEqual(cleared,[0,1,2]);
});

test('GPS rejeita horário antigo ou futuro e encerra o monitoramento se a leitura expirar',t=>{
  const {callbacks,cleared}=browser(t);
  for(const age of [MAX_AGE_MS,-2001])assert.throws(()=>gpsLocation(data,position(age)),/antiga/);
  const received=[],errors=[];
  const stop=watchLocation(data,geo=>received.push(geo),error=>errors.push(error));
  t.after(stop);
  callbacks[0].ok(position(MAX_AGE_MS-1000));
  t.mock.timers.tick(999);
  callbacks[0].ok(position());
  t.mock.timers.tick(MAX_AGE_MS-1);
  assert.equal(received.length,2);
  assert.equal(errors.length,0);
  t.mock.timers.tick(1);
  assert.equal(errors.length,1);
  assert.match(errors[0].message,/sem atualização/);
  assert.equal(freshFix(received[1]),false);
  callbacks[0].ok(position());
  stop();
  assert.equal(received.length,2);
  assert.deepEqual(cleared,[0]);
});

test('uma posição antiga ou externa encerra a consulta e não é reaproveitada',async t=>{
  const {callbacks,cleared}=browser(t);
  for(const [reading,reason] of [
    [position(MAX_AGE_MS),/antiga/],
    [{...position(),coords:{...position().coords,longitude:-47.49}},/250 m/]
  ]){
    const controller=new AbortController();
    const pending=locateOnce(data,controller.signal);
    callbacks.at(-1).ok(reading);
    callbacks.at(-1).ok(position());
    await assert.rejects(pending,reason);
    controller.abort();
  }
  t.mock.timers.tick(MAX_AGE_MS);
  assert.deepEqual(cleared,[0,1]);
});

test('uma projeção de campo confirmada preserva a origem, o arquivo e os pontos locais',()=>{
  assert.throws(()=>confirmFieldCRS(data,'EPSG:31982',true));
  assert.throws(()=>confirmFieldCRS(local,'EPSG:31983',false));
  assert.throws(()=>confirmFieldCRS(local,'UTM',true));
  assert.throws(()=>confirmFieldCRS(withRef({minX:0,crs:null}),'EPSG:31983',true));
  const point=mapLocation(local,[70,720]);
  assert.throws(()=>validateGeo({...point,easting:point.easting+1}));
  const linked=confirmFieldCRS(local,'SIRGAS2000.UTM-23S',true);
  assert.equal(linked.mapReference.crs,null);
  assert.equal(linked.mapReference.fieldCrs,'EPSG:31983');
  assert.equal(canLocate(linked),true);
  assert.equal(canLocate(local),false);
  assert.deepEqual(pointOnPlan(linked,point),[70,720]);
  assert.equal(gpsLocation(linked,position()).crs,'EPSG:31983');
  assert.deepEqual(confirmFieldCRS(linked,null),local);
  assert.throws(()=>confirmFieldCRS({...linked,orthophoto:{}},null));
});
