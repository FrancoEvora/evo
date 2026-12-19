import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildVdcPlan,validateScenarios,recoverVdcPlan} from '../src/vdcPlan.js';
import {emptyProject,validateData} from '../src/model.js';
import {estimateAreas} from '../src/areaBudget.js';
import {shiftDay,seedSchedule} from '../src/schedule.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {demoProject} from '../src/demo.js';

const asOf='2026-12-18';
const service=id=>({id,name:'Via '+id,discipline:'Drenagem',target:100,unit:'m',responsible:'Equipe '+id,points:[[0,0],[1,0]]});
const fixture=(ids='ABCD')=>({...emptyProject('CPM'),sections:[...ids].map(service)});
const row=(plan,id)=>plan.rows.find(r=>r.id===id);
const scenario=(overrides,extra={})=>({id:'s',name:'S',overrides,...extra});
const commitment=(sectionId,extra={})=>({sectionId,start:asOf,end:'2026-12-21',id:'p'+sectionId,quantity:100,unit:'m',responsible:'Equipe '+sectionId,...extra});
const budget=(sectionId,extra={})=>({sectionId,id:'r'+sectionId,name:'Tubo',category:'Material',quantity:100,unit:'m',price:37,used:0,stock:15,...extra});
const node=(d,p={},date=asOf)=>buildVdcPlan(d,scenario(p),date);

test('CPM com bifurcação e junção calcula datas inclusivas, folgas e ordem topológica mesmo com lista invertida',()=>{
  const d=fixture('DCBA');
  const p=node(d,{A:{duration:3},B:{predecessors:['A'],duration:4},C:{predecessors:['A'],duration:2},D:{predecessors:['C','B'],duration:1}});
  assert.equal(p.duration,8);
  assert.equal(p.end,'2026-12-25');
  assert.deepEqual(p.criticalIds,['A','B','D']);
  assert.deepEqual(row(p,'A').successors.sort(),['B','C']);
  assert.equal(row(p,'C').earlyStart,'2026-12-21');
  assert.equal(row(p,'C').earlyEnd,'2026-12-22');
  assert.equal(row(p,'C').lateStart,'2026-12-23');
  assert.equal(row(p,'C').lateEnd,'2026-12-24');
  assert.equal(row(p,'C').float,2);
  assert.equal(row(p,'C').freeFloat,2);
  assert.equal(row(p,'D').start,'2026-12-25');
  assert.equal(p.peakCrews,2);
  assert.equal(p.crewDays,10);
  assert.equal(p.conflicts,0);
  assert.equal(p.partial,true);
});

test('Dois caminhos críticos coexistem. Uma liberação posterior cria folga sem deslocar o início do cenário',()=>{
  const d=fixture('ABC');
  const overrides={A:{duration:3},B:{duration:3},C:{duration:2,predecessors:['A','B']}};
  const p=node(d,overrides);
  assert.equal(p.duration,5);
  assert.deepEqual(p.criticalIds,['A','B','C']);
  const delayed=node(d,{...overrides,C:{...overrides.C,release:'2026-12-25',idleRate:150}});
  assert.equal(delayed.duration,9);
  assert.equal(delayed.start,asOf);
  assert.equal(row(delayed,'A').float,4);
  assert.equal(row(delayed,'C').idleDays,0);
  assert.equal(delayed.idleCost,0);
  assert.deepEqual(delayed.criticalIds,['C']);
});

test('Cenário usa o saldo aprovado, diárias adicionais e ociosidade desde a liberação sem alterar a produção',()=>{
  const d=fixture('AB');
  d.entries=[
    {sectionId:'B',id:'1',quantity:20,date:'2026-12-15',state:'approved'},
    {sectionId:'B',id:'2',quantity:10,date:'2026-12-16',state:'pending'},
    {sectionId:'B',id:'3',quantity:15,date:'2026-12-19',state:'approved'},
    {sectionId:'B',id:'4',quantity:30,date:'2026-12-16',state:'rejected'},
  ];
  d.resources=[budget('A'),budget('B')];
  const copy=structuredClone(d);
  const options={A:{duration:4},B:{release:'2026-12-19',predecessors:['A'],crews:2,dailyCost:250,idleRate:80,mobilization:475}};
  const p=node(d,options),b=row(p,'B');
  assert.equal(b.remaining,80);
  assert.equal(b.approved,20);
  assert.ok(Math.abs(b.actualPct-20)<1e-7);
  assert.equal(b.pending,10);
  assert.equal(b.productivity,20);
  assert.equal(b.duration,2);
  assert.equal(b.start,'2026-12-22');
  assert.equal(b.crewCost,500);
  assert.equal(b.idleDays,3);
  assert.equal(b.idleCost,480);
  assert.equal(b.baseCost,3700);
  assert.equal(b.cost,5155);
  assert.equal(b.remainingCost,4415);
  assert.equal(p.cost,8855);
  assert.equal(p.remainingCost,8115);
  assert.equal(b.resources[0].shortage,65);
  assert.equal(p.partial,false);
  assert.deepEqual(d,copy);
  const fixed=node(d,{...options,B:{...options.B,duration:8}});
  assert.equal(row(fixed,'B').duration,8);
  assert.equal(row(fixed,'B').crewCost,2000);
});

test('Concluídos mantêm a última aprovação, não ocupam equipes nem recebem novas diárias',()=>{
  const d=fixture('A');
  d.resources=[budget('A')];
  d.entries=[{date:'2026-12-15',quantity:100,state:'approved',sectionId:'A'}];
  const p=node(d,{A:{crews:3,duration:4,dailyCost:120,mobilization:200,idleRate:40}});
  assert.equal(p.duration,0);
  assert.equal(p.peakCrews,0);
  assert.equal(p.cost,3700);
  assert.equal(p.remainingCost,0);
  assert.equal(row(p,'A').end,'2026-12-15');
  assert.equal(row(p,'A').duration,0);
  assert.deepEqual(p.criticalIds,[]);
});

test('Compromissos com pré-requisito e capacidade governam a sequência, com liberação e remoção explícita de vínculos',()=>{
  const d=fixture('AB');
  d.schedule=[commitment('A',{capacity:10}),commitment('B',{predecessorId:'A',start:'2026-12-24',end:'2026-12-27'})];
  const p=buildVdcPlan(d,null,asOf);
  assert.equal(p.duration,14);
  assert.equal(row(p,'B').idleDays,4);
  assert.equal(row(p,'B').start,'2026-12-28');
  const q=node(d,{B:{predecessors:[],release:''}});
  assert.equal(q.duration,10);
  assert.equal(row(q,'B').start,asOf);
  assert.equal(row(q,'B').float,6);
  assert.equal(d.schedule[1].predecessorId,'A');
});

test('A transferência integral remove a reserva original e sua produtividade',()=>{
  const d=fixture('AB');
  d.schedule=[commitment('B',{predecessorId:'A'}),commitment('B',{id:'new',originId:'pB',start:'2026-12-24',end:'2026-12-25',note:'Remarcado'})];
  const p=node(d);
  assert.equal(row(p,'B').start,'2026-12-24');
  assert.equal(row(p,'B').duration,2);
  assert.equal(row(p,'B').productivity,50);
  assert.deepEqual(row(p,'B').predecessors,[]);
});

test('Um orçamento por trecho se distribui sem repetir o total ou perder centavos',()=>{
  const d=fixture('ABC');
  const selection={target:10,base:10,baseUnit:'m',unit:'m',count:1,items:[{id:'obj',geometry:'geo'}],fileId:'urban'};
  d.workAreas=[{id:'area',number:8,name:'Via',street:'A',selection},{id:'free',number:9,name:'B',street:'B',selection:{...selection,items:[{id:'free-cad',geometry:'free'}]}}];
  d.sections=d.sections.map((s,i)=>({...s,areaId:'area',name:'Via',street:'A',service:'Etapa '+i}));
  d.areaPlan={area:{estimate:{mode:'area',rate:10,source:'Cotação',unit:'m',services:[]}},
    free:{date:'2026-12-20',estimate:{mode:'area',rate:15,source:'Teste',unit:'m',services:[]}}};
  const p=node(validateData(d));
  assert.equal(estimateAreas(d).total,p.cost);
  assert.equal(p.cost,250);
  assert.equal(row(p,'A').baseCost,33.34);
  assert.equal(row(p,'C').baseCost,33.33);
  assert.equal(row(p,'B').fileId,'urban');
  assert.equal(row(p,'free').start,'2026-12-20');
  assert.ok(row(p,'free').estimated);
  assert.ok(row(p,'A').sharedBudget);
});

test('Dependências circulares, inclusive de compromissos anteriores, exigem revisão. A recuperação é independente da obra',()=>{
  const d=fixture();
  d.schedule=[commitment('A',{predecessorId:'C'}),commitment('B',{predecessorId:'A'}),commitment('C',{predecessorId:'B'})];
  assert.throws(()=>node(d),/circular.*T01/);
  const fallback=recoverVdcPlan(d,asOf);
  assert.ok(fallback.recovered);
  assert.ok(fallback.rows.every(r=>!r.predecessors.length));
  assert.equal(d.schedule[0].predecessorId,'C');
  assert.equal(node(d,{A:{predecessors:[]}}).duration,12);
  assert.throws(()=>node(d,{A:{predecessors:['absent']}}),/ausente/);
  assert.throws(()=>validateScenarios([scenario({A:{predecessors:['B']},B:{predecessors:['A']}})]),/circular/);
});

test('Validação trata dias bissextos, datas impossíveis, números fora de faixa e referências inválidas',()=>{
  const d=fixture('A');
  const p=node(d,{A:{duration:3}},'2028-02-28');
  assert.equal(p.end,'2028-03-01');
  assert.throws(()=>node(d,{A:{duration:3}},'9999-12-31'),/calendário/);
  for(const patch of [{duration:1.2},{crews:0},{productivity:NaN},{productivity:0},{idleRate:-1},{release:'2027-02-29'},
    {cost:Infinity},{dailyCost:'0'},{mobilization:null},{predecessors:['B','B']},{predecessors:'A'},{predecessors:['A']},{unknown:2}]){
    assert.throws(()=>validateScenarios([scenario({A:patch})]));
  }
  assert.throws(()=>validateScenarios(null));
  assert.throws(()=>validateScenarios([scenario({}),scenario({})]));
  assert.throws(()=>validateScenarios([scenario(JSON.parse('{"__proto__":{"duration":2}}'))]));
  assert.throws(()=>validateScenarios(Array.from({length:26},(_,i)=>scenario({},{id:String(i)}))));
  validateScenarios(undefined);
  validateScenarios([scenario({A:{productivity:5,predecessors:[],cost:0,release:''}})]);
});

test('A equipe simultânea gera alerta e custo parcial é explícito, sem presumir diária igual a zero',()=>{
  const d=fixture('AB');
  d.sections[1].responsible=d.sections[0].responsible;
  d.resources=[budget('A'),budget('B')];
  const p=node(d,{A:{crews:2}});
  assert.equal(p.conflicts,1);
  assert.equal(p.peakCrews,3);
  assert.equal(p.partial,true);
  const q=node(d,{A:{crews:2,dailyCost:0},B:{predecessors:['A']}});
  assert.equal(q.partial,false);
  assert.equal(q.conflicts,0);
  assert.equal(q.peakCrews,2);
  assert.equal(q.end,shiftDay(q.start,1));
});

test('Demonstração mantém a lógica da via bloqueada e expõe o ganho de uma equipe adicional',()=>{
  const d=enhanceDemo(seedSchedule(demoProject(),asOf),asOf);
  const p=buildVdcPlan(d,null,asOf);
  assert.equal(p.cost,estimateAreas(d).total);
  assert.ok(row(p,'P01').blocked);
  assert.deepEqual(p.criticalIds,['D01','P01']);
  const accelerated=node(d,{P01:{crews:2,dailyCost:1200,mobilization:4500}});
  assert.ok(accelerated.duration<p.duration);
  assert.equal(accelerated.cost-p.cost,12900);
});

test('Prazo vencido sem produção mantém o pré-requisito. Troca de responsável do compromisso vale na simulação',()=>{
  const d=fixture('AB');
  d.schedule=[commitment('A',{responsible:'Equipe terceirizada'}),commitment('B',{start:'2026-12-10',end:'2026-12-12',predecessorId:'A'})];
  const p=node(d);
  assert.equal(row(p,'A').responsible,'Equipe terceirizada');
  assert.equal(row(p,'B').start,'2026-12-22');
  assert.deepEqual(row(p,'B').predecessors,['A']);
  assert.equal(recoverVdcPlan(d,asOf).invalid,true);
});
