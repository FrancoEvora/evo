import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {fieldOrder} from '../src/fieldOrder.js';

const now='2026-12-16';
function sample() {
  const data = emptyProject('Obra');
  data.sections = [
    {id:'a',name:'Rede',target:90,unit:'m'},
    {id:'b',name:'Piso',target:1800,unit:'m²'}
  ];
  data.schedule = [
    {id:'A',sectionId:'a',start:'2026-12-13',end:now,responsible:'Equipe A',quantity:50,unit:'m'},
    {id:'B',sectionId:'b',start:now,end:'2026-12-18',responsible:'Equipe B',quantity:900,unit:'m²'}
  ];
  data.entries = [
    {sectionId:'a',quantity:7,date:'2026-12-12',state:'approved'},
    {sectionId:'a',quantity:12,date:'2026-12-13',state:'approved'},
    {sectionId:'a',quantity:18,date:now,state:'approved'},
    {sectionId:'a',quantity:13,date:now,state:'pending'},
    {sectionId:'a',quantity:30,date:now,state:'rejected'},
    {sectionId:'b',quantity:130,date:now,state:'approved'}
  ];
  return data;
}

test('a ordem separa medições do dia e do período, sem somar unidades distintas',()=>{
  const data=sample(), snapshot=structuredClone(data);
  const {week,orders} = fieldOrder(data,now,now);
  assert.deepEqual(week.map(d=>d.total),[1,1,2,1,1,0,0]);
  const [a,b]=orders;
  assert.deepEqual([a.approved,a.pending,a.remaining,a.reportedToday,a.unit],[30,13,7,31,'m']);
  assert.deepEqual([b.approved,b.pending,b.remaining,b.reportedToday,b.unit],[130,0,770,130,'m²']);
  assert.equal(a.canReport,true);
  assert.equal(a.state,'due');
  assert.deepEqual(data,snapshot);
});

test('responsável selecionado restringe a lista e as contagens, mantendo a posição de hoje',()=>{
  const data=sample();
  const {orders,week}=fieldOrder(data,'2026-12-13',now,'equipe a');
  assert.deepEqual(orders.map(r=>r.id),['A']);
  assert.equal(orders[0].reportedToday,12);
  assert.equal(orders[0].approved,30);
  assert.equal(orders[0].canReport,false);
  assert.equal(week.at(-1).total,1);
  assert.equal(fieldOrder(data,'2026-12-17',now).orders[0].canReport,false);
  assert.deepEqual(fieldOrder(data,'2026-12-17',now,'Equipe A').orders,[]);
  assert.deepEqual(fieldOrder(emptyProject('Obra'),now,now).orders,[]);
});

test('recursos preservam saldo da seção, estoque desconhecido e bases de cálculo distintas',()=>{
  const data=sample();
  const material={sectionId:'a',category:'Material',unit:'m',quantity:90,used:40,stock:8};
  data.resources=[
    {...material,id:'mat'},
    {...material,id:'eq',category:'Equipamento',unit:'h',quantity:16,used:2.5},
    {...material,id:'unknown',stock:undefined},
    {...material,id:'over',used:92},
    {...material,id:'reserve',category:'Reserva'},
    {...material,id:'flat',unit:'verba'},
    {...material,id:'other',sectionId:'b'}
  ];
  const [a,b]=fieldOrder(data,now,now).orders;
  assert.deepEqual(a.resources.map(r=>[r.id,r.unit,r.balance,r.reserved,r.gap]),[
    ['mat','m',50,8,42],['eq','h',13.5,null,null],['unknown','m',50,null,null],
    ['over','m',0,8,0],['flat','verba',50,null,null]
  ]);
  assert.equal(a.needsAttention,3);
  assert.match(a.resources[2].warning,/Estoque/);
  assert.match(a.resources[3].warning,/Consumo/);
  assert.deepEqual(b.resources.map(r=>r.id),['other']);
});

test('restrições e pré-requisitos impedem novo lançamento pela ordem de campo',()=>{
  const data=sample();
  data.schedule[1].predecessorId='a';
  data.sections[0].blocked=true;
  data.sections[0].blockReason='Inspeção';
  const [a,b]=fieldOrder(data,now,now).orders;
  assert.ok([a,b].every(r=>r.state==='blocked'&&!r.canReport));
  assert.ok(a.alerts.includes('Inspeção'));
  assert.match(b.alerts.join(' '),/Rede/);
});

test('sobrecarga de responsável não é indicada para compromisso integralmente medido',()=>{
  const data=sample();
  data.schedule[1].responsible='equipe a';
  assert.ok(fieldOrder(data,now,now).orders.every(r=>r.alerts.some(t=>t.includes('horários'))));
  data.schedule[0].quantity=43;
  const [a,b]=fieldOrder(data,now,now).orders;
  assert.equal(a.state,'review');
  assert.equal(a.canReport,false);
  assert.deepEqual(b.alerts,[]);
  data.entries[3].state='approved';
  assert.equal(fieldOrder(data,now,now).orders[0].state,'complete');
});

test('a ordem não libera medição quando o trecho já foi consumido fora do período',()=>{
  const data=sample();
  data.sections[0].target=50;
  const [a]=fieldOrder(data,now,now).orders;
  assert.equal(a.remaining,7);
  assert.equal(a.canReport,false);
  assert.equal(a.state,'replan');
  assert.ok(a.alerts.some(t=>t.includes('saldo')));
});

test('a data do trecho entra no dia exato, na sequência escolhida, inclusive sem serviço ou compromisso',()=>{
  const data=emptyProject('Obra');
  data.workAreas=['norte','leste','oeste','sul'].map((id,i)=>({
    id,number:i+1,name:id,street:'',selection:{base:100+i,baseUnit:'m²'}
  }));
  data.areaPlan={leste:{date:now},oeste:{date:'2026-12-17'},sul:{date:now}};
  data.areaOrder=['sul','oeste','leste','norte'];
  const snapshot=structuredClone(data);
  const {people,week,areas,orders}=fieldOrder(data,now,now);
  assert.deepEqual(areas.map(a=>[a.id,a.position,a.code,a.services.length]),[
    ['sul',1,'T04',0],['leste',3,'T02',0]
  ]);
  assert.deepEqual(people,[]);
  assert.deepEqual(orders,[]);
  assert.deepEqual(week.map(d=>d.areaCount),[0,0,2,1,0,0,0]);
  assert.ok(week.every(d=>d.total===0));
  assert.deepEqual(fieldOrder(data,'2026-12-17',now).areas.map(a=>a.id),['oeste']);
  assert.deepEqual(fieldOrder(data,'2026-12-18',now).areas,[]);
  assert.deepEqual(data,snapshot);
});

test('a ordem dos trechos organiza compromissos existentes sem mudar datas, medições ou filtro de responsável',()=>{
  const data=sample();
  data.areaPlan={b:{date:now},a:{date:'2026-12-17'}};
  data.areaOrder=['b','a'];
  const snapshot=structuredClone(data);
  const result=fieldOrder(data,now,now);
  assert.deepEqual(result.areas.map(a=>a.id),['b']);
  assert.deepEqual(result.orders.map(row=>[row.id,row.reportedToday]),[['B',130],['A',31]]);
  const filtered=fieldOrder(data,now,now,'Equipe A');
  assert.deepEqual(filtered.orders.map(row=>row.id),['A']);
  assert.deepEqual(filtered.areas.map(a=>a.id),['b']);
  assert.equal(filtered.week[2].areaCount,1);
  assert.equal(filtered.week[2].total,1);
  assert.deepEqual(data,snapshot);
});

test('dois serviços do mesmo trecho deixam uma única marcação física e preservam as duas frentes',()=>{
  const data=sample();
  data.workAreas=[{id:'local',number:1,name:'Travessia',street:'',anchorSectionId:'a'}];
  data.sections=data.sections.map(s=>({...s,areaId:'local',name:'Travessia',service:s.name}));
  data.areaPlan={local:{date:now}};
  const {areas,week,orders}=fieldOrder(data,now,now);
  assert.equal(areas.length,1);
  assert.equal(areas[0].services.length,2);
  assert.equal(week[2].areaCount,1);
  assert.equal(week[2].total,2);
  assert.deepEqual(new Set(orders.map(o=>o.sectionId)),new Set(['a','b']));
});
