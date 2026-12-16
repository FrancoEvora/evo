import test from 'node:test';
import assert from 'node:assert/strict';
import {demoProject} from '../src/demo.js';
import {emptyProject} from '../src/model.js';
import {
  dayCount, removeCommitment, saveCommitment, scheduleAllowance, scheduleCSV,
  seedSchedule, shiftDay, validateSchedule, weeklySchedule
} from '../src/schedule.js';

const asOf = '2026-12-16';
const makeProject = () => ({
  ...emptyProject('Conferência'),
  sections:['A','B','C'].map(id=>({id,name:'Trecho '+id,unit:'m',points:[],target:100,responsible:'Equipe 1'})),
  resources:[{sectionId:'A',id:'r1',name:'Tubos',category:'Material',unit:'m',quantity:150,stock:10,used:15}]
});
const plan = (changes={}) => ({
  id:'d1',sectionId:'A',responsible:'Equipe 1',quantity:60,unit:'m',start:'2026-12-14',end:asOf,...changes
});
const entry = (state, quantity, date=asOf,sectionId='A') => ({state,quantity,date,sectionId});
const insert = (data,changes={}) => saveCommitment(data,plan({id:undefined,...changes}),asOf);

test('Dados legados continuam válidos. Semana de segunda a domingo atravessa o ano.',()=>{
  const data = makeProject();
  assert.equal(validateSchedule(data),data);
  const w = weeklySchedule(data,'2027-01-03');
  assert.equal(w.start,'2026-12-28');
  assert.equal(w.end,'2027-01-03');
  assert.equal(w.days.length,7);
  assert.equal(w.total,0);
  assert.equal(w.ppc,null);
  assert.equal(dayCount(w.start,w.end),7);
  assert.equal(shiftDay('2028-02-28',1),'2028-02-29');
});

test('PPC usa somente períodos encerrados e registros aprovados pela data executada.',()=>{
  const data = makeProject();
  data.schedule = [plan({end:'2026-12-15'}),plan({id:'d2',start:asOf,quantity:20}),
    plan({id:'d3',sectionId:'B',end:'2026-12-15'})];
  data.entries = [
    entry('approved',10,'2026-12-13'),entry('approved',35,'2026-12-14'),entry('approved',25,'2026-12-15'),
    entry('pending',20),entry('rejected',999),entry('approved',60,'2026-12-17'),
    entry('pending',60,'2026-12-15','B')
  ];
  const w = weeklySchedule(data,asOf);
  assert.equal(w.total,3);
  assert.equal(w.completed,1);
  assert.equal(w.closed,2);
  assert.equal(w.late,1);
  assert.equal(w.dueToday,1);
  assert.equal(w.ppc,50);
  assert.equal(w.rows[0].approved,60);
  const progress = w.rows.find(r=>r.id==='d2');
  assert.equal(progress.approved,0);
  assert.equal(progress.pending,20);
  assert.equal(progress.remaining,0);
  assert.equal(progress.complete,false);
});

test('Compromisso que atravessa semanas só entra no PPC na semana da entrega.',()=>{
  const data=makeProject();
  data.schedule=[plan({start:'2026-12-13',end:'2026-12-15'})];
  data.entries=[entry('approved',30,'2026-12-13'),entry('approved',30,'2026-12-15')];
  const prior=weeklySchedule(data,asOf,'2026-12-13');
  assert.equal(prior.total,1);
  assert.equal(prior.ppc,null);
  assert.equal(weeklySchedule(data,asOf).ppc,100);
});

test('Validação impede sobreposições, datas inválidas, inconsistência de unidade e impedimento vazio.',()=>{
  const data=makeProject();
  for(const bad of [
    {quantity:'10'},{quantity:-1},{quantity:0},{quantity:101},{unit:'m²'},{id:''},{start:'2026-02-29'},
    {sectionId:'X'},{predecessorId:'A'},{predecessorId:'X'},{originId:'X'},{blocked:true,reason:' '},
    {responsible:' '},{end:'2026-12-13'},{capacity:0},{capacity:Infinity}
  ])assert.throws(()=>validateSchedule({...data,schedule:[plan(bad)]}));
  assert.throws(()=>validateSchedule({...data,schedule:[plan(),plan({id:'d2',start:asOf})]}),/intervalo/);
  assert.throws(()=>validateSchedule({...data,schedule:[plan(),plan()]}),/duplicado/);
  assert.throws(()=>validateSchedule({...data,schedule:{}}),/inválido/);
});

test('Reserva apenas o saldo por fazer e desconta pendências sem duplicar produção do intervalo.',()=>{
  const data=makeProject();
  data.entries=[entry('approved',10,'2026-12-13'),entry('approved',10),entry('pending',5),entry('rejected',25)];
  const next=insert(data);
  assert.equal(data.schedule,undefined);
  const proposed={start:'2026-12-17',end:'2026-12-18',sectionId:'A'};
  const a=scheduleAllowance(next,proposed,asOf);
  assert.equal(a.reserved,45);
  assert.equal(a.remaining,75);
  assert.equal(a.maximum,30);
  assert.throws(()=>insert(next,{...proposed,quantity:31}),/saldo/);
  const ok=insert(next,{...proposed,quantity:30});
  assert.equal(ok.schedule.length,2);
  ok.entries.push(entry('approved',2,'2026-12-12'));
  assert.ok(weeklySchedule(ok,asOf).rows.every(r=>r.overBooked));
});

test('Ritmo e estimativa de estoque usam somente quantidade que falta lançar e dias restantes.',()=>{
  const data=makeProject();
  data.entries=[entry('approved',20),entry('pending',10)];
  const next=insert(data,{end:'2026-12-17',capacity:10});
  const r=weeklySchedule(next,asOf).rows[0];
  assert.equal(r.remaining,30);
  assert.equal(r.pace,15);
  assert.equal(r.daysLeft,2);
  assert.equal(r.overCapacity,true);
  assert.equal(r.shortage,true);
  assert.equal(r.materials[0].demand,45);
  assert.equal(r.materials[0].missing,35);
  assert.equal(data.resources[0].stock,10);
});

test('Dependências liberam a atividade após aprovação total e não admitem ciclos.',()=>{
  const data=insert(makeProject(),{predecessorId:'B'});
  data.entries=[entry('pending',100,asOf,'B')];
  assert.equal(weeklySchedule(data,asOf).blocked,1);
  data.entries=[];
  assert.throws(()=>insert(data,{sectionId:'B',predecessorId:'A'}),/circular/);
  const next=insert(data,{sectionId:'B',predecessorId:'C'});
  assert.throws(()=>insert(next,{sectionId:'C',predecessorId:'A'}),/circular/);
  data.entries=[entry('approved',100,asOf,'B')];
  assert.equal(weeklySchedule(data,asOf).blocked,0);
  data.sections[0].blocked=true;
  data.sections[0].blockReason='Chuva';
  assert.equal(weeklySchedule(data,asOf).rows[0].reason,'Chuva');
});

test('Edição preserva meta e datas quando já há produção. Exclusão respeita medições e encerramentos.',()=>{
  const data=makeProject();
  data.sections[0].needsQuantityReview=true;
  assert.throws(()=>insert(data),/quantitativo/);
  data.sections[0].needsQuantityReview=false;
  const next=insert(data);
  const p=next.schedule[0];
  assert.equal(removeCommitment(next,p.id,asOf).schedule.length,0);
  next.entries=[entry('approved',20)];
  assert.throws(()=>removeCommitment(next,p.id,asOf),/produção/);
  assert.throws(()=>saveCommitment(next,{...p,quantity:20},asOf),/produção/);
  const blocked=saveCommitment(next,{...p,blocked:true,reason:'Chuva'},asOf);
  assert.equal(weeklySchedule(blocked,asOf).blocked,1);
  assert.equal(next.schedule[0].blocked,false);
});

test('Reprogramação do saldo mantém histórico de atraso e exige justificativa.',()=>{
  const data=makeProject();
  data.schedule=[plan({end:'2026-12-15'})];
  data.entries=[entry('approved',20,'2026-12-15')];
  assert.throws(()=>saveCommitment(data,{...data.schedule[0],end:asOf},asOf),/encerrados/);
  assert.throws(()=>insert(data,{start:asOf,originId:'d1'}),/reprogramação/);
  const next=insert(data,{start:asOf,originId:'d1',quantity:40,note:'Retomar após a chuva'});
  const w=weeklySchedule(next,asOf);
  assert.equal(w.ppc,0);
  assert.equal(w.late,1);
  assert.equal(w.rows[1].originId,'d1');
  assert.equal(w.rows[1].approved,0);
  assert.equal(data.schedule.length,1);
});

test('CSV preserva acentuação e trata entradas que poderiam ser fórmulas.',()=>{
  const d=insert(makeProject(),{responsible:'=cmd',note:'Ação "A"'});
  const csv=scheduleCSV(weeklySchedule(d,asOf).rows);
  assert.equal(csv.charCodeAt(0),0xfeff);
  assert.match(csv,/'=cmd/);
  assert.match(csv,/Ação ""A""/);
});

test('Amostra limitada à demonstração, idempotente e válida em qualquer dia da semana.',()=>{
  const data=makeProject();
  assert.equal(seedSchedule(data,asOf),data);
  const demo=demoProject();
  delete demo.schedule;
  const copy=structuredClone(demo);
  for(let n=0;n<7;n++){
    const day=shiftDay('2026-12-14',n);
    const example=validateSchedule(seedSchedule(demo,day));
    assert.equal(seedSchedule(example,day),example);
    assert.equal(weeklySchedule(example,day).total,7);
    assert.ok(weeklySchedule(example,day).rows.some(r=>r.pending));
  }
  assert.deepEqual(demo,copy);
});

test('Estoque é alocado em ordem cronológica e não é prometido duas vezes.',()=>{
  const data=makeProject();
  data.resources[0].stock=40;
  const first=insert(data,{quantity:20});
  const next=insert(first,{start:'2026-12-17',end:'2026-12-17',quantity:20});
  const [a,b]=weeklySchedule(next,asOf).rows;
  assert.equal(a.materials[0].available,40);
  assert.equal(a.materials[0].missing,0);
  assert.equal(b.materials[0].available,10);
  assert.equal(b.materials[0].missing,20);
  next.resources[0].stock=undefined;
  assert.equal(weeklySchedule(next,asOf).rows[0].materials[0].missing,null);
});

test('Média usa dias distintos com aprovação e preserva o saldo já reprogramado.',()=>{
  const data=makeProject();
  data.schedule=[plan({end:'2026-12-15'})];
  data.entries=[entry('approved',8,'2026-12-14'),entry('approved',10,'2026-12-14'),entry('approved',2,'2026-12-15')];
  const replan=insert(data,{start:asOf,quantity:35,originId:'d1',note:'Reforço de equipe'});
  const old=weeklySchedule(replan,asOf).rows[0];
  assert.equal(old.balance.average,10);
  assert.equal(old.transferred,35);
  assert.equal(old.transferable,5);
  assert.throws(()=>insert(replan,{start:'2026-12-17',end:'2026-12-18',quantity:6,originId:'d1',note:'Esperar'}),/saldo/);
});
