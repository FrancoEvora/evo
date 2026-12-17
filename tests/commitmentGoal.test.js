import test from 'node:test';
import assert from 'node:assert/strict';
import {commitmentGoal,goalPercent,goalNumber} from '../src/commitmentGoal.js';
import {emptyProject,validateData} from '../src/model.js';
import {saveCommitment,scheduleAllowance,scheduleCSV,weeklySchedule} from '../src/schedule.js';
import {fieldOrder} from '../src/fieldOrder.js';

const day='2026-12-16';
const following='2026-12-17';
const project=(target=500,unit='m')=>({
  ...emptyProject('Obra teste'),sections:[{id:'s',name:'Acesso',target,unit,points:[]}],
  resources:[{id:'r',name:'Tubos',unit:'m',sectionId:'s',category:'Material',quantity:510,price:20,used:0,stock:510}]
});
const plan={sectionId:'s',responsible:'Equipe A',start:day,end:day};
const next={...plan,start:following,end:following};
const save=(d,input)=>saveCommitment(d,{...plan,...input},day);

test('500 m permitem definir uma meta de 20% ou informar uma quantidade',()=>{
  assert.equal(commitmentGoal({percentage:'20'},500).quantity,100);
  assert.equal(commitmentGoal({quantity:'125'},500).percentage,25);
  assert.equal(goalPercent(100,500),'20%');
  assert.equal(goalNumber(null),'');
  assert.equal(goalNumber(12.5),'12,5');
  assert.equal(goalPercent(1,3),'33,333333%');
  assert.equal(commitmentGoal({percentage:''},500).quantity,null);
  assert.equal(commitmentGoal({quantity:''},500).percentage,null);
});

test('quantidades decimais e porcentagens usam a unidade do serviço e preservam a precisão',()=>{
  for(const unit of ['m','m²','m³','un','h','dia','verba']){
    const d=save(project(2400,unit),{percentage:'12,5'});
    assert.equal(d.schedule[0].quantity,300);
    assert.equal(d.schedule[0].unit,unit);
  }
  assert.equal(commitmentGoal({quantity:'1.250,5'},2501).percentage,50);
  assert.equal(commitmentGoal({quantity:'0.5'},4).percentage,12.5);
  const exact=4489.584;
  const d=save(project(exact,'m²'),{percentage:'100'});
  assert.equal(d.schedule[0].quantity,exact);
  assert.equal(goalPercent(d.schedule[0].quantity,exact),'100%');
  const partial=save(project(exact),{percentage:'12,3456'});
  const p=partial.schedule[0];
  assert.equal(p.quantity,exact*12.3456/100);
  assert.equal(save(partial,{...p,note:'Ajuste'}).schedule[0].quantity,p.quantity);
});

test('quantidade física é o único valor gravado e gera ritmo, consumo, ordem e CSV',()=>{
  const d=save(project(),{percentage:'20',end:following});
  const reopened=validateData(JSON.parse(JSON.stringify(d)));
  assert.equal(reopened.schedule[0].quantity,100);
  assert.equal(Object.hasOwn(reopened.schedule[0],'percentage'),false);
  const {rows}=weeklySchedule(reopened,day);
  assert.equal(rows[0].pace,50);
  assert.equal(rows[0].materials[0].demand,102);
  assert.equal(fieldOrder(reopened,day,day).orders[0].quantity,100);
  assert.match(scheduleCSV(rows),/"Meta";"Meta \(% do serviço\)"/);
  assert.match(scheduleCSV(rows),/"m";"100";"20%"/);
});

test('o percentual incide sobre o total mesmo com saldo reduzido pela agenda',()=>{
  const d=save(project(),{quantity:125});
  assert.equal(scheduleAllowance(d,next,day).maximum,375);
  assert.throws(()=>save(d,{...next,percentage:80}),/saldo.*375 m.*75%/);
  const rest=save(d,{...next,percentage:75});
  assert.equal(rest.schedule[1].quantity,375);
  const updated=save(d,{...d.schedule[0],percentage:20});
  assert.equal(updated.schedule[0].quantity,100);
  assert.equal(updated.schedule.length,1);
  assert.equal(updated.schedule[0].id,d.schedule[0].id);
});

test('impede metas zeradas, negativas, acima de 100% e formatos ambíguos',()=>{
  for(const percentage of ['','  ',0,-2,'-0,3','1e2','2abc','1,,2',100.1,NaN,Infinity,false]){
    assert.throws(()=>save(project(),{percentage}),/meta/);
  }
  assert.throws(()=>save(project(),{quantity:'500,01'}),/100%/);
  assert.throws(()=>save(project(),{quantity:0}),/meta/);
});

test('preserva o compromisso medido e limita a reprogramação ao saldo de origem',()=>{
  for(const state of ['approved','pending']){
    const d=save(project(),{percentage:20});
    d.entries=[{id:'e',state,sectionId:'s',date:day,quantity:25}];
    assert.throws(()=>save(d,{...d.schedule[0],percentage:'15'}),/produção/);
    const rescheduled={...next,note:'Retomar o serviço',originId:d.schedule[0].id};
    assert.equal(scheduleAllowance(d,rescheduled,following).maximum,75);
    assert.throws(()=>saveCommitment(d,{...rescheduled,percentage:16},following),/saldo.*15%/);
    assert.equal(saveCommitment(d,{...rescheduled,percentage:15},following).schedule[1].quantity,75);
  }
});
