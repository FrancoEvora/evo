import test from 'node:test';
import assert from 'node:assert/strict';
import {serviceLabel} from '../src/serviceLabel.js';
import {planningNeeds} from '../src/workIntelligence.js';
import {emptyProject} from '../src/model.js';
import {scheduleCSV,weeklySchedule} from '../src/schedule.js';
import {fieldOrder} from '../src/fieldOrder.js';

const day='2026-12-16';
const shared={areaId:'n',name:'Trecho norte',street:'Rua A',discipline:'Pavimentação',unit:'m²',target:50,points:[]};
const sections=[{...shared,id:'a',service:'Sub-base'},{...shared,id:'b',service:'Base'}];

test('o nome inclui a etapa, sem repetir a disciplina nem alterar os trechos antigos',()=>{
  assert.equal(serviceLabel(sections[0]),'Trecho norte · Pavimentação · Sub-base');
  assert.equal(serviceLabel({...shared,service:'  PAVIMENTACAO '}),'Trecho norte · Pavimentação');
  assert.equal(serviceLabel({...shared,service:''}),'Trecho norte · Pavimentação');
  assert.equal(serviceLabel({...sections[0],areaId:undefined}),'Trecho norte');
  assert.equal(serviceLabel(undefined),'');
});

test('duas etapas do mesmo trecho mantêm metas, medições, pendências e pré-requisitos separados',()=>{
  const data={...emptyProject('Obra'),sections,
    schedule:sections.map(s=>({id:'p'+s.id,sectionId:s.id,unit:s.unit,responsible:'Equipe',
      quantity:25.123,start:day,end:day,predecessorId:s.id==='b'?'a':''})),
    entries:[{sectionId:'a',date:day,state:'approved',quantity:10}]};
  const {orders}=fieldOrder(data,day,day);
  assert.equal(orders.find(o=>o.sectionId==='a').reportedToday,10);
  const b=orders.find(o=>o.sectionId==='b');
  assert.equal(b.reportedToday,0);
  assert.equal(b.reason,'Aguarda a conclusão de Trecho norte · Pavimentação · Sub-base');
  const needs=planningNeeds(data);
  for(const s of sections) assert.ok(needs.some(n=>n.sectionId===s.id&&n.body.includes(serviceLabel(s))));
  const csv=scheduleCSV(weeklySchedule(data,day).rows);
  assert.match(csv,/"Disciplina";"Serviço";"Responsável"/);
  assert.match(csv,/"Trecho norte";"Rua A";"Pavimentação";"Sub-base"/);
  assert.match(csv,/"Trecho norte";"Rua A";"Pavimentação";"Base"/);
  assert.match(csv,/"Trecho norte · Pavimentação · Sub-base"/);
  assert.match(csv,/"25,123"/);
});
