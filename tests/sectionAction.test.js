import test from 'node:test';
import assert from 'node:assert/strict';
import {addEntry,emptyProject,today,validateData} from '../src/model.js';
import {saveCommitment} from '../src/schedule.js';
import {extentInMeters,goalLimits,parseTarget,renameCadObject,renameSection,setExecutionGoal} from '../src/sectionAction.js';

const day='2026-05-08';
const line=[[0,0],[3,4]];
const section={id:'a',name:'Eixo 01',street:'Rua A',discipline:'Drenagem',roadId:'r',origin:'automatic',points:line,
  target:1,unit:'un',needsQuantityReview:true,lengthMeters:18.4236};
const project=()=>({
  ...emptyProject('Teste'),
  mapReference:{coordinateMode:'meters',minX:0,minY:0,ratio:1,scale:.5,metersPerUnit:2},
  roads:[{id:'r',name:'Rua A',points:line}],
  cadDetails:[{id:'o',name:'Objeto 01',points:line}],
  lots:[{id:'l',name:'Lote 1',points:[[0,0],[0,1],[1,1],[0,0]]}],
  sections:[{...section},{...section,id:'b',name:'Eixo 02'}],
  resources:[{id:'res',sectionId:'a',quantity:80,used:15,price:5}],
  expenses:[{id:'exp',sectionId:'a',amount:450}]
});
const entry=(id,state,quantity,date=day)=>({id,sectionId:'a',date,quantity,state});
const plan=(id,start,quantity)=>({id,sectionId:'a',start,end:start,quantity,responsible:'Equipe',unit:'m'});
const measured=()=>{
  const data=project();
  data.sections[0]={...section,target:100,unit:'m',needsQuantityReview:false};
  data.entries=[entry('1','approved',20),entry('2','pending',5),entry('3','rejected',200)];
  data.schedule=[plan('p0',day,40),plan('p1','2026-05-09',30)];
  return validateData(data);
};
const goal={sectionId:'a',quantity:'18,424',unit:'m',confirmed:true};

test('renomeia inclusive antes da conferência, sem alterar o restante da obra',()=>{
  const data=project();
  const before=structuredClone(data);
  const next=renameSection(data,{sectionId:'a',name:'  Ligação  C-1  ',street:' Alameda Central '});
  assert.deepEqual(data,before);
  assert.deepEqual(next.sections[0],{...section,name:'Ligação  C-1',street:'Alameda Central',customName:true});
  assert.equal(next.sections[1],data.sections[1]);
  assert.equal(next.resources,data.resources);
  assert.equal(next.expenses,data.expenses);
  assert.throws(()=>addEntry(next,{sectionId:'a',quantity:1}),/Confira/);
});

test('troca de nome preserva medições, reservas e memória de cálculo CAD',()=>{
  const data=measured();
  data.sections[0].takeoff={target:100,unit:'m',items:[{id:'r'}]};
  const next=renameSection(data,{sectionId:'a',name:'Av. Norte • trecho 02'});
  assert.equal(next.schedule,data.schedule);
  assert.equal(next.entries,data.entries);
  assert.deepEqual(next.sections[0],{...data.sections[0],name:'Av. Norte • trecho 02',customName:true});
  for(const name of ['',null,'  ','a'.repeat(201)])assert.throws(()=>renameSection(data,{sectionId:'a',name}),/nome/);
  assert.throws(()=>renameSection(data,{sectionId:'x',name:'Nova'}),/encontrado/);
  assert.throws(()=>renameSection(data,{sectionId:'a',name:'Nova',street:'s'.repeat(201)}),/rua/);
});

test('nome de objeto pode ser retirado sem tocar na geometria, no ID ou no nome de origem',()=>{
  const data=project();
  const first=renameCadObject(data,{id:'o',name:' Acesso sul '});
  const second=renameCadObject(first,{id:'l',name:'Área A'});
  const third=renameCadObject(second,{id:'r',name:'Via interna'});
  const next=renameCadObject(third,{id:'o',reset:true});
  assert.equal(data.cadAliases,undefined);
  assert.deepEqual(first.cadAliases,{o:{name:'Acesso sul'}});
  assert.deepEqual(next.cadAliases,{l:{name:'Área A'},r:{name:'Via interna'}});
  for(const key of ['cadDetails','roads','lots','sections'])assert.equal(next[key],data[key]);
  assert.throws(()=>renameCadObject(data,{id:'missing',name:'Desconhecido'}),/Objeto/);
  assert.throws(()=>renameCadObject(data,{id:'r',name:'   '}),/nome/);
});

test('extensão de origem tem preferência e desenho manual só sugere extensão com escala métrica',()=>{
  const data=project();
  const manual={...section,lengthMeters:null};
  assert.equal(extentInMeters(data,section),18.424);
  assert.equal(extentInMeters(data,manual),10);
  assert.equal(extentInMeters(data,{...manual,points:[]}),null);
  assert.equal(extentInMeters({...data,mapReference:null},manual),null);
  assert.equal(extentInMeters({...data,mapReference:{coordinateMode:'geographic'}},section),null);
  assert.equal(extentInMeters({...data,mapReference:{coordinateMode:'unscaled'}},manual),null);
});

test('a confirmação libera a execução e a programação em metros, preservando a extensão de origem',()=>{
  const data=project();
  const next=setExecutionGoal(data,goal,day);
  assert.deepEqual(next.sections[0],{...section,unit:'m',target:18.424,needsQuantityReview:false});
  assert.equal(data.sections[0].target,1);
  assert.equal(next.resources,data.resources);
  assert.equal(next.expenses,data.expenses);
  assert.equal(addEntry(next,{sectionId:'a',quantity:4,date:today(),note:'Executado'}).entries[0].state,'pending');
  assert.equal(saveCommitment(next,{...plan(null,day,5)},day).schedule[0].quantity,5);
  assert.throws(()=>addEntry(next,{sectionId:'a',quantity:19}),/saldo/);
});

test('valida quantidade positiva, unidade, confirmação e meta vinculada ao CAD',()=>{
  assert.equal(parseTarget(' 1.003,25 '),1003.25);
  assert.equal(parseTarget('5.025'),5.025);
  assert.equal(parseTarget('5,025'),5.025);
  for(const quantity of [' ',0,-1,'5,25,1','2.1.0','1.20,0','1e5','0x1000',Infinity,null,1e13])
    assert.throws(()=>parseTarget(quantity),/quantidade|meta/i);
  const data=project();
  assert.throws(()=>setExecutionGoal(data,{...goal,confirmed:false}),/Confirme/);
  assert.throws(()=>setExecutionGoal(data,{...goal,unit:'galão'}),/unidade/);
  data.sections[0].takeoff={target:1,unit:'un',items:[{id:'o'}]};
  assert.throws(()=>setExecutionGoal(data,goal),/Quantitativos/);
  assert.equal(data.sections[0].takeoff.items[0].id,'o');
});

test('nova meta cobre atividade informada e saldo programado sem duplicar a produção do período',()=>{
  const data=measured();
  assert.deepEqual(goalLimits(data,data.sections[0],day),{minimum:70,reported:25,reserved:45,fixedUnit:true});
  assert.throws(()=>setExecutionGoal(data,{...goal,quantity:'69,9'},day),/compromissos/);
  assert.throws(()=>setExecutionGoal(data,{...goal,quantity:100,unit:'m²'},day),/unidade/);
  const next=setExecutionGoal(data,{...goal,quantity:70},day);
  assert.equal(next.sections[0].target,70);
  assert.equal(next.schedule,data.schedule);
  assert.equal(next.entries,data.entries);
  assert.equal(next.sections[1],data.sections[1]);
  assert.throws(()=>setExecutionGoal({...data,schedule:[]},{...goal,quantity:24},day),/medições/);
  assert.throws(()=>setExecutionGoal({...data,entries:[]},{...goal,quantity:69},day),/compromissos/);
});

test('uma reprogramação de saldo não duplica a meta histórica encerrada',()=>{
  const data=measured();
  data.schedule[1]={...data.schedule[1],originId:'p0',note:'Reprogramado',quantity:15};
  assert.equal(goalLimits(data,data.sections[0],'2026-05-09').minimum,40);
  assert.equal(setExecutionGoal(data,{...goal,quantity:40},'2026-05-09').sections[0].target,40);
});
