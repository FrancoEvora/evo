import test from 'node:test';
import assert from 'node:assert/strict';
import {sheetDecimal,fitSheet,makeSheetCalibration,validateSheetCalibration,resolveSheetFit,sheetGpsContext,sheetFix,sheetFocus} from '../src/sheetGeo.js';
import {canLocate,gpsLocation} from '../src/geoRecords.js';
import {unprojectGPS} from '../src/geoReference.js';

const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-7,actual+' ≈ '+expected);
const crs='EPSG:31983';
const data={mapReference:{coordinateMode:'meters',minX:500000,minY:7600000,scale:3,ratio:1,crs},cadSources:[{fileId:'agua',revision:1}]};
const page={fileKey:'folha-1',page:2,aspect:.5};
const control=(x,y)=>({x,y,easting:500000+300*x+200*y,northing:7600000+400*x-150*y});
const points=[control(.1,.1),control(.8,.3),control(.4,.9)];
const input={...page,pairs:points};

test('Calibração em folha retangular conserva a escala na rotação e inverte o eixo vertical',()=>{
  const fit=fitSheet(points,page.aspect,crs);
  near(fit.scale,500);
  near(fit.rms,0);
  assert.equal(fit.checkError,null);
  const p=control(.33,.57);
  const [e,n]=fit.toMeters(p);
  near(e,p.easting);near(n,p.northing);
  const result=fit.toSheet([p.easting,p.northing]);
  near(result.x,p.x);near(result.y,p.y);
});

test('Dois pares são estimativa. A verificação não participa do ajuste',()=>{
  const p=control(.9,.75);
  const check={...p,easting:p.easting+3,northing:p.northing-4,check:true};
  const fit=fitSheet([...points.slice(0,2),check],.5);
  assert.equal(fit.estimated,true);
  assert.equal(fit.rms,null);
  near(fit.checkError,5);near(fit.scale,500);
  const combined=fitSheet([...points,{...check,check:false}],.5);
  assert.ok(combined.rms>0&&combined.rms<5);
  assert.equal(combined.checkError,null);
  assert.ok(fitSheet([control(.4,.5),control(.41,.5)],.5).shortBase);
});

test('Rejeita pontos repetidos, escala incoerente, UTM inválida e coordenadas fora da folha',()=>{
  assert.throws(()=>fitSheet([points[0]],.5),/dois/);
  assert.throws(()=>fitSheet([points[0],{...points[0],y:.7}],.5),/repetido/);
  assert.throws(()=>fitSheet([points[0],{...points[0],easting:500001}],.5),/repetido/);
  assert.throws(()=>fitSheet([points[0],control(1.1,.2)],.5),/inválido/);
  assert.throws(()=>fitSheet([points[0],{...points[1],easting:0}],.5,crs),/UTM/);
  assert.throws(()=>makeSheetCalibration(data,{...page,pairs:[...points,{...control(.2,.2),northing:7620000,check:true}]}),/divergem/);
});

test('Vincula a folha, página, proporção e revisão CAD sem alterar as coordenadas originais',()=>{
  const calibration=makeSheetCalibration(data,input);
  const copy=JSON.parse(JSON.stringify(calibration));
  assert.equal(validateSheetCalibration(copy),copy);
  const fit=resolveSheetFit(data,copy,page);
  near(fit.scale,500);
  for(const change of [{page:1},{fileKey:'outra'},{aspect:.51}])
    assert.throws(()=>resolveSheetFit(data,copy,{...page,...change}),/outra folha/);
  for(const change of [{mapReference:{...data.mapReference,scale:4}},{cadSources:[{fileId:'agua',revision:2}]},{mapReference:{...data.mapReference,crs:'EPSG:32723'}}])
    assert.throws(()=>resolveSheetFit({...data,...change},copy,page),/revisão da planta/);
  assert.throws(()=>validateSheetCalibration({...copy,page:0}),/inválida/);
  assert.throws(()=>validateSheetCalibration({...copy,crs:'EPSG:00000'}),/inválida/);
});

test('Sem CAD, usa apenas UTM explícito e confere a posição e o raio do GPS no PDF',()=>{
  assert.throws(()=>makeSheetCalibration({},input),/UTM/);
  const survey=makeSheetCalibration({},{...input,standaloneCrs:crs});
  const fit=resolveSheetFit({},survey,page);
  const context=sheetGpsContext({},survey,fit);
  assert.ok(canLocate(context));
  const p=control(.4,.3);
  const coords={...unprojectGPS(crs,[p.easting,p.northing]),accuracy:6};
  const pos=sheetFix(fit,gpsLocation(context,{coords,timestamp:Date.now()}));
  assert.equal(pos.visible,true);
  near(pos.x,.4);near(pos.y,.3);
  near(pos.rx,6/500);near(pos.ry,6/250);
  assert.equal(sheetFix(fit,{...control(-.4,.3),accuracy:2}).visible,false);
  assert.throws(()=>gpsLocation(context,{coords,timestamp:Date.now()-60000}),/antiga/);
  const local={mapReference:{...data.mapReference,crs:null}};
  const localCalibration=makeSheetCalibration(local,input);
  assert.equal(canLocate(sheetGpsContext(local,localCalibration,fit)),false);
});

test('Recorte do serviço considera os limites da folha, e aceita valores em pt-BR',()=>{
  const fit=fitSheet(points,.5);
  const paths=[{points:[[.2,.3],[.6,.4]].map(([x,y])=>fit.toMeters({x,y}))}];
  const focus=sheetFocus(paths,fit);
  near(focus.x,.4);near(focus.y,.35);
  assert.ok(focus.zoom>1);
  assert.equal(sheetFocus([{points:[[0,0]]}],fit),null);
  assert.equal(sheetFocus([],fit),null);
  assert.equal(sheetDecimal('7.600.000,123'),7600000.123);
  assert.equal(sheetDecimal(' -1.5 '),-1.5);
  for(const value of ['','5e3','1,23,45','00:10','Infinity'])assert.throws(()=>sheetDecimal(value),/coordenadas/);
});
