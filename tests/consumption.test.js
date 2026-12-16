import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,validateData} from '../src/model.js';
import {setAreaEstimate} from '../src/areaBudget.js';
import {consumptionSummary,standaloneCost} from '../src/consumption.js';
import {productionSummary} from '../src/operations.js';
import {openDiary,serializeDiary,standaloneRecord} from '../src/diary.js';

const section=(id,unit='m')=>({id,name:'Trecho '+id,target:100,unit,discipline:'Drenagem',points:[]});
const measurement=(sectionId,quantity,state='approved')=>({id:sectionId+state,sectionId,quantity,state,date:'2026-01-01'});
const equipment=(quantity,price)=>({name:'Escavadeira',quantity,unit:'h',price});
const planned=(id,sectionId,quantity,price,used)=>({id,sectionId,...equipment(quantity,price),used});
const free=(id,amount,resources=[],state='approved')=>({id,state,
  ...standaloneRecord({activity:'Limpeza',date:'2026-01-01',amount,resources},'2026-01-01')});
const fixture=()=>({...emptyProject('Teste'),sections:[section('a'),section('b')],
  entries:[measurement('a',25),measurement('b',50),measurement('a',30,'pending'),measurement('b',20,'rejected')],
  resources:[planned('1','a',40,15,7),{...planned('2','b',60,25,32),name:'  ESCAVADEIRA  '},
    {...planned('3','b',4,300,3),unit:'dia'}],
  expenses:[{id:'nota',sectionId:'a',amount:999.85,paid:false},{id:'frete',sectionId:'b',amount:20.15,paid:true}]});

test('Apura somente a produção aprovada. Separa uso lançado, horas, diárias e despesas pagas ou a pagar',()=>{
  const data=validateData(fixture()),before=structuredClone(data);
  const s=consumptionSummary(data);
  assert.deepEqual(s.counts,{approved:2,pending:1,rejected:1});
  assert.equal(s.complete,true);
  assert.equal(s.amount,150+750+600);
  assert.equal(s.actual,1020);
  assert.equal(s.resources.length,2);
  const hours=s.resources.find(r=>r.unit==='h');
  assert.deepEqual(hours.estimated,{quantity:40,amount:900,complete:true});
  assert.deepEqual(hours.used,{quantity:39,amount:905,complete:true});
  assert.equal(s.estimatedResources.amount,1500);
  assert.equal(s.usedResources.amount,1805);
  assert.deepEqual(data,before);
});

test('Preço unitário substitui o orçamento de recursos do serviço sem apagar o consumo físico',()=>{
  const data=setAreaEstimate(fixture(),'a',{mode:'services',services:[{sectionId:'a',rate:10.15}]});
  const s=consumptionSummary(data);
  assert.equal(s.amount,253.75+1350);
  assert.equal(s.services[0].source,'rate');
  assert.equal(s.estimatedResources.amount,1500);
  assert.equal(s.usedResources.amount,1805);
  data.sections[0].unit='m²';
  assert.equal(consumptionSummary(data).services[0].source,'resources');
});

test('Aplica o avanço do serviço único ao preço do quantitativo. O global não é rateado entre etapas',()=>{
  const data=emptyProject('Área');
  data.workAreas=[{id:'norte',name:'Acesso',number:1,street:'Rua A',selection:{
    base:300,baseUnit:'m²',target:300,unit:'m²',count:1,items:[{id:'poly',geometry:'polígono'}]}}];
  const service=id=>({...section(id),name:'Acesso',areaId:'norte',street:'Rua A',service:id});
  data.sections=[service('a')];
  data.entries=[measurement('a',25)];
  data.resources=[planned('r','a',4,50,1)];
  const priced=setAreaEstimate(data,'norte',{mode:'area',rate:4});
  assert.equal(consumptionSummary(priced).amount,300);
  priced.sections.push(service('b'));
  const partial=consumptionSummary(validateData(priced));
  assert.equal(partial.amount,null);
  assert.equal(partial.complete,false);
  assert.equal(partial.services[0].source,'unweighted');
  assert.equal(partial.estimatedResources.amount,50);
  priced.entries=[measurement('a',100),measurement('b',100)];
  const done=consumptionSummary(validateData(priced));
  assert.equal(done.amount,1200);
  assert.equal(done.services.length,1);
  assert.equal(done.services[0].lines.length,2);
  assert.equal(done.complete,true);
});

test('Avulsas em obra sem trechos sobrevivem à reabertura e não somam novamente os recursos do total',()=>{
  const data=emptyProject('Mobilização');
  data.entries=[free('1',350,[equipment(4,70)]),free('2',null,[equipment(2,35)]),
    free('3',2000,[equipment(80,10)],'pending'),free('4',500,[equipment(40,10)],'rejected')];
  const reopened=validateData(openDiary(JSON.parse(JSON.stringify(serializeDiary(data)))));
  const s=consumptionSummary(reopened);
  assert.deepEqual(s.counts,{approved:2,pending:1,rejected:1});
  assert.equal(s.amount,420);
  assert.equal(s.actual,0);
  assert.equal(s.standaloneCost.complete,true);
  assert.equal(s.estimatedResources.amount,null);
  assert.deepEqual(s.resources[0].used,{quantity:6,amount:350,complete:true});
  assert.equal(productionSummary(reopened).pending.length,1);
  assert.equal(productionSummary(reopened).progress,null);
});

test('Parciais conservam quantidades sem inventar custo. Zero explícito em avulsa é diferente de preço ausente',()=>{
  const unknown=free('1',null,[equipment(2,null)]);
  const partial=free('2',null,[equipment(1.5,60.11),equipment(3,null)]);
  assert.deepEqual(standaloneCost(unknown),{amount:null,complete:false,source:'unknown'});
  assert.deepEqual(standaloneCost(partial),{amount:90.17,complete:false,source:'resources'});
  assert.deepEqual(standaloneCost(free('3',0,[equipment(1,120)])),{amount:0,complete:true,source:'declared'});
  assert.deepEqual(standaloneCost(free('4',null,[equipment(1,0)])),{amount:0,complete:true,source:'resources'});
  assert.equal(standaloneCost(free('5',null)).amount,null);
  const s=consumptionSummary({...emptyProject('Limpeza'),entries:[unknown,partial]});
  assert.deepEqual(s.resources[0].used,{quantity:6.5,amount:90.17,complete:false});
  assert.equal(s.amount,90.17);
  assert.equal(s.incomplete,2);
  assert.equal(s.complete,false);
});

test('Não aplica preço em falta nem uma meta ainda em revisão. Exibe quantidades usadas antes da medição',()=>{
  const data=fixture();
  data.sections[0].needsQuantityReview=true;
  data.resources[1].price=0;
  const s=consumptionSummary(data);
  assert.equal(s.amount,600);
  assert.equal(s.incomplete,2);
  assert.equal(s.services[0].source,'review');
  assert.equal(s.services[1].complete,false);
  const hours=s.resources.find(r=>r.unit==='h');
  assert.deepEqual(hours.estimated,{quantity:30,amount:null,complete:false});
  assert.deepEqual(hours.used,{quantity:39,amount:105,complete:false});
  data.entries=[];
  const noEntries=consumptionSummary(data);
  assert.equal(noEntries.amount,null);
  assert.equal(noEntries.actual,1020);
  assert.equal(noEntries.usedResources.amount,1005);
});

test('Consolida recursos avulsos somente no consumo lançado e mantém a previsão do trecho',()=>{
  const data=fixture();
  data.entries.push(free('avulso',600,[equipment(1,45)]));
  const s=consumptionSummary(validateData(data));
  assert.equal(s.amount,2100);
  assert.equal(s.actual,1020);
  assert.equal(s.usedResources.amount,1850);
  assert.equal(s.estimatedResources.amount,1500);
  const hours=s.resources.find(r=>r.unit==='h');
  assert.deepEqual(hours.estimated,{quantity:40,amount:900,complete:true});
  assert.deepEqual(hours.used,{quantity:40,amount:950,complete:true});
});
