import test from 'node:test';
import assert from 'node:assert/strict';
import {axisReview} from '../src/axisReview.js';

const road=(end=80)=>({name:'Rua das Flores',points:[[0,0],[end,10]]});
const block=x=>({
  semantic:'quadra',closed:true,source:{discipline:'urbanismo'},
  points:[[x,2],[x+6,2],[x+6,8],[x,8],[x,2]]
});
const blocks=[2,14,26,38,50,62].map(block);

test('avisa quando a fonte escolhida concentra os eixos em um único setor',()=>{
  const data={roads:[road(21),road()],cadDetails:blocks};
  const snapshot=structuredClone(data);
  const {warnings}=axisReview(data,[data.roads[0]]);
  assert.equal(warnings.length,1);
  assert.match(warnings[0],/4 de 6 quadras/);
  assert.deepEqual(axisReview(data,[data.roads[1]]),{warnings:[],unnamed:0,short:0});
  assert.deepEqual(axisReview(data),{warnings:[],unnamed:0,short:0});
  assert.deepEqual(data,snapshot);
});

test('na ausência de quadras suficientes, usa lotes e descarta referências de outras disciplinas',()=>{
  const lot=x=>({...block(x),semantic:''});
  const data={
    roads:[road(21)],lots:[2,14,26,38,50,62].map(lot),
    cadDetails:[block(10),block(11),{...block(12),closed:false},...blocks.map(b=>({...b,source:{discipline:'drenagem'}}))]
  };
  assert.match(axisReview(data).warnings[0],/4 de 6 lotes/);
  assert.deepEqual(axisReview({...data,lots:[]}).warnings,[]);
});

test('legenda, curvas de nível, fundo e uma quadra isolada não bastam para acusar concentração',()=>{
  const data={roads:[road()],cadDetails:[
    ...blocks,block(2000),
    {...block(2300),source:{discipline:'terraplanagem'}},
    {...block(2100),semantic:'verde'},{...block(2600),semantic:''}
  ],sourceExtent:[-900,-900,8000,9500]};
  assert.deepEqual(axisReview(data).warnings,[]);
  assert.deepEqual(axisReview(data,[]),{warnings:[],short:0,unnamed:0});
  assert.deepEqual(axisReview({}),{warnings:[],short:0,unnamed:0});
});

test('detecta eixos inteiros menores que um metro, sem medir pixel nem fragmentos de uma curva',()=>{
  const base={name:'Rua Alfa',points:[[0,0],[.1,.1]]};
  const roads=[
    {...road(),source:{sourceLengthMeters:.2}},
    {...base,source:{sourceLengthMeters:1}},
    {...base,chainageMeters:[0,2]},
    {...base,chainageMeters:[0,.3]},
    {...base,points:[[0,0],[.1,0],[.2,0],[.3,0],[.5,0]]},
    {...base,source:{sourceLengthMeters:null}}
  ];
  const unknown=axisReview({roads});
  assert.equal(unknown.short,2);
  assert.match(unknown.warnings[0],/2 eixos com menos de 1 m/);
  assert.equal(axisReview({roads,mapReference:{metersPerUnit:2}}).short,3);
});

test('identifica nomes de via ausentes sem transformar referências técnicas em nomes',()=>{
  const roads=['Rua A','Alameda da Praça','C-EIXO · ABC1','EIXO',''].map(name=>({...road(),name}));
  const result=axisReview({roads});
  assert.equal(result.unnamed,3);
  assert.equal(result.short,0);
  assert.match(result.warnings[0],/3 de 5 eixos sem nome/);
  assert.doesNotMatch(result.warnings[0],/ABC1/);
});
