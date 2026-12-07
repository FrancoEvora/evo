import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseLandXML} from '../src/landxml.js';
import {parseDXF} from '../src/dxf.js';
import {arc,bulgeArc,clothoid,dist} from '../src/cadGeometry.js';
import {prepareCadImport,applyCadImport} from '../src/cadImport.js';
import {emptyProject,validateData} from '../src/model.js';
import {generateSections,applyGenerated,updateSectionGeometry} from '../src/roads.js';
const fixture=fs.readFileSync(new URL('../public/examples/viario-exemplo.xml',import.meta.url),'utf8');
const xml=(body,unit='meter')=>`<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2"><Units><Metric linearUnit="${unit}"/></Units>${body}</LandXML>`;
const alignment=(geo,name='Rua')=>`<Alignments><Alignment name="${name}" staStart="50"><CoordGeom>${geo}</CoordGeom></Alignment></Alignments>`;
const straight=(start,end)=>`<Line><Start>${start}</Start><End>${end}</End></Line>`;
const dxf=(entities,unit=6,blocks='')=>`0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n${unit}\n0\nENDSEC\n${blocks?`0\nSECTION\n2\nBLOCKS\n${blocks}0\nENDSEC\n`:''}0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;
const dline=(handle,layer,x,y,ex,ey)=>`0\nLINE\n5\n${handle}\n8\n${layer}\n10\n${x}\n20\n${y}\n11\n${ex}\n21\n${ey}\n`;
const source={fileId:'file1',name:'planta.xml',sha256:'testhash',format:'landxml'};
function imported(parsed= parseLandXML(fixture),options={}){const d=emptyProject('Teste');return applyCadImport(d,prepareCadImport(d,parsed,{selected:parsed.features.map(f=>f.id),source,...options}),source);}

test('LandXML reads NE coordinates, curves and parcels without transposing the site',()=>{
 const p=parseLandXML(fixture);assert.equal(p.features.length,4);const main=p.features.find(f=>f.name==='Avenida Exemplo');assert.deepEqual(main.points.at(-1),[1200,1000]);assert.equal(main.length,200);const c=p.features.find(f=>f.name==='Curva Exemplo');assert.ok(Math.abs(c.length-25*Math.PI)<1e-8);assert.ok(c.points.length>2);assert.equal(p.features.filter(f=>f.kind==='parcel').length,1);
});
test('LandXML namespace prefixes and COGO references are resolved',()=>{
 const input=xml('<CgPoints><CgPoint name="1">100 200</CgPoint><CgPoint name="2">100 300</CgPoint></CgPoints>'+alignment('<Line><Start pntRef="1"/><End pntRef="2"/></Line>'));
 const p=parseLandXML(input);assert.deepEqual(p.features[0].points,[[200,100],[300,100]]);
 const prefixed=input.replace('xmlns=','xmlns:lx=').replace(/<(\/?)(?!\?)([A-Za-z]+)(?=[\s/>])/g,'<$1lx:$2');assert.equal(parseLandXML(prefixed).features[0].length,100);
});
test('unit conversion handles feet and millimetres, missing units never guessed',()=>{
 assert.equal(parseLandXML(xml(alignment(straight('0 0','0 100')),'millimeter')).features[0].length,.1);
 assert.equal(parseLandXML(xml(alignment(straight('0 0','0 100')),'foot')).features[0].length,30.48);
 assert.throws(()=>parseLandXML(xml(alignment(straight('0 0','0 1')),'unknown')),/Unidade/);
});
test('malformed XML and DTD/entity declarations are rejected',()=>{
 assert.throws(()=>parseLandXML('<LandXML><a></LandXML>'),/malformado/);
 assert.throws(()=>parseLandXML('<!DOCTYPE LandXML [<!ENTITY x SYSTEM "file:///etc/passwd">]>'+fixture),/DTD/);
 assert.throws(()=>parseLandXML('<project/>'),/não é LandXML/);
});
test('unsupported or discontinuous alignment is omitted whole with actionable warnings',()=>{
 const base=alignment(straight('0 0','0 10'),'Valid');
 const bad=alignment(straight('0 0','0 10')+straight('0 20','0 30'),'Discontinuous');
 const spiral=alignment('<Spiral spiType="cubic"><Start>0 0</Start><End>0 10</End></Spiral>','Unsupported');
 const p=parseLandXML(xml(base+bad+spiral));assert.equal(p.features.length,1);assert.equal(p.skipped,2);assert.ok(p.warnings.some(w=>w.includes('Discontinuous')));assert.ok(p.warnings.some(w=>w.includes('cubic')));
});
test('curve rotation controls correct quadrant and source length',()=>{
 const c=arc([10,0],[0,10],[0,0]);assert.ok(Math.abs(c.length-5*Math.PI)<1e-8);assert.ok(c.points.every(p=>p[0]>=-1e-9&&p[1]>=-1e-9));
 const cw=arc([10,0],[0,-10],[0,0],true);assert.ok(Math.abs(cw.length-5*Math.PI)<1e-8);
 const b=bulgeArc([0,0],[20,0],1);assert.ok(Math.abs(b.length-10*Math.PI)<1e-8);assert.ok(b.points.some(p=>p[1]<-9.9));
 assert.throws(()=>arc([10,0],[0,20],[0,0]),/Raio/);
});
test('clothoid matches independent high-resolution integration and rejects inconsistent endpoint',()=>{
 let x=0,y=0;const L=30,R=100,n=60000,h=L/n;for(let i=0;i<n;i++){const s=(i+.5)*h,angle=s*s/(2*L*R);x+=Math.cos(angle)*h;y+=Math.sin(angle)*h;}
 const c=clothoid([0,0],[x,y],L,Infinity,R,false);assert.equal(c.length,L);assert.ok(dist(c.points.at(-1),[x,y])<1e-9);assert.ok(c.points[Math.floor(c.points.length/2)][1]>0);
 const land=xml(alignment(`<Spiral spiType="clothoid" rot="ccw" radiusStart="INF" radiusEnd="100" length="30"><Start>0 0</Start><End>${y} ${x}</End></Spiral>`));assert.equal(parseLandXML(land).features[0].length,30);
 assert.throws(()=>clothoid([0,0],[99,99],L,Infinity,R,false),/inconsistente/);
});
test('generated curved sections conserve source length, provenance and prevent repeats',()=>{
 const d=imported();const generated=generateSections(d,{maxLength:30});assert.ok(generated.candidates.length>5);assert.ok(generated.candidates.every(c=>c.lengthMeters<=30+1e-9));assert.ok(Math.abs(generated.candidates.reduce((sum,c)=>sum+c.lengthMeters,0)-(350+25*Math.PI))<1e-7);
 const next=applyGenerated(d,generated.candidates);validateData(next);assert.equal(next.sections[0].source.sha256,'testhash');assert.equal(generateSections(next).candidates.length,0);
 const edited=updateSectionGeometry(next,next.sections[0].id,[[60,60],[80,80]]);assert.equal(generateSections(edited).candidates.length,0);assert.deepEqual(edited.sections[0].source,next.sections[0].source);
});
test('repeated geometry import is skipped and adding files reuses reference',()=>{
 const p=parseLandXML(fixture),d=imported(p);const next=prepareCadImport(d,p,{selected:p.features.map(f=>f.id),confirmedReference:true,source});assert.equal(next.skipped,4);assert.equal(next.roads.length,0);assert.strictEqual(next.mapReference,d.mapReference);assert.throws(()=>applyCadImport(d,next,source),/já estão/);
 const additional=parseLandXML(xml(alignment(straight('1000 1200','1000 1300'),'Extensão')));const add=prepareCadImport(d,additional,{selected:additional.features.map(f=>f.id),confirmedReference:true,source:{name:'extensão.xml',sha256:'second'}});assert.deepEqual(add.roads[0].points[0],d.roads[0].points.at(-1));
});
test('new revision and conflicting coordinate systems block changes to existing records',()=>{
 const p=parseLandXML(fixture),d=imported(p);assert.throws(()=>prepareCadImport(d,p,{selected:p.features.map(f=>f.id),confirmedReference:true,source:{...source,sha256:'new'}}),/outra revisão/);
 assert.throws(()=>prepareCadImport(d,{...p,crs:'another'},{selected:p.features.map(f=>f.id),confirmedReference:true,source}),/coordenadas/);
 assert.throws(()=>prepareCadImport(d,p,{selected:p.features.map(f=>f.id),source}),/Confirme/);
});
test('DXF unknown units require selection, and millimetres become metres',()=>{
 const raw=dxf(dline('A','EIXOS',0,0,100000,0),0);assert.equal(parseDXF(raw).requiresUnit,true);
 assert.equal(parseDXF(raw,'millimeters').features[0].length,100);
});
test('DXF layer roles do not classify reference lines as road axes automatically',()=>{
 const p=parseDXF(dxf(dline('A','EIXOS',0,0,100,0)+dline('B','DETALHES',0,10,100,10)));
 const d=emptyProject('Teste'),allRef=prepareCadImport(d,p);assert.equal(allRef.roads.length,0);assert.equal(allRef.details.length,2);
 const selected=prepareCadImport(d,p,{layers:{EIXOS:'roads',DETALHES:'ignore'}});assert.equal(selected.roads.length,1);assert.equal(selected.details.length,0);
 assert.throws(()=>prepareCadImport(d,p,{layers:{EIXOS:'lots'}}),/abertos/);
});
test('DXF closed bulged polylines retain arc length and close polygons',()=>{
 const entity='0\nLWPOLYLINE\n5\nC1\n8\nLOTES\n90\n2\n70\n1\n10\n0\n20\n0\n42\n1\n10\n20\n20\n0\n42\n1\n';
 const p=parseDXF(dxf(entity));assert.equal(p.features[0].closed,true);assert.ok(Math.abs(p.features[0].length-20*Math.PI)<1e-8);
 const prep=prepareCadImport(emptyProject('Teste'),p,{layers:{LOTES:'lots'}});assert.equal(prep.lots.length,1);
});
test('DXF block origin, scale and rotation place geometry correctly',()=>{
 const block='0\nBLOCK\n2\nB\n10\n10\n20\n10\n'+dline('L','0',10,10,20,10)+'0\nENDBLK\n';
 const insert='0\nINSERT\n5\nI\n8\nEIXOS\n2\nB\n10\n100\n20\n200\n41\n2\n42\n2\n50\n90\n';
 const p=parseDXF(dxf(insert,6,block));assert.equal(p.features[0].layer,'EIXOS');assert.deepEqual(p.features[0].points[0],[100,200]);assert.ok(dist(p.features[0].points.at(-1),[100,220])<1e-9);assert.equal(p.features[0].length,20);
});
test('binary/truncated DXF rejects and ignored entities are reported',()=>{
 assert.throws(()=>parseDXF('AutoCAD Binary DXF\0'),/binário/);assert.throws(()=>parseDXF('0\nSECTION'),/EOF/);
 const p=parseDXF(dxf(dline('A','EIXOS',0,0,10,0)+'0\nHATCH\n8\nFILL\n'));assert.ok(p.warnings.some(w=>w.includes('HATCH')));
});
test('read-only reference imports cannot generate sections',()=>{
 const p=parseDXF(dxf(dline('A','EIXOS',0,0,10,0))),d=emptyProject('Teste');const out=applyCadImport(d,prepareCadImport(d,p),{...source,name:'test.dxf'});assert.equal(out.roads.length,0);assert.throws(()=>generateSections(out),/Não há eixos/);validateData(out);
});
test('CAD import preserves section IDs, costs, entries and resources',()=>{
 let d=imported();d=applyGenerated(d,generateSections(d).candidates);d.resources=[{id:'r',sectionId:d.sections[0].id,quantity:10,used:0,price:20,stock:0}];const second=parseDXF(dxf(dline('A','DETALHES',1000,1020,1250,1020)));
 const next=applyCadImport(d,prepareCadImport(d,second,{confirmedReference:true,source:{name:'details.dxf',sha256:'two'}}),{name:'details.dxf',sha256:'two'});assert.strictEqual(next.sections,d.sections);assert.strictEqual(next.resources,d.resources);assert.strictEqual(next.entries,d.entries);validateData(next);
});
test('closed DXF contour with explicit repeated endpoint is accepted',()=>{
 const entity='0\nLWPOLYLINE\n5\nC1\n8\nLOTES\n90\n5\n70\n1\n10\n0\n20\n0\n10\n10\n20\n0\n10\n10\n20\n10\n10\n0\n20\n10\n10\n0\n20\n0\n';
 const p=parseDXF(dxf(entity));assert.equal(p.features[0].closed,true);assert.equal(p.features[0].length,40);
});
test('closed parcels with a rotated starting vertex are not duplicated',()=>{
 const p=parseLandXML(fixture),d=imported(p),parcel=p.features.find(f=>f.kind==='parcel');const pts=parcel.points.slice(0,-1),rotated=[...pts.slice(2),...pts.slice(0,2)];rotated.push(rotated[0]);
 const next=prepareCadImport(d,{...p,features:[{...parcel,points:rotated}]},{selected:[parcel.id],confirmedReference:true,source:{name:'other.xml',sha256:'other'}});assert.equal(next.lots.length,0);assert.equal(next.skipped,1);
});
