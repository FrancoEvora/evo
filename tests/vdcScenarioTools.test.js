import test from 'node:test';
import assert from 'node:assert/strict';
import {axisFor,changeOverride,ganttCSV,normalizeScenario,numericOverride} from '../src/vdcScenarioTools.js';

test('um rascunho não modifica o cenário de origem e distingue vínculos removidos de herdados',()=>{
  const source={id:'s',name:' Alternativa ',overrides:{a:{duration:5,predecessors:['b']}}};
  const changed=changeOverride(source,'a',{duration:'',predecessors:[],release:'',dailyCost:'0',productivity:'12,5'});
  assert.deepEqual(normalizeScenario(changed),{id:'s',name:'Alternativa',overrides:{
    a:{release:'',predecessors:[],dailyCost:0,productivity:12.5}
  }});
  assert.deepEqual(normalizeScenario(changeOverride(changed,'a',null)).overrides,{});
  assert.deepEqual(source.overrides.a,{duration:5,predecessors:['b']});
  assert.deepEqual(changeOverride(source,'a',{duration:undefined}).overrides.a,{predecessors:['b']});
});

test('as premissas aceitam números do teclado brasileiro e rejeitam formatos ambíguos',()=>{
  assert.equal(numericOverride(' 1.234.567,89 '),1234567.89);
  assert.equal(numericOverride('0.25'),0.25);
  assert.equal(numericOverride(',5'),.5);
  assert.equal(numericOverride(''),undefined);
  for(const s of ['-1','12.34,56','1,2,3','3%','abc'])assert.throws(()=>numericOverride(s),/valores/);
});

test('o eixo mantém a escala e inclui o dia de entrega, mesmo na mudança do ano',()=>{
  const rows=[{start:'2026-12-30',end:'2027-01-02'}];
  const axis=axisFor(rows,'2026-12-31','2027-01-01',1);
  assert.equal(axis.days,4);
  assert.equal(axis.offset('2027-01-01'),50);
  assert.equal(axis.ticks.at(-1).label,'02/01');
  assert.equal(axisFor([],null,null,1),null);
  assert.ok(axisFor([],'2026-01-01','2099-12-31',8).ticks.length<=40);
});

test('a exportação identifica os serviços anteriores e protege nomes de fórmulas de planilha',()=>{
  const plan={asOf:'2026-12-18',partial:true,rows:[
    {id:'a',code:'T01',name:'Av. Santos',service:'Base',cost:501.25,predecessors:[]},
    {id:'b',code:'T02',name:'=1+1',service:'Capa',predecessors:['a']}
  ]};
  const csv=ganttCSV('Teste',plan);
  assert.equal(csv.charCodeAt(0),0xfeff);
  const [,a,b]=csv.split('\r\n');
  assert.match(a,/"501,25"/);
  assert.match(b,/"T01 · Av. Santos · Base"/);
  assert.match(b,/"'=1\+1"/);
  assert.match(b,/"Parcial"$/);
});
