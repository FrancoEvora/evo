import test from 'node:test';
import assert from 'node:assert/strict';
import {landHydraulics} from '../src/landHydraulics.js';
import {parseLandXML} from '../src/landxml.js';
import {applyCadImport,prepareCadImport} from '../src/cadImport.js';
import {emptyProject} from '../src/model.js';

function sample(type='storm',center=''){
  const xml=`<LandXML version="1.2"><Units><Metric linearUnit="meter"/></Units>
  <PipeNetworks><PipeNetwork name="Rede 01" pipeNetType="${type}">
    <Structs>
      <Struct name="A" elevRim="30" elevSump="3"><Center>1000 2000 12</Center>
        <Invert refPipe="T" elev="10" flowDir="out"/>
        <Invert refPipe="Outra" elev="50" flowDir="in"/>
      </Struct>
      <Struct name="B" elevRim="31" elevSump="4"><Center>1000 2020 13</Center>
        <Invert refPipe="T" elev="9.5" flowDir="in"/>
      </Struct>
    </Structs>
    <Pipes><Pipe name="T" refStart="A" refEnd="B" slope="12" length="30">${center}</Pipe></Pipes>
  </PipeNetwork></PipeNetworks></LandXML>`;
  const parsed=parseLandXML(xml),source={fileId:'file',sha256:'hash',revision:2},base=emptyProject('Exemplo');
  return applyCadImport(base,prepareCadImport(base,parsed,{source,selected:parsed.features.map(f=>f.id)}),source);
}
const get=data=>landHydraulics(data).get(data.cadDetails[2].id);
const at=(data,index)=>data.cadDetails[index].properties.inverts[0];

test('LandXML usa as cotas da conexão certa e o comprimento horizontal, inclusive em curvas',()=>{
  const data=sample(),tube=data.cadDetails[2];
  assert.deepEqual(get(data),{source:'LandXML · Invert',flow:1,fall:1,grade:.025});
  tube.points.reverse();
  assert.deepEqual(get(data),{source:'LandXML · Invert',flow:-1,fall:-1,grade:.025});
  delete tube.source.sourceLengthMeters;
  assert.ok(Math.abs(get(data).grade-.025)<1e-8);
  delete data.mapReference;
  assert.equal(get(data).grade,null);
  assert.equal(get(data).fall,-1);
  const curved=sample('sanitary','<Center>1010 2010</Center>');
  assert.ok(Math.abs(get(curved).grade-.5/(10*Math.PI))<1e-9);
});

test('separa fluxo e queda, inclusive em água sob pressão e redes niveladas',()=>{
  const data=sample('water'),a=at(data,0),b=at(data,1);
  a.flowDir='in';b.flowDir='out';
  assert.deepEqual(get(data),{source:'LandXML · Invert',flow:-1,fall:1,grade:.025});
  a.elevationMeters=b.elevationMeters=0;
  assert.equal(get(data).grade,0);
  assert.equal(get(data).fall,0);
  assert.equal(get(data).flow,-1);
  delete b.flowDir;
  assert.equal(get(data).flow,-1);
  delete a.flowDir;
  b.elevationMeters=1;
  assert.equal(get(data).flow,0);
  assert.equal(get(data).fall,-1);
  delete a.elevationMeters;
  assert.equal(get(data).grade,null);
  assert.equal(get(data).fall,0);
});

test('direções contraditórias ou bidirecionais nunca geram seta única',()=>{
  const data=sample('sanitary'),a=at(data,0),b=at(data,1);
  for(const dir of ['in','out','inválida']){
    a.flowDir=b.flowDir=dir;
    assert.equal(get(data).flow,0);
    assert.equal(get(data).conflict,true);
  }
  a.flowDir=b.flowDir='both';
  assert.equal(get(data).bidirectional,true);
  assert.equal(get(data).flow,0);
  assert.equal(get(data).grade,.025);
});

test('ignora referências ambíguas, obsoletas ou vindas de arquivo ou rede diferente',()=>{
  const original=sample();
  for(const patch of [
    ([a])=>a.source.fileId='outro',
    ([a])=>a.source.revision=1,
    ([a])=>a.source.sha256='outro',
    ([a])=>a.source.objectId='PipeNetwork:9:Struct:0:A',
    ([a])=>a.properties.network='Outra',
    ([a])=>a.points[0][0]+=1,
    ([a])=>a.points=[],
    ([a])=>a.source.supersededBy='novo',
    ([a])=>a.properties.inverts.push({...a.properties.inverts[0]}),
    rows=>rows.push({...rows[2],id:'duplicado'}),
    rows=>rows.push({...rows[0],id:'duplicado'}),
    ([,,t])=>t.source.format='dwg',
    ([,,t])=>t.source.classification={role:'ignore'},
  ]){
    const data=structuredClone(original);
    patch(data.cadDetails);
    assert.equal(landHydraulics(data).size,0);
  }
  const data=structuredClone(original);
  data.cadSources[0].revision++;
  assert.equal(landHydraulics(data).size,0);
});
