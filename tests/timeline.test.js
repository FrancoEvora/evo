import test from 'node:test';
import assert from 'node:assert/strict';
import {buildTimeline,timelineFrame} from '../src/timeline.js';
import {emptyProject,today,validateData} from '../src/model.js';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {seedSchedule} from '../src/schedule.js';
import {setAreaEstimate} from '../src/areaBudget.js';
import {addAreaService,createWorkArea} from '../src/workAreas.js';
import {setAreaDate,moveArea} from '../src/areaPlan.js';
import {adoptTakeoff,exampleTakeoffProject} from '../src/takeoff.js';

const section=(id='D',discipline='Drenagem',target=120,unit='m')=>({
  id,discipline,target,unit,name:'Setor '+id,points:[[0,0],[30,0]],source:{name:id+'.dwg',revision:2,fileId:id}
});
const measure=(id,date,quantity,state='approved',sectionId='D')=>({id,date,quantity,state,sectionId});
const plan=(id,start,end,quantity,overrides={})=>({id,sectionId:'D',unit:'m',start,end,quantity,responsible:'Equipe',...overrides});
const fixture=()=>({...emptyProject('Simulação'),sections:[section(),section('P','Pavimentação',500,'m²')],
  entries:[measure('e1','2026-02-01',30),measure('e2','2026-02-02',40,'pending'),
    measure('e3','2026-02-02',24,'rejected'),measure('e4','2026-02-04',50)],
  schedule:[plan('dr','2026-02-01','2026-02-03',90)],
  resources:[{id:'tubo',sectionId:'D',quantity:120,price:30,used:12}]});

test('Simulação interpola dias corridos e considera só a produção aprovada pela data da execução',()=>{
  const data=validateData(fixture());
  data.entries.push({kind:'standalone',date:'2026-01-01',quantity:150,state:'approved'});
  const before=JSON.stringify(data),model=buildTimeline(data);
  assert.deepEqual(model.dates,['2026-02-01','2026-02-02','2026-02-03','2026-02-04']);
  const first=timelineFrame(model,'2026-01-31'),second=timelineFrame(model,'2026-02-02');
  assert.equal(first.rows[0].state,'future');
  assert.equal(first.rows[0].approved,0);
  assert.equal(first.rows[1].state,'unscheduled');
  const [row]=second.rows;
  assert.equal(row.shapes,first.rows[0].shapes);
  assert.deepEqual([row.planned,row.approved,row.pending,row.plannedPct,row.actualPct],[60,30,40,50,25]);
  assert.deepEqual([row.budget,row.plannedCost,row.earnedCost],[3600,1800,900]);
  assert.equal(row.behind,true);
  assert.equal(row.late,false);
  assert.equal(second.summary.unscheduled,1);
  assert.equal(second.summary.partial,true);
  assert.equal(second.summary.actualPct,12.5);
  const final=timelineFrame(model,'2026-02-04').rows[0];
  assert.equal(final.planned,90);
  assert.equal(final.state,'late');
  assert.equal(final.approved,80);
  assert.equal(JSON.stringify(data),before);
});

test('A reprogramação é transferida uma vez e não multiplica o saldo de um período',()=>{
  const data=fixture();
  data.entries=data.entries.slice(0,1);
  data.schedule.push(plan('novo','2026-02-09','2026-02-10',60,{originId:'dr',note:'Chuva'}));
  const model=buildTimeline(validateData(data));
  const row=date=>timelineFrame(model,date).rows[0];
  assert.equal(row('2026-02-04').late,false);
  assert.equal(row('2026-02-04').planned,30);
  assert.equal(row('2026-02-09').planned,60);
  assert.equal(row('2026-02-11').planned,90);
  assert.equal(row('2026-02-11').late,true);
});

test('Pré-requisito de outra disciplina e outro desenho permanece no filtro até atingir a meta',()=>{
  const data=fixture();
  data.entries=[measure('a','2026-02-01',90),measure('b','2026-02-07',30)];
  data.schedule.push(plan('p','2026-02-03','2026-02-07',500,{sectionId:'P',unit:'m²',predecessorId:'D'}));
  const model=buildTimeline(validateData(data)),filter={fileId:'P',discipline:'Pavimentação'};
  const past=timelineFrame(model,'2026-02-04',filter);
  assert.equal(past.rows.length,1);
  assert.equal(past.rows[0].planned,200);
  assert.equal(past.rows[0].state,'blocked');
  assert.match(past.rows[0].reasons[0],/Setor D · Drenagem/);
  assert.equal(timelineFrame(model,'2026-02-07',filter).summary.blocked,0);
  assert.equal(timelineFrame(model,'2026-02-07',{fileId:'D'}).summary.done,1);
});

test('Marco de um trecho sem serviço segue a ordem do cronograma e não gera medição ou falso atraso',()=>{
  let data=exampleTakeoffProject();
  data.sections=[];
  data=createWorkArea(data,{name:'Leste'},{ids:['P1'],reviewed:true});
  data=createWorkArea(data,{name:'Oeste'},{ids:['P2'],reviewed:true});
  const area=data.workAreas[1].id;
  data=setAreaDate(moveArea(data,area,1),area,'2026-01-15');
  data=setAreaEstimate(data,area,{mode:'area',rate:10});
  const model=buildTimeline(data);
  const prior=timelineFrame(model,'2026-01-14'),after=timelineFrame(model,'2026-01-16');
  assert.equal(prior.rows[0].name,'Oeste');
  assert.equal(prior.rows[0].shapes[0].area,true);
  assert.equal(prior.rows[0].plannedPct,0);
  assert.equal(after.rows[0].plannedPct,100);
  assert.equal(after.rows[0].actualPct,0);
  assert.equal(after.summary.meanCount,0);
  assert.equal(after.summary.late,0);
  assert.equal(after.summary.plannedCost,8400);
  assert.equal(after.summary.earnedCost,null);
});

function combined(){
  let data=exampleTakeoffProject();
  data.sections=[];
  data=createWorkArea(data,{name:'Rua A',discipline:'Pavimentação',withService:true},{ids:['P1'],reviewed:true});
  data=addAreaService(data,data.workAreas[0].id,{discipline:'Drenagem',quantity:'40',unit:'m',confirmed:true});
  const [p,d]=data.sections;
  data=adoptTakeoff(data,{ids:['T1-1','T1-3'],sectionId:d.id,reviewed:true});
  data.entries=[measure('x','2026-02-03',420,'approved',p.id),measure('y','2026-02-03',60,'approved',d.id)];
  return setAreaDate(data,data.workAreas[0].id,'2026-02-02');
}

test('Exibe as geometrias de cada meta sem ligar objetos separados ou reaproveitar desenho desatualizado',()=>{
  const data=combined(),model=buildTimeline(data);
  const [p,d]=timelineFrame(model,'2026-02-04').rows;
  assert.equal(p.areaId,d.areaId);
  assert.equal(p.fileId,'Exemplo urbanístico');
  assert.equal(p.shapes[0].area,true);
  assert.equal(d.fileId,'Exemplo de drenagem');
  assert.equal(d.shapes.length,2);
  assert.deepEqual(d.shapes[1].points,[[60,46],[90,46]]);
  const stale=structuredClone(data);
  stale.cadDetails.find(c=>c.id==='T1-3').source.revision++;
  assert.equal(buildTimeline(stale).rows[1].shapes.length,0);
  assert.equal(buildTimeline(stale).rows[0].shapes.length,1);
});

test('Orçamento global do trecho entra uma vez, sem somar metros e áreas ou atribuir a parcela ao filtro',()=>{
  const data=combined();
  const model=buildTimeline(setAreaEstimate(data,data.workAreas[0].id,{mode:'area',rate:10}));
  const frame=timelineFrame(model,'2026-02-04');
  assert.equal(frame.summary.areas,1);
  assert.equal(frame.summary.count,2);
  assert.equal(frame.summary.budget,8400);
  assert.equal(frame.summary.plannedCost,8400);
  assert.equal(frame.summary.actualPct,75);
  assert.equal(frame.summary.earnedCost,6300);
  const subset=timelineFrame(model,'2026-02-04',{discipline:'Pavimentação'});
  assert.equal(subset.summary.partial,true);
  assert.equal(subset.summary.budget,null);
  assert.equal(subset.summary.actualPct,50);
});

test('Preço por serviço substitui o custo dos recursos e a data simples não repete uma programação detalhada',()=>{
  const data=combined(),[p,d]=data.sections;
  data.schedule=[plan('x','2026-02-01','2026-02-04',40,{sectionId:d.id})];
  data.resources.push({id:'r',sectionId:d.id,quantity:60,price:200,used:0});
  const model=buildTimeline(setAreaEstimate(data,data.workAreas[0].id,{mode:'services',
    services:[{sectionId:p.id,rate:1},{sectionId:d.id,rate:5}]}));
  const frame=timelineFrame(model,'2026-02-02');
  assert.equal(frame.rows[1].planned,20);
  assert.equal(frame.summary.budget,1140);
  assert.equal(frame.summary.plannedCost,940);
  assert.equal(frame.summary.earnedCost,0);
  assert.equal(frame.summary.partial,false);
});

test('Obra vazia, datas inválidas, treinamento e agenda sem alteração do projeto de origem',()=>{
  const m=buildTimeline(emptyProject('Sem dados'));
  assert.equal(m.start,m.end);
  assert.equal(timelineFrame(m).summary.count,0);
  assert.throws(()=>timelineFrame(m,'2026-02-30'),/data/);
  const data=seedSchedule(demoProject(),'2026-12-18');
  const frame=timelineFrame(buildTimeline(data),'2026-12-18');
  assert.ok(frame.rows.some(r=>r.shapes.length&&r.state==='done'));
  assert.ok(frame.rows.some(r=>r.blocked&&r.reasons.some(reason=>reason.includes('Drenagem'))));
});


test('Depois da última entrega, hoje continua no intervalo e revela o atraso do último serviço',()=>{
  const data={...emptyProject('Marco'),sections:[section()],areaPlan:{D:{date:'2020-01-31'}}};
  const model=buildTimeline(data);
  assert.equal(model.end,today());
  assert.equal(timelineFrame(model,model.end).summary.late,1);
});

test('O demo usa a rede e o contorno de pavimentação corretos em cada filtro de projeto',()=>{
  const date='2026-12-18';
  const model=buildTimeline(enhanceDemo(seedSchedule(demoProject(),date),date));
  const water=timelineFrame(model,date,{fileId:'exemplo-agua'});
  assert.equal(water.rows[0].sectionId,'A01');
  assert.deepEqual(water.rows[0].shapes[0].points,[[450,160],[450,580]]);
  const paving=timelineFrame(model,date,{fileId:'exemplo-pavimentacao'});
  assert.ok(paving.rows[0].shapes[0].area);
  assert.ok(paving.rows[0].reasons.some(r=>r.includes('Drenagem')));
});
