import test from 'node:test';
import assert from 'node:assert/strict';
import {
 ACadVersion, Arc, BlockRecord, CadDocument, DwgWriter, Insert, Layer,
 Line, LwPolyline, LwPolylineVertex, TextEntity, XY, XYZ
} from '@node-projects/acad-ts';
import {parseDWG,drawingReference} from '../src/dwgReader.js';
import {parseDwgFile} from '../src/dwg.js';

// Generate independent, tiny DWGs in memory. Never check private project drawings into this repo.
function drawing(build,units=6){
 const doc=new CadDocument();
 doc.header.version=ACadVersion.AC1032;
 doc.header.insUnits=units;
 const layers=new Map();
 function add(entity,name,space=doc.modelSpace){
  if(name){
   if(!layers.has(name)){
    const layer=new Layer(name);
    doc.layers.add(layer);
    layers.set(name,layer);
   }
   entity.layer=layers.get(name);
  }
  space.entities.add(entity);
  return entity;
 }
 build(add,doc);
 return DwgWriter.writeToBuffer(doc);
}
function segment(x,y,x2,y2){
 const e=new Line();
 e.startPoint=new XYZ(x,y,0);
 e.endPoint=new XYZ(x2,y2,0);
 return e;
}
function poly(vertices,closed=false){
 const e=new LwPolyline(vertices.map(([x,y,bulge=0])=>{
  const v=new LwPolylineVertex(new XY(x,y));
  v.bulge=bulge;
  return v;
 }));
 e.isClosed=closed;
 return e;
}
function label(text,x,y){
 const e=new TextEntity(text);
 e.insertPoint=new XYZ(x,y,0);
 return e;
}
const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-6,actual+' ≠ '+expected);

test('DWG reads model space only, keeps the source handle and applies INSUNITS',()=>{
 let handle;
 const file=drawing((add,doc)=>{
  handle=add(segment(2000,3000,52000,3000),'EIXOS').handle;
  add(segment(0,0,1,1),'EIXOS',doc.paperSpace);
  add(segment(1,2,1,3),'SEÇÕES_TRANSVERSAIS');
 },4);
 const parsed=parseDWG(file);
 assert.equal(parsed.format,'dwg');
 assert.equal(parsed.unit,'millimeters');
 assert.equal(parsed.header,'AC1032');
 assert.equal(parsed.features.length,1);
 assert.equal(parsed.features[0].id,handle.toString(16).toUpperCase());
 assert.deepEqual(parsed.features[0].points,[[2,3],[52,3]]);
 assert.equal(parsed.features[0].length,50);
 assert.match(parsed.warnings.join(' '),/SECOES TRANSVERSAIS/);
 assert.match(parseDWG(file,'meters').warnings.join(' '),/escala/);
});

test('DWG without units waits for the user, then rereads at the selected scale',()=>{
 const file=drawing(add=>add(segment(0,0,1000,0),'EIXO'),0);
 assert.equal(parseDWG(file).requiresUnit,true);
 assert.deepEqual(parseDWG(file).features,[]);
 assert.equal(parseDWG(file,'centimeters').features[0].length,10);
 assert.throws(()=>parseDWG(file,'constructor'),/Unidade/);
});

test('DWG reflects negative-Z arc coordinates while retaining radius, sweep and source direction',()=>{
 const file=drawing(add=>{
  const e=new Arc(new XYZ(-250000,7900000,0),20,0,Math.PI/2);
  e.normal=new XYZ(0,0,-1);
  add(e,'EIXO');
 });
 const feature=parseDWG(file).features[0];
 close(feature.points[0][0],249980);
 close(feature.points.at(-1)[0],250000);
 close(feature.points.at(-1)[1],7900020);
 close(feature.length,10*Math.PI);
 assert.ok(feature.points.every(([x,y])=>x>=249980&&x<=250000&&y>=7900000));
});

test('DWG keeps a closed parcel with a repeated endpoint, curve length and a single internal text',()=>{
 const file=drawing(add=>{
  add(poly([[0,0,1],[20,0],[20,0],[20,10],[0,10],[1e-9,0]]),'A-LOTES');
  add(label('LOTE : 04 - ÁREA INSTITUCIONAL',10,5),'TEXTOS-LOTES');
  add(label('LOTE : 05',50,5),'TEXTOS-LOTES');
 });
 const f=parseDWG(file).features[0];
 assert.equal(f.closed,true);
 close(f.length,40+Math.PI*10);
 assert.equal(f.properties.landUse,'institucional');
 assert.match(f.name,/Lote 04/);
 assert.ok(f.properties.labelHandle);
});

test('DWG never guesses a lot number from ambiguous internal labels',()=>{
 const file=drawing(add=>{
  add(poly([[0,0],[10,0],[10,10],[0,10]],true),'A-LOTES');
  add(label('LOTE 1',2,2),'LOTES');
  add(label('LOTE 2',5,5),'LOTES');
 });
 const f=parseDWG(file).features[0];
 assert.equal(f.properties,undefined);
 assert.match(f.name,/A-LOTES/);
});

test('DWG transforms block geometry, but counts a drainage symbol as a single insertion',()=>{
 const file=drawing((add,doc)=>{
  const b=new BlockRecord('GRELHA');
  doc.blockRecords.add(b);
  b.blockEntity.basePoint=new XYZ(5,5,0);
  add(segment(5,5,15,5),null,b);
  const road=new Insert(b);
  road.insertPoint=new XYZ(100,200,0);
  road.rotation=Math.PI/2;
  road.xScale=road.yScale=2;
  add(road,'EIXOS');
  const device=new Insert(b);
  device.insertPoint=new XYZ(120,230,850.3);
  device.yScale=3;
  add(device,'DRENAGEM');
 });
 const features=parseDWG(file).features;
 assert.equal(features.length,2);
 const axis=features.find(f=>f.layer==='EIXOS');
 assert.deepEqual(axis.points[0],[100,200]);
 close(axis.points[1][0],100);close(axis.points[1][1],220);
 close(axis.length,20);
 const device=features.find(f=>f.kind==='structure');
 assert.equal(device.semantic,'drenagem');
 assert.deepEqual(device.points,[[120,230]]);
 assert.equal(device.properties.block,'GRELHA');
 close(device.properties.elevationMeters,850.3);
});

test('DWG rejects bad headers, damaged inputs, missing geometry, and cancelled operations',async()=>{
 assert.throws(()=>parseDWG(new Uint8Array(10)),/cabeçalho/);
 assert.throws(()=>parseDWG(new TextEncoder().encode('AC1032..........')),/decodificar|modelo/);
 assert.throws(()=>parseDWG(drawing(add=>add(label('LOTE 1',2,2),'LOTES'))),/Nenhuma geometria/);
 const file=new File([drawing(add=>add(segment(0,0,1,0),'EIXOS'))],'example.dwg');
 await assert.rejects(parseDwgFile(file,'',AbortSignal.abort()),/cancelada/);
});

test('DWG GEODATA uses the model projected name, never the ellipsoid or paper space EPSG',()=>{
 const modelSpace={};
 const record=(definition,hostBlock=modelSpace)=>({objectName:'GEODATA',hostBlock,coordinateSystemDefinition:definition,horizontalUnits:6});
 const doc=definition=>({modelSpace,getCadObjects:()=>[record('PROJCS["Ignore"]',{}),record(definition)]});
 const reference={crs:'UTM-EXAMPLE',horizontalUnit:'meters'};
 assert.deepEqual(drawingReference(doc('<Dictionary><ProjectedCoordinateSystem id="UTM-EXAMPLE"><Alias id="7019" type="Ellipsoid"/></ProjectedCoordinateSystem></Dictionary>')),reference);
 assert.deepEqual(drawingReference(doc('PROJCS["UTM-EXAMPLE",GEOGCS["Example"]]')),reference);
 assert.equal(drawingReference(doc('<Dictionary><Alias id="7019" type="Ellipsoid"/></Dictionary>')).crs,'');
});
