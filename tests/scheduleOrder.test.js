import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {orderDraft,saveFieldOrder} from '../src/scheduleOrder.js';
import {fieldOrder} from '../src/fieldOrder.js';
import {setAreaDate} from '../src/areaPlan.js';

const now='2026-12-20',future='2026-12-23',later='2026-12-26',past='2026-12-15';
const service={id:'s',name:'Rua A',points:[],service:'Rede coletora',responsible:'Equipe A',unit:'m',target:500};
function project(){
  return {...emptyProject('Obra'),sections:[{...service}],areaPlan:{s:{date:future}}};
}

test('Previsão salva não gera ordem. Programar herda data, equipe e saldo e respeita meta percentual.',()=>{
  const data=project();
  const draft=orderDraft(data,service,{now});
  assert.equal(fieldOrder(data,future,now).orders.length,0);
  assert.deepEqual(draft,{sectionId:'s',start:future,end:future,responsible:'Equipe A',quantity:500});
  const next=saveFieldOrder(data,{...draft,quantity:undefined,percentage:'20'},now);
  const result=fieldOrder(next,future,now);
  assert.equal(result.areas[0].id,'s');
  assert.equal(result.orders.length,1);
  assert.equal(next.schedule[0].quantity,100);
  assert.equal(next.schedule[0].unit,'m');
  assert.equal(data.schedule?.length||0,0);
  assert.throws(()=>saveFieldOrder(next,{...draft,quantity:1},now),/existe compromisso/);
});

test('Uma única confirmação salva a previsão em edição e a ordem. Rejeita data desatualizada.',()=>{
  const data=project();
  const form=orderDraft(data,service,{now,forecast:later});
  const change={areaId:'s',before:future,date:later};
  assert.equal(form.start,later);
  const next=saveFieldOrder(data,form,now,change);
  assert.equal(next.areaPlan.s.date,later);
  assert.equal(fieldOrder(next,later,now).orders.length,1);
  assert.equal(fieldOrder(next,future,now).orders.length,0);
  assert.equal(data.areaPlan.s.date,future);
  assert.throws(()=>saveFieldOrder(setAreaDate(data,'s',now),form,now,change),/previsão do trecho mudou/);
});

test('Data escolhida tem precedência, equipe indefinida pede preenchimento e ordem encerrada é preservada.',()=>{
  const data=project();
  data.sections[0].responsible='A definir';
  data.schedule=[{id:'past',sectionId:'s',unit:'m',responsible:'Equipe A',quantity:30,start:past,end:past}];
  const form=orderDraft(data,data.sections[0],{now,day:later});
  assert.equal(form.start,later);
  assert.equal(form.responsible,'');
  assert.throws(()=>saveFieldOrder(data,{...form,responsible:' A definir '},now),/equipe/);
  assert.throws(()=>saveFieldOrder(data,{...form,responsible:'B',start:past},now),/data futura/);
  assert.throws(()=>saveFieldOrder(data,{...data.schedule[0],start:now,end:now},now),/períodos encerrados/);
  const next=saveFieldOrder(data,{...form,responsible:'Equipe B'},now);
  assert.equal(next.areaPlan.s.date,later);
  assert.deepEqual(next.schedule[0],data.schedule[0]);
  assert.equal(orderDraft(setAreaDate(data,'s',past),service,{now}).start,now);
});

test('Saldo sugerido deduz aprovado, pendências e reservas. Editar não duplica nem apaga ordens.',()=>{
  const data=project();
  data.entries=[{id:'e1',sectionId:'s',date:past,state:'approved',quantity:120},
    {id:'e2',sectionId:'s',date:past,state:'pending',quantity:30}];
  const next=saveFieldOrder(data,{...orderDraft(data,service,{now}),quantity:100},now);
  const laterOrder=orderDraft(next,service,{now,day:later});
  assert.equal(laterOrder.quantity,250);
  assert.equal(orderDraft(next,service,{now}).quantity,undefined);
  assert.throws(()=>saveFieldOrder(next,{...laterOrder,quantity:251},now),/saldo disponível/);
  const extra=saveFieldOrder(next,laterOrder,now);
  const edited=saveFieldOrder(extra,{...extra.schedule[1],quantity:200,responsible:'Equipe C'},now);
  assert.equal(edited.schedule.length,2);
  assert.equal(edited.areaPlan.s.date,future);
  assert.equal(edited.schedule[1].quantity,200);
  assert.equal(edited.schedule[1].id,extra.schedule[1].id);
});

test('Serviços no mesmo trecho herdam a previsão comum sem deslocar outra disciplina.',()=>{
  const data=project();
  data.sections=[{...service,areaId:'a'},{...service,areaId:'a',id:'dr',service:'Drenagem'}];
  data.workAreas=[{id:'a',name:'Rua A',number:1,street:'Rua A',
    selection:{base:500,baseUnit:'m',unit:'m',target:500,layer:'CONTORNO',count:1,items:[{id:'f',geometry:'p'}]}}];
  data.areaPlan={a:{date:future}};
  const draft=orderDraft(data,data.sections[1],{now});
  assert.equal(draft.start,future);
  const next=saveFieldOrder(data,{...draft,start:later,end:later},now);
  assert.equal(next.areaPlan.a.date,future);
  assert.equal(next.schedule[0].sectionId,'dr');
  assert.equal(next.sections.length,2);
  assert.equal(next.workAreas.length,1);
});
