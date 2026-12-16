import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLandXML} from '../src/landxml.js';
import {applyCadImport,prepareCadImport} from '../src/cadImport.js';
import {analyzeCadImport,resolveCadRoles} from '../src/cadIntelligence.js';
import {emptyProject,validateData} from '../src/model.js';

const xml=(body,units='<Metric linearUnit="meter" diameterUnit="millimeter"/>')=>
 `<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2"><Units>${units}</Units>${body}</LandXML>`;
const network=(type,structs,pipes,name=type)=>
 `<PipeNetwork name="${name}" pipeNetType="${type}"><Structs>${structs}</Structs><Pipes>${pipes}</Pipes></PipeNetwork>`;
const struct=(name,xy)=>`<Struct name="${name}"><Center>${xy}</Center></Struct>`;
const ends=struct('A','1000 2000')+struct('B','1000 2020');
const pipe=(details='',extra='')=>`<Pipe refStart="A" refEnd="B" name="T-01" ${extra}>${details}</Pipe>`;
const byKind=(result,kind)=>result.features.filter(f=>f.kind===kind);
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-7,`${a} ≠ ${b}`);

test('LandXML maps structures as points, connects pipe endpoints and separates declared and XY lengths',()=>{
 const structures=`<Struct name="A" elevRim="104.12" elevSump="100.15">
  <Center pntRef="P-1"/><CircStruct diameter="1200" material="concrete"/>
  <Invert refPipe="T-01" elev="100.20" flowDir="out"/>
  </Struct>`+struct('B','1003 2004 98.9');
 const body='<CgPoints><CgPoint name="P-1">1000 2000 104.12</CgPoint></CgPoints><PipeNetworks>'+
  network('storm',structures,pipe('<CircPipe diameter="600" material="PVC"/>','length="5.18" slope="0.07" state="proposed"'),'Drenagem A')+'</PipeNetworks>';
 const result=parseLandXML(xml(body));
 assert.equal(result.skipped,0);
 assert.equal(result.features.length,3);
 const [a,b,tube]=result.features;
 assert.equal(a.kind,'structure');
 assert.deepEqual(a.points,[[2000,1000]]);
 close(a.properties.diameterMeters,1.2);
 close(a.properties.rimElevationMeters,104.12);
 close(a.properties.sumpElevationMeters,100.15);
 assert.deepEqual(a.properties.inverts,[{refPipe:'T-01',flowDir:'out',elevationMeters:100.2}]);
 assert.deepEqual(b.points,[[2004,1003]]);
 assert.deepEqual(tube.points,[a.points[0],b.points[0]]);
 assert.equal(tube.kind,'pipe');
 assert.equal(tube.semantic,'drenagem');
 assert.equal(tube.length,5);
 assert.deepEqual(tube.distances,[0,5]);
 assert.equal(tube.layer,'Drenagem A');
 assert.equal(tube.properties.refStart,'A');
 assert.equal(tube.properties.refEnd,'B');
 assert.equal(tube.properties.material,'PVC');
 assert.equal(tube.properties.network,'Drenagem A');
 close(tube.properties.declaredLengthMeters,5.18);
 close(tube.properties.diameterMeters,.6);
 close(tube.properties.slopeRaw,.07);
});

test('LandXML uses local pipe and structure units and namespace-prefixed tags',()=>{
 const structs='<Units><Metric linearUnit="millimeter"/></Units>'+ends;
 const pipes='<Units><Imperial linearUnit="foot" widthUnit="inch" heightUnit="foot"/></Units>'+
  pipe('<RectPipe width="12" height="2"/>','length="3"');
 const input=xml(network('sanitary',structs,pipes)).replace('xmlns=','xmlns:lx=').replace(/<(\/?)([A-Za-z]+)(?=[\s/>])/g,'<$1lx:$2');
 const [tube]=byKind(parseLandXML(input),'pipe');
 assert.equal(tube.semantic,'esgoto');
 close(tube.length,.02);
 close(tube.properties.declaredLengthMeters,.9144);
 close(tube.properties.widthMeters,.3048);
 close(tube.properties.heightMeters,.6096);
});

test('LandXML never guesses a diameter unit or derives missing measures',()=>{
 const result=parseLandXML(xml(network('water',ends,pipe('<CircPipe diameter="8"/>')),'<Imperial linearUnit="foot"/>'));
 const [tube]=byKind(result,'pipe');
 assert.equal(tube.semantic,'agua');
 assert.equal(tube.properties.diameterValue,8);
 assert.equal(tube.properties.diameterMeters,undefined);
 assert.equal(tube.properties.declaredLengthMeters,undefined);
 assert.equal(tube.properties.slopeRaw,undefined);
 assert.ok(result.warnings.some(msg=>msg.includes('diameterUnit')));
 close(tube.length,6.096);
});

test('LandXML resolves equal names only inside their own network and does not infer unknown types',()=>{
 const result=parseLandXML(xml(
  network('storm',ends,pipe())+
  network('other',struct('A','10 20')+struct('B','10 30'),pipe(),'Outro')+
  network('water',struct('A','10 20'),pipe())));
 const tubes=byKind(result,'pipe');
 assert.equal(tubes.length,2);
 assert.equal(tubes[0].length,20);
 assert.equal(tubes[1].length,10);
 assert.equal(tubes[1].semantic,'rede');
 assert.ok(result.warnings.some(msg=>msg.includes('water')&&msg.includes('não resolvida')));
 assert.equal(new Set(result.features.map(f=>f.id)).size,result.features.length);
 assert.equal(result.skipped,1);
});

test('LandXML rejects ambiguous structure references, bad points and unresolved tubes',()=>{
 const input=xml(network('storm',ends+struct('A','1111 2222')+struct('C','NaN 45'),pipe()));
 const result=parseLandXML(input);
 assert.deepEqual(result.features.map(f=>f.name),['B']);
 assert.equal(result.skipped,4);
 assert.ok(result.warnings.some(msg=>msg.includes('duplicado')));
 assert.ok(result.warnings.some(msg=>msg.includes('não resolvida')));
});

test('LandXML curved pipes pass through the specified Center on the arc, not the circle center',()=>{
 for(const n of [990,1010]){
  const result=parseLandXML(xml(network('storm',ends,pipe(`<Center>${n} 2010 0</Center>`))));
  const [tube]=byKind(result,'pipe');
  assert.equal(tube.properties.curved,true);
  assert.ok(tube.points.some(p=>p[0]===2010&&p[1]===n));
  close(tube.length,10*Math.PI);
  close(tube.distances.at(-1),tube.length);
 }
 const bad=parseLandXML(xml(network('storm',ends,pipe('<Center>1000 2010 0</Center>'))));
 assert.equal(byKind(bad,'pipe').length,0);
 assert.ok(bad.warnings.some(msg=>msg.includes('curva do tubo')));
});

test('LandXML PlanFeature keeps 2D geometry without claiming a native road alignment or parcel',()=>{
 const result=parseLandXML(xml(`<PlanFeatures name="Detalhes">
 <PlanFeature name="Muro"><CoordGeom><Line><Start>0 0 8</Start><End>0 10 8</End></Line></CoordGeom></PlanFeature>
 <PlanFeature name="Contorno"><CoordGeom><Curve rot="ccw"><Start>0 10</Start><Center>0 0</Center><End>0 10</End></Curve></CoordGeom></PlanFeature>
 <PlanFeature name="Rótulo"/>
 </PlanFeatures>`));
 assert.equal(result.features.length,2);
 assert.equal(result.features[0].kind,'planFeature');
 assert.equal(result.features[0].layer,'Detalhes');
 assert.deepEqual(result.features[0].points,[[0,0],[10,0]]);
 assert.equal(result.features[0].closed,false);
 assert.equal(result.features[1].closed,true);
 close(result.features[1].length,20*Math.PI);
 assert.equal(result.skipped,1);
 assert.ok(result.warnings.some(msg=>msg.includes('Rótulo')));
});

test('LandXML preserves explicit rectangular structure dimensions and rejects invalid declarations without inventing measures',()=>{
 const a='<Struct name="A"><Center>0 0</Center><RectStruct width="500" length="1.35" thickness="0.1"/></Struct>';
 const b=struct('B','10 0');
 const result=parseLandXML(xml(network('storm',a+b,pipe('<CircPipe diameter="-0.2"/>','length="NaN"')),'<Metric linearUnit="meter" widthUnit="millimeter" diameterUnit="meter"/>'));
 const [first,,tube]=result.features;
 close(first.properties.widthMeters,.5);
 close(first.properties.structureLengthMeters,1.35);
 close(first.properties.thicknessMeters,.1);
 assert.equal(tube.length,10);
 assert.equal(tube.properties.declaredLengthMeters,undefined);
 assert.equal(tube.properties.diameterMeters,undefined);
 assert.ok(result.warnings.some(msg=>msg.includes('inválido')));
});

test('LandXML network import preserves coincident disciplines, metadata and points, never creating road axes',()=>{
 const parsed=parseLandXML(xml(network('water',ends,pipe())+network('storm',ends,pipe('<CircPipe diameter="800"/>'))));
 const base=emptyProject('Exemplo de redes'),source={name:'redes.xml',sha256:'test'};
 const analysis=analyzeCadImport(parsed);
 const roles=resolveCadRoles(parsed,analysis);
 assert.ok(Object.values(roles).every(role=>role==='reference'));
 assert.deepEqual(resolveCadRoles(parsed,analysis,{smart:false}),roles);
 const prepared=prepareCadImport(base,parsed,{roles,classification:analysis.decisions,source});
 const data=validateData(JSON.parse(JSON.stringify(applyCadImport(base,prepared,source))));
 assert.equal(data.roads.length,0);
 assert.equal(data.lots.length,0);
 assert.equal(data.cadDetails.length,6);
 assert.equal(data.cadDetails.filter(f=>f.points.length===1).length,4);
 const tube=data.cadDetails.find(f=>f.source.sourceType==='pipe'&&f.semantic==='drenagem');
 close(tube.properties.diameterMeters,.8);
 assert.equal(tube.source.sourceLengthMeters,20);
 const again=prepareCadImport(data,parsed,{roles,source,confirmedReference:true});
 assert.equal(again.skipped,6);
 const override={...roles,[tube.source.objectId]:'roads'};
 assert.throws(()=>prepareCadImport(base,parsed,{roles:override,source}),/rede|eixo|tubula/i);
});
