import {test} from 'node:test';
import assert from 'node:assert/strict';
import {productionModel,productionWindow,productionPeriod,productionCSV} from '../src/vdcProduction.js';

const row=(id,changes={})=>({id,sectionId:id,code:id,name:'Trecho',discipline:'Drenagem',crews:1,
  duration:4,start:'2026-12-18',end:'2026-12-21',remaining:40,unit:'m',responsible:'Operação',resources:[],...changes});
const model=rows=>productionModel({vdc:{goals:{crews:2}}},{start:'2026-12-18',end:'2026-12-28',rows});
const slice=(m,start,end=start)=>productionPeriod(m,{start,end});

test('Semanas de segunda a domingo e dias limitados ao cronograma, inclusive na virada de ano',()=>{
  const m={...model([]),end:'2027-02-22',last:Date.parse('2027-02-22')/86400000};
  const page=productionWindow(m,'2026-12-21',true);
  assert.deepEqual(page.periods.slice(0,2),[{start:'2026-12-18',end:'2026-12-20'},{start:'2026-12-21',end:'2026-12-27'}]);
  assert.equal(page.focus,1);
  assert.equal(productionWindow(m,page.next,true).prev,page.periods[0].start);
  assert.equal(productionWindow(m,'2026-12-19').next,'2027-01-01');
  assert.deepEqual(productionWindow(productionModel({},{rows:[]}),null).periods,[]);
});

test('Só há conflito de responsável no mesmo dia. A espera não infla a carga de trabalho',()=>{
  const m=model([row('R1',{crews:2}),row('R2',{start:'2026-12-21',end:'2026-12-24',idleDays:3,idleRate:750,responsible:' operação '}),
    row('R3',{completed:true})]);
  const waiting=slice(m,'2026-12-19','2026-12-20');
  assert.equal(waiting.stats.idleDays,2);
  assert.equal(waiting.stats.idleCost,1500);
  assert.equal(waiting.stats.peak,2);
  assert.equal(waiting.stats.conflicts,0);
  const peak=slice(m,'2026-12-20','2026-12-23');
  assert.equal(peak.stats.peak,3);
  assert.equal(peak.stats.overload,1);
  assert.equal(peak.stats.conflicts,1);
  assert.ok(peak.active.every(e=>e.conflict));
  const unknown=slice(model([row('R1',{responsible:'A definir'}),row('R2',{responsible:'A definir'})]),'2026-12-20');
  assert.equal(unknown.stats.conflicts,0);
});

test('Saldo proporcional usa o estoque apenas uma vez e exclui verbas. Custos sem preço ficam parciais.',()=>{
  const tube={name:'Tubo',unit:'m',category:'Material',needed:40,stock:25,price:20};
  const m=model([row('D1',{resources:[tube,{...tube,unit:'verba'}]})]);
  assert.equal(slice(m,'2026-12-18','2026-12-19').stats.order,0);
  const delivery=slice(m,'2026-12-20','2026-12-21');
  assert.equal(delivery.stock.length,1);
  assert.equal(delivery.stock[0].available,5);
  assert.equal(delivery.stats.order,300);
  assert.equal(slice(m,'2026-12-18','2026-12-21').stats.order,300);
  assert.equal(slice(model([row('X',{resources:[{...tube,price:0}]})]),'2026-12-21').stats.partial,true);
  assert.equal(tube.stock,25);
});

test('Horas de equipamento coincidentes somam por nome e unidade. Exportação preserva limites e escapa fórmulas.',()=>{
  const machine={name:'Escavadeira',unit:'h',category:'Equipamento',needed:24};
  const m=model([row('D1',{resources:[machine],name:'=2+2',productivity:8}),row('D2',{resources:[machine,{...machine,unit:'dia'}]})]);
  const p=slice(m,'2026-12-19');
  assert.equal(p.stats.hours,12);
  assert.equal(p.fleet.length,2);
  assert.equal(p.fleet[0].units,2);
  assert.equal(p.fleet[1].units,null);
  assert.ok(p.active[0].capacityExceeded);
  assert.equal(productionPeriod(m,p,12).fleet[0].units,1);
  assert.match(productionCSV(p),/'=2\+2/);
});
