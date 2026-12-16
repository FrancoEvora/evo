import test from 'node:test';
import assert from 'node:assert/strict';
import {readableStreet,sectionLabels} from '../src/sectionLabels.js';
import {generateSections,applyGenerated} from '../src/roads.js';
import {emptyProject} from '../src/model.js';

test('códigos seguem a ordem integral, mesmo quando os nomes e disciplinas se repetem',()=>{
  const sections=Array.from({length:1000},(_,i)=>Object.freeze({
    id:'id'+i,street:'Rua 03',name:'Rua 03 • trecho 01',discipline:i%2?'Energia':'Drenagem'
  }));
  const map=sectionLabels(Object.freeze(sections));
  assert.equal(map.size,1000);
  assert.equal(map.get('id0').code,'T01');
  assert.equal(map.get('id1').code,'T02');
  assert.equal(map.get('id99').code,'T100');
  assert.equal(map.get('id999').code,'T1000');
  assert.equal(new Set([...map.values()].map(x=>x.code)).size,1000);
});

test('os nomes da prévia e dos trechos gravados são iguais, sem códigos de desenho nem UUIDs',()=>{
  const project={...emptyProject('Teste'),mapReference:{metersPerUnit:1},roads:[
    {id:'a',name:'F1-HZ-EIXO · 124880',points:[[0,0],[47.89,0]]},
    {id:'b',name:'AVENIDA DR. DAS FLORES',points:[[0,50],[10,50]]},
    {id:'c',name:'_C-AEIXO · 508F6',points:[[0,60],[324,60]]}
  ]};
  const {candidates}=generateSections(project);
  const preview=sectionLabels(candidates.map(c=>({...c,id:c.key})));
  const saved=applyGenerated(project,candidates);
  const before=structuredClone(saved);
  const labels=sectionLabels(saved.sections);
  assert.deepEqual([...labels.values()],[...preview.values()]);
  assert.deepEqual([...labels.values()],[
    {code:'T01',name:'Trecho 01',street:'',subtitle:'Drenagem · 47,89 m'},
    {code:'T02',name:'AVENIDA DR. DAS FLORES',street:'AVENIDA DR. DAS FLORES',subtitle:'Drenagem · 10 m'},
    {code:'T03',name:'Trecho 03',street:'',subtitle:'Drenagem · 324 m'}
  ]);
  assert.deepEqual(saved,before);
});

test('camadas, identificadores e marcadores genéricos não são apresentados como vias',()=>{
  const names=['F1-HZ-EIXO','_C-AEIXO','C-ROAD-CENTERLINE','Eixo 02','0 · ABC/3CF/3','e73b15',
    'deadbeef-1234-4aef-9876-0123456789ab','Alignment 1','Alinhamento - (2)','A classificar','Sem identificação'];
  for(const text of names){
    assert.equal(readableStreet({name:text}),'');
    const label=sectionLabels([{id:'s',street:text,name:text}]).get('s');
    assert.deepEqual(label,{code:'T01',name:'Trecho 01',street:'',subtitle:''},text);
  }
  assert.equal(readableStreet({name:' Rua 05 '}),'Rua 05');
  assert.equal(readableStreet({name:'Eixo Monumental'}),'Eixo Monumental');
});

test('renomear rua ou trecho substitui a identificação automática sem repetir a disciplina',()=>{
  const labels=sectionLabels([
    {id:'a',street:'Av. Áurea de Almeida',name:'_C-AEIXO · 507F1 • trecho 01'},
    {id:'b',street:'Rua 03',name:'Drenagem • trecho C3–C4',discipline:'Drenagem'},
    {id:'c',street:'F1-HZ-EIXO · 12488A',name:' Travessia   da rede ',discipline:'Drenagem'},
    {id:'d',name:'Alameda das Acácias • trecho 01'},
    {id:'e',name:'Drenagem da praça',street:'MG-190',discipline:'Drenagem'},
    {id:'f',street:'R. 06',name:'Trecho 01',discipline:'Pavimentação'},
    {id:'g',street:'R. 06',name:'Travessia sul • trecho 02',discipline:'Drenagem'}
  ]);
  assert.equal(labels.get('a').name,'Av. Áurea de Almeida');
  assert.deepEqual(labels.get('b'),{code:'T02',street:'Rua 03',name:'Trecho C3–C4',subtitle:'Drenagem'});
  assert.equal(labels.get('c').name,'Travessia da rede');
  assert.equal(labels.get('c').street,'');
  assert.equal(labels.get('d').street,'Alameda das Acácias');
  assert.equal(labels.get('e').name,'Drenagem da praça');
  assert.equal(labels.get('e').street,'MG-190');
  assert.equal(labels.get('f').name,'R. 06');
  assert.equal(labels.get('g').name,'Travessia sul • trecho 02');
});

test('extensão vem somente de medida em metros, nunca da meta da obra ou dos pixels',()=>{
  function subtitle(lengthMeters){
    return sectionLabels([{id:'a',lengthMeters,target:150,unit:'m',points:[[0,0],[10,10]]}]).get('a').subtitle;
  }
  for(const n of [null,undefined,0,-30,NaN,Infinity])assert.equal(subtitle(n),'');
  assert.equal(subtitle(1234.567),'1.234,57 m');
  assert.equal(subtitle(.004),'< 0,01 m');
});
