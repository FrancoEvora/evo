import test from 'node:test';
import assert from 'node:assert/strict';
import {streetMatches} from '../src/streetMatch.js';

const street=(name='Rua A',x=0,X=10)=>({
  name,layer:'POLIGONO-RUAS',closed:true,
  points:[[x,-1],[X,-1],[X,1],[x,1],[x,-1]]
});
const section=(points=[[0,0],[10,0]])=>({id:'s',street:'EIXO · 0F',points,lengthMeters:10});
const match=(items,s=section())=>streetMatches([s],items).get(s.id);

test('sugere nome real pelo comprimento sem alterar os trechos ou o desenho',()=>{
  const s=section([[-2,0],[3,0],[3,0],[8,0]]);
  const item={...street('Avenida  Área Verde'),layer:undefined,source:{layer:'Polígonos de Vias'}};
  const before=structuredClone([s,item]);
  const result=streetMatches([s],[item]);
  assert.ok(result instanceof Map);
  assert.deepEqual(result.get('s'),{name:'Avenida Área Verde',share:.8});
  assert.deepEqual([s,item],before);
  assert.deepEqual(match([item],section([...s.points].reverse())),result.get('s'));
});

test('peso segue a extensão, não a quantidade de vértices nem o ponto médio',()=>{
  const crowded=Array.from({length:100},(_,i)=>[i/100,0]);
  const s=section([...crowded,[10,0]]);
  assert.equal(match([street('Rua A',0,2)],s),undefined);
  assert.deepEqual(match([street('Rua B',2,10)],s),{name:'Rua B',share:.8});
  assert.equal(match([street('Rua A',2,8)]),undefined);
});

test('recorta todas as entradas e saídas de um contorno côncavo',()=>{
  const u={...street(),points:[[0,1],[0,-1],[10,-1],[10,1],[6,1],[6,-.5],[4,-.5],[4,1],[0,1]]};
  assert.equal(match([u]).share,.8);
  const wider={...u,points:[[0,1],[0,-1],[10,-1],[10,1],[8,1],[8,-.5],[2,-.5],[2,1],[0,1]]};
  assert.equal(match([wider]),undefined);
});

test('toque em vértice, trajeto sobre a borda e contato pontual não atribuem rua',()=>{
  assert.equal(match([street()],section([[0,1],[5,1],[10,1]])),undefined);
  assert.equal(match([street()],section([[-1,0],[0,1],[1,2]])),undefined);
  assert.equal(match([street()],section([[-1,0],[0,0]])),undefined);
  const diagonal=section([[0,-1],[10,1]]);
  assert.equal(match([street()],diagonal).share,1);
  const partial=section([[0,0],[9,0],[9,1],[10,1]]);
  assert.ok(Math.abs(match([street()],partial).share-10/11)<1e-10);
});

test('ignora empate, concorrente expressiva e sobreposição mesmo quando uma via cobre todo o trecho',()=>{
  assert.equal(match([street('Rua A',0,5),street('Rua B',5,10)]),undefined);
  assert.equal(match([street('Rua A',0,7.5),street('Rua B',7.5,10)]),undefined);
  for(const items of [[street(),street('Rua B',3,4)],[street('Rua B',3,4),street()]]){
    assert.equal(match(items),undefined);
  }
  assert.deepEqual(match([street('Rua A',0,9),street('Rua B',9,10)]),{name:'Rua A',share:.9});
});

test('rejeita nomes técnicos, textos, lotes, símbolos e contornos abertos',()=>{
  for(const change of [{layer:'A-LOTES'},{layer:'TEXTOS DE RUAS'},{layer:'EIXOS VIAS'},
    {source:{entityType:'CIRCLE'}},{closed:false},{name:'Rua · 1A7'},{name:'POLÍGONO-RUAS · FB'},
    {name:'Quadra C'}, {name:'Avenida'}, {name:'Rua X · 23B'}]){
    assert.equal(match([{...street(),...change}]),undefined);
  }
});

test('ignora fragmentos submétricos, linhas degeneradas e geometria inválida',()=>{
  const s=section();
  for(const lengthMeters of [.07,-1,Number.NaN,0,Infinity]){
    assert.equal(match([street()],{...s,lengthMeters}),undefined);
  }
  assert.equal(match([street()],section([[1,0],[1,0]])),undefined);
  assert.equal(match([street()],section([[0,0],[NaN,0]])),undefined);
  assert.equal(match([{...street(),points:[[0,0],null,[3,1]]}]),undefined);
  assert.equal(streetMatches([s]).size,0);
  assert.equal(streetMatches([], [street()]).size,0);
});

test('trabalha por trecho, respeita nomes distintos e descarta contornos distantes',()=>{
  const a={...section(),id:'primeiro'};
  const b={...section([[12,0],[18,0]]),id:'segundo'};
  const far=Array.from({length:500},(_,i)=>street('Rua distante',100+i,200+i));
  const m=streetMatches([a,b],[...far,street('Av. Aurora'),street('Rua 8',10,20)]);
  assert.deepEqual([...m],[['primeiro',{name:'Av. Aurora',share:1}],['segundo',{name:'Rua 8',share:1}]]);
});
