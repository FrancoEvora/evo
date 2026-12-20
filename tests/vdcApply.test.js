import {test} from 'node:test';
import assert from 'node:assert/strict';
import {demoVdc} from '../src/vdcDemo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {demoProject} from '../src/demo.js';
import {seedSchedule} from '../src/schedule.js';
import {fieldOrder} from '../src/fieldOrder.js';
import {buildTimeline} from '../src/timeline.js';
import {emptyProject,validateData} from '../src/model.js';
import {publicationOptions,previewPublication,confirmPublication} from '../src/vdcApply.js';

const today='2026-12-20';
function project(overrides={A:{duration:2}}){
  return {...emptyProject('Obra'),sections:Object.keys(overrides).map(id=>({id,name:'Trecho '+id,
    discipline:'Drenagem',target:100,unit:'m',responsible:'Equipe '+id,points:[[0,0],[1,1]]})),
    vdc:{scenarios:[{id:'test',name:'Proposta',overrides}]}};
}
const order=(id,start,end,quantity=20)=>({id,sectionId:'A',start,end,quantity,unit:'m',responsible:'Equipe A',note:'Manter'});
const options=data=>publicationOptions(data,'test',today).rows;
const preview=(data,...edits)=>previewPublication(data,'test',edits,today);

test('Demo · apenas propostas marcadas seguem para a ordem do dia e o cronograma, sem alterar o cenário nem a referência',()=>{
  const data=demoVdc(enhanceDemo(seedSchedule(demoProject())));
  const before=structuredClone(data);
  const id='demo-reforco';
  const selected=publicationOptions(data,id).rows.filter(r=>r.differs&&!r.lock).map(r=>({id:r.row.id}));
  assert.ok(selected.length);
  const review=previewPublication(data,id,selected);
  assert.deepEqual(data,before);
  const next=confirmPublication(review,data);
  validateData(next);
  assert.equal(next.schedule.length,data.schedule.length+review.created);
  assert.equal(review.updated+review.created,selected.length);
  assert.deepEqual(next.entries,data.entries);
  assert.deepEqual(next.resources,data.resources);
  assert.deepEqual(next.vdc,data.vdc);
  for(const {input} of review.changes){
    assert.ok(fieldOrder(next,input.start).orders.some(o=>o.sectionId===input.sectionId&&o.start===input.start));
    assert.ok(buildTimeline(next).rows.some(r=>r.id===input.sectionId&&r.intervals.some(p=>p.start===input.start)));
  }
});

test('A medição pendente e a aprovada reduzem o saldo. A ordem em curso só reserva a parcela ainda não medida',()=>{
  const data=project();
  data.entries=[{sectionId:'A',id:'1',date:'2026-12-15',state:'approved',quantity:34},
    {sectionId:'A',id:'2',date:today,state:'pending',quantity:18}];
  data.schedule=[order('anterior','2026-12-14','2026-12-18',60)];
  assert.equal(options(data)[0].free,48);
  assert.throws(()=>preview(data,{id:'A',quantity:49}),/48 m/);
  data.schedule.push(order('ativa',today,'2026-12-22',40));
  const row=options(data)[0];
  assert.equal(row.free,26);
  assert.equal(row.earliest,'2026-12-23');
  assert.throws(()=>preview(data,{id:'A',start:today}),/iniciados/);
  const review=preview(data,{id:'A'});
  assert.deepEqual(review.next.schedule.slice(0,2),data.schedule);
  assert.equal(review.next.schedule.at(-1).quantity,26);
  assert.deepEqual(review.next.entries,data.entries);
});

test('Ajuste parcial altera a ordem futura pelo mesmo ID e preserva a observação, sem aplicar o segundo serviço',()=>{
  const data=project({A:{duration:2},B:{duration:1}});
  data.schedule=[order('futura','2026-12-28','2026-12-29')];
  const rev=preview(data,{id:'A',responsible:'Nova equipe',start:'2026-12-23',end:'2026-12-24',quantity:'19,5'});
  assert.equal(rev.updated,1);
  assert.equal(rev.next.schedule.length,1);
  const [saved]=rev.next.schedule;
  assert.equal(saved.id,'futura');
  assert.equal(saved.note,'Manter');
  assert.equal(saved.quantity,19.5);
  assert.equal(saved.responsible,'Nova equipe');
  assert.equal(rev.dates[0].date,saved.start);
  assert.throws(()=>confirmPublication(rev,{...data},today),/mudou/);
  assert.throws(()=>confirmPublication(rev,data,'2026-12-21'),/mudou/);
  assert.equal(confirmPublication(rev,data,today),rev.next);
});

test('Impedimentos, ordens parceladas e reprogramadas ficam intactos',()=>{
  const data=project();
  const first=order('futura','2026-12-28','2026-12-29');
  data.schedule=[{...first,blocked:true,reason:'Chuva'}];
  assert.throws(()=>preview(data,{id:'A'}),/impedimento/);
  data.schedule=[first,order('outra','2026-12-30','2026-12-31')];
  assert.throws(()=>preview(data,{id:'A'}),/parceladas/);
  data.schedule=[order('origem','2026-12-09','2026-12-10'),{...first,originId:'origem'}];
  assert.throws(()=>preview(data,{id:'A'}),/reprogramadas/);
});

test('Vínculos simultâneos incompatíveis e entrega fora da sequência bloqueiam o lote inteiro',()=>{
  const data=project({A:{duration:1},B:{predecessors:['A']},C:{predecessors:['A','B']}});
  assert.throws(()=>preview(data,{id:'A'},{id:'C'}),/pré-requisito/);
  assert.throws(()=>preview(data,{id:'A'},{id:'B',start:today}),/começar após/);
  const review=preview(data,{id:'A'},{id:'B'});
  assert.equal(review.next.schedule[1].predecessorId,'A');
  assert.ok(review.changes[1].warnings.some(s=>s.includes('impedida')));
  assert.equal(data.schedule,undefined);
});

test('A revisão mostra equipe compartilhada e pico. Dados incompletos não geram compromisso',()=>{
  const data=project({A:{duration:2},B:{duration:2}});
  data.vdc.goals={crews:1};
  assert.throws(()=>publicationOptions(data,'inexistente',today),/cenário salvo/);
  assert.throws(()=>preview(data),/Marque/);
  assert.throws(()=>preview(data,{id:'A',responsible:'A definir'}),/responsável/);
  assert.throws(()=>preview(data,{id:'A'},{id:'A'}),/repetido/);
  const review=preview(data,{id:'A'},{id:'B',responsible:'Equipe A'});
  assert.ok(review.changes.every(c=>c.warnings.some(s=>s.includes('Responsável'))));
  assert.equal(review.peak,2);
  assert.equal(review.limit,1);
});

test('Um segundo acesso não amplia uma capacidade agregada nem duplica ordens já aplicadas',()=>{
  const data=project({A:{duration:2,crews:2,release:'2026-12-24'}});
  data.schedule=[{...order('original','2026-12-28','2026-12-29'),capacity:12}];
  const result=preview(data,{id:'A'}).next;
  assert.equal(result.schedule[0].capacity,12);
  assert.equal(options(result)[0].differs,false);
  assert.throws(()=>preview(result,{id:'A'}),/igual à proposta/);
});

test('A inversão completa de dependências é atômica e o recorte circular é recusado',()=>{
  const data=project({A:{duration:1,predecessors:['B']},B:{duration:1,predecessors:[]}});
  data.schedule=[order('1','2026-12-22','2026-12-22'),{...order('2','2026-12-23','2026-12-23'),sectionId:'B',predecessorId:'A'}];
  assert.throws(()=>preview(data,{id:'A'}),/circular|ciclo/);
  const next=preview(data,{id:'A'},{id:'B'}).next;
  assert.equal(next.schedule.find(c=>c.id==='1').predecessorId,'B');
  assert.equal(next.schedule.find(c=>c.id==='2').predecessorId,'');
});

test('A sugestão ajusta o serviço seguinte quando uma ordem em curso estende o prazo de liberação',()=>{
  const data=project({A:{duration:1},B:{duration:2,predecessors:['A']}});
  data.schedule=[order('ativa',today,'2026-12-22')];
  const proposal=preview(data,{id:'A'},{id:'B'});
  const b=proposal.changes[1];
  assert.equal(b.input.start,'2026-12-24');
  assert.equal(b.input.end,'2026-12-25');
  assert.equal(b.shifted,true);
});
