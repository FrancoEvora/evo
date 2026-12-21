import test from 'node:test';
import assert from 'node:assert/strict';
import {pointGuidance,screenBearing,compassCorrection,pointFailure,pointTurn,GUIDE_AGE_MS} from '../src/pointNavigation.js';
import {gridOffset} from '../src/visionPose.js';

const timestamp=1700000000123;
const fix={source:'gps',easting:236420,northing:7924950,crs:'SA-SIR-23S',accuracy:4,timestamp};
const point=(east,north)=>({xy:[fix.easting+east,fix.northing+north],crsCode:fix.crs});
test('destino usa o ponto selecionado e os eixos métricos, com norte em zero',()=>{
  for(const [e,n,bearing,direction] of [[0,10,0,'norte'],[10,10,45,'nordeste'],[10,0,90,'leste'],[0,-10,180,'sul'],[-10,0,270,'oeste'],[-10,10,315,'noroeste']]){
    const guide=pointGuidance(point(e,n),fix,timestamp);
    assert.equal(guide.bearing,bearing);assert.equal(guide.direction,direction);
    assert.equal(guide.distance,Math.hypot(e,n));assert.equal(guide.east,e);assert.equal(guide.north,n);
  }
  assert.equal(pointGuidance(point(10.5,0),fix,timestamp).distance,10.5);
});
test('posição incompatível, ausente ou antiga retira a orientação',()=>{
  for(const change of [{source:'map'},{timestamp:timestamp-GUIDE_AGE_MS},{timestamp:timestamp+2001},{crs:'EPSG:31983'},{accuracy:0},{northing:NaN}]){
    assert.equal(pointGuidance(point(1,10),{...fix,...change},timestamp),null);
  }
  assert.equal(pointGuidance(point(1,10),null,timestamp),null);
  assert.equal(pointGuidance(null,fix,timestamp),null);
  assert.equal(pointGuidance({xy:[1,2]},fix,timestamp),null);
  assert.equal(pointGuidance(point(1,10),fix,timestamp+GUIDE_AGE_MS-1)?.accuracy,4);
});
test('dentro da incerteza ou acima de 15 m de erro, não apontar nem confirmar chegada',()=>{
  for(const distance of [0,2,4]){
    const g=pointGuidance(point(distance,0),fix,timestamp);
    assert.equal(g.uncertain,true);assert.equal(g.bearing,null);
    assert.equal(g.direction,'');assert.equal(g.accuracy,4);
  }
  const low=pointGuidance(point(120,0),{...fix,accuracy:16},timestamp);
  assert.equal(low.imprecise,true);assert.equal(low.bearing,null);
  assert.equal(low.distance,120);assert.equal(low.accuracy,16);
});
test('bússola em tela plana utiliza o topo da tela e correção magnética e de grade',()=>{
  const pose={up:[0,1,0],absolute:true,accuracy:3,headingAccuracy:10};
  assert.equal(screenBearing(pose,-21),339);
  assert.equal(screenBearing({...pose,up:[1,0,0]},-21),69);
  for(const change of [{absolute:false},{accuracy:0},{headingAccuracy:50},{up:[0,.1,.99]}])
    assert.equal(screenBearing({...pose,...change},-20),null);
  assert.equal(screenBearing(pose,null),null);
  const data={mapReference:{crs:fix.crs}};
  const geo={...fix,latitude:-18.75,longitude:-47.5};
  assert.equal(compassCorrection(data,geo,{visionDeclination:()=>'-18'}),gridOffset(data,geo)-18);
  assert.equal(compassCorrection(data,geo,{visionDeclination:()=>''}),null);
  assert.equal(compassCorrection(data,geo,null),null);
  assert.equal(compassCorrection(data,geo,{visionDeclination:()=>{throw Error();}}),null);
});
test('giro pelo caminho curto e mensagens para posição remota',()=>{
  assert.equal(pointTurn(15,345).turn,30);
  assert.equal(pointTurn(355,25).turn,-30);
  assert.match(pointTurn(180,0).instruction,/Atrás/);
  assert.equal(pointTurn(40,null),null);
  assert.match(pointFailure(Error('fora do fuso')),/simulação/);
  assert.match(pointFailure(Error('GPS a mais de 250 m')),/simulação/);
  assert.equal(pointFailure(Error('Sem sinal')),'Sem sinal');
});
