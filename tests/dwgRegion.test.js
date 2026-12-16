import test from 'node:test';
import assert from 'node:assert/strict';
import {ACadVersion,CadDocument,DwgWriter,Layer,Region,TextEntity,XYZ} from '@node-projects/acad-ts';
import {readRegion} from '../src/dwgRegion.js';
import {parseDWG} from '../src/dwgReader.js';
import {collectLabel,linkBlocks,matchLabels} from '../src/dwgLabels.js';
import {analyzeCadImport} from '../src/cadIntelligence.js';
import {cadInspection,planCatalog} from '../src/planCad.js';

// A synthetic half-disk, no project objects or production files. The arc
// points down the negative Z axis and is traversed backwards by its coedge.
function halfDisk({tilt=0,ratio=1,end=Math.PI,prev=8,extraLoop=false,transform=-1}={}){
 const out=[];
 function int(n){const bytes=Buffer.alloc(4);bytes.writeInt32LE(n);out.push(...bytes);}
 function real(n){const bytes=Buffer.alloc(8);bytes.writeDoubleLE(n);out.push(...bytes);}
 function header(name){
  const words=name.split('-');
  words.forEach((word,i)=>out.push(i===words.length-1?13:14,word.length,...Buffer.from(word)));
 }
 const ref=n=>{out.push(12);int(n);};
 const number=n=>{out.push(4);int(n);};
 const scalar=n=>{out.push(6);real(n);};
 const str=s=>out.push(7,s.length,...Buffer.from(s));
 const xyz=(x,y,z)=>{real(x);real(y);real(z);};
 const point=(x,y,z)=>{out.push(19);xyz(x,y,z);};
 const vector=(x,y,z)=>{out.push(20);xyz(x,y,z);};
 function record(type,...refs){header(type);ref(-1);number(-1);ref(-1);refs.forEach(ref);}
 function done(){out.push(17);}
 out.push(...Buffer.from('ASM BinaryFile4'));
 [22300,0,2,4].forEach(int);
 ['test','ASM','Sat Jan 01 00:00:00 2000'].forEach(str);
 [1,.000001,1e-10].forEach(scalar);
 header('asmheader');ref(-1);number(-1);str('test');done();
 record('body',2,-1,transform);done();
 record('lump',-1,3,1);done();
 record('shell',-1,-1,4,-1,2);done();
 record('face',-1,5,3,-1,6);out.push(11,10,11);done();
 record('loop',-1,7,4);done();
 record('plane-surface');point(0,0,0);vector(0,tilt,1);vector(1,0,0);out.push(11,11,11,11,11);done();
 for(const [next,back,edge,reverse] of [[8,prev,9,10],[7,7,10,11]]){
  record('coedge',next,back,-1,edge);out.push(reverse);ref(5);number(0);ref(-1);done();
 }
 for(const [t,index,curve] of [[end,7,11],[20,8,12]]){
  record('edge',14);scalar(0);ref(13);scalar(t);ref(index);ref(curve);out.push(11);str('unknown');done();
 }
 record('ellipse-curve');point(0,0,0);vector(0,0,-1);vector(-10,0,0);scalar(ratio);
 out.push(10);scalar(0);out.push(10);scalar(Math.PI);done();
 record('straight-curve');point(-10,0,0);vector(1,0,0);
 out.push(10);scalar(0);out.push(10);scalar(20);done();
 record('vertex',9);number(1);ref(15);done();
 record('vertex',9);number(0);ref(16);done();
 record('point');point(10,0,0);done();
 record('point');point(-10,0,0);done();
 if(extraLoop){record('loop',-1,8,4);done();}
 header('End-of-ASM-data');
 return Uint8Array.from(out);
}

const project=({x,y})=>[x,y];
test('DWG round trip recovers a planar REGION, its handle, source scale and internal block label',()=>{
 const doc=new CadDocument();
 doc.header.version=ACadVersion.AC1032;
 doc.header.insUnits=5; // centimetres
 const layer=new Layer('A-QUADRAS');
 doc.layers.add(layer);
 const region=new Region();
 region.layer=layer;region.acisData=halfDisk();
 doc.modelSpace.entities.add(region);
 const text=new TextEntity('Qd. 08');
 text.layer=layer;text.insertPoint=new XYZ(0,5,0);
 doc.modelSpace.entities.add(text);
 const parsed=parseDWG(DwgWriter.writeToBuffer(doc));
 assert.equal(parsed.features.length,1);
 const f=parsed.features[0];
 assert.equal(f.entityType,'REGION');
 assert.equal(f.id,region.handle.toString(16).toUpperCase());
 assert.equal(f.properties.labelHandle,text.handle.toString(16).toUpperCase());
 assert.equal(f.name,'Quadra 08');
 assert.equal(f.closed,true);
 assert.deepEqual(f.points[0],[.1,0]);
 assert.deepEqual(f.points.at(-1),f.points[0]);
 assert.ok(f.points.every(([,y])=>y>=-1e-10));
 assert.ok(Math.abs(f.length-(.2+Math.PI/10))<1e-9);
 assert.equal(f.distances.at(-1),f.length);
 assert.equal(parsed.caution,null);
});

test('REGION mirrors circular arcs in reflected block space and rejects malformed or unsupported bodies',()=>{
 const f=readRegion(halfDisk(),({x,y})=>[50-x,y],-1);
 assert.deepEqual(f.points[0],[40,0]);
 assert.ok(f.points.every(([,y])=>y>=-1e-10));
 for(const bad of [{tilt:1},{ratio:.8},{end:Math.PI/2},{prev:7},{extraLoop:true},{transform:16},{end:NaN}]){
  assert.throws(()=>readRegion(halfDisk(bad),project,1),/REGION/);
 }
 const bytes=halfDisk();
 for(const n of [0,14,31,75,bytes.length-1])assert.throws(()=>readRegion(bytes.subarray(0,n),project,1),/REGION/);
});

function polygon(id,layer,points){
 return {id,layer,points:[...points,points[0]],name:id,closed:true,entityType:'LWPOLYLINE'};
}
const square=(x,y,size)=>[[x,y],[x+size,y],[x+size,y+size],[x,y+size]];
function block(id='b'){
 return {...polygon(id,'A-QUADRAS',square(0,0,10)),name:'Quadra A',properties:{labelHandle:'a'}};
}
test('a single leader arrow identifies institutional land without losing the lot and block handles',()=>{
 const labels=[];
 const leader={objectName:'MULTILEADER',contextData:{hasTextContents:true,textLabel:'LOTE 02 - ÁREA INSTITUCIONAL',leaderRoots:[{lines:[{points:[{x:2,y:2}]}]}]}};
 collectLabel(labels,leader,'stamp','TEXTOS LOTES',project);
 leader.contextData.leaderRoots[0].lines.push({points:[{x:5,y:6}]});
 collectLabel(labels,leader,'multiple','TEXTOS LOTES',project);
 assert.equal(labels.length,1);
 const lot=polygon('lot','LOTES',square(1,1,5));
 const orphan=polygon('other','LOTES',square(20,20,1));
 const features=[block(),lot,orphan];
 matchLabels(features,labels);
 const {linked}=linkBlocks(features);
 assert.equal(linked,1);
 assert.equal(lot.name,'Quadra A · Lote 02 · Institucional');
 assert.deepEqual(lot.properties,{labelHandle:'stamp',landUse:'institucional',blockName:'Quadra A',blockHandle:'b',blockLabelHandle:'a'});
 const {decisions}=analyzeCadImport({features,format:'dwg'});
 assert.equal(decisions.lot.semantic,'institucional');
 assert.equal(decisions.lot.role,'reference');
 assert.equal(decisions.other.role,'reference');
 assert.equal(decisions.other.review,true);
 assert.equal(analyzeCadImport({format:'dwg',features:[orphan]}).roles.other,'lots');
 assert.equal(analyzeCadImport({format:'dwg',features:[block(),orphan]}).roles.other,'reference');
});

test('containment excludes concavity crossings, annotation symbols and ambiguous blocks, allowing only the CAD tolerance',()=>{
 const testLot=(points,blocks=[block()])=>linkBlocks([...blocks,polygon('l','A-LOTES',points)]).linked;
 assert.equal(testLot(square(-.009,0,5)),1);
 assert.equal(testLot(square(-.011,0,5)),0);
 assert.equal(testLot(square(2,2,4),[block(),block('b2')]),0);
 assert.equal(testLot(square(2,2,4),[{...block(),layer:'TEXTO-QUADRA'}]),0);
 assert.equal(testLot(square(2,2,4),[{...block(),entityType:'CIRCLE'}]),0);
 const concave=block();
 concave.points=[[0,0],[10,0],[10,10],[7,10],[7,1],[6,1],[6,10],[0,10],[0,0]];
 assert.equal(testLot(square(2,2,6),[concave]),0);
 assert.equal(testLot(square(0,0,3),[concave]),1);
});

test('map keeps a short lot number and describes the suggested block in the inspector',()=>{
 const lot=polygon('l','A-LOTES',square(2,2,4));
 lot.name='Lote 05';lot.properties={labelHandle:'number'};
 linkBlocks([block(),lot]);
 const {entries}=planCatalog([],[lot]);
 assert.equal(entries[0].label.text,'05');
 const info=Object.fromEntries(cadInspection(entries[0]));
 assert.equal(info['Quadra sugerida'],'Quadra A');
 assert.equal(info['Texto da quadra'],'a');
});
