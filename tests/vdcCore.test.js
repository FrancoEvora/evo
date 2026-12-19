import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {demoVdc} from '../src/vdcDemo.js';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {seedSchedule} from '../src/schedule.js';
import {buildVdcPlan} from '../src/vdcPlan.js';
import {buildCashFlow} from '../src/vdcCash.js';
import {productionHistory,benchmarkScenario} from '../src/vdcHistory.js';
import {adoptBaseline,compareBase,validateVdc} from '../src/vdcCore.js';
import {emptyProject,validateData} from '../src/model.js';
import {readProject,writeProject,ProjectConflict} from '../src/projectStore.js';
import {ganttCSV} from '../src/vdcScenarioTools.js';
const sample=()=>validateData(demoVdc(enhanceDemo(seedSchedule(demoProject()))));
const copy=data=>JSON.parse(JSON.stringify(data));
const approve=(data,scenario,name)=>adoptBaseline(data,buildVdcPlan(data,scenario),scenario,{author:'Teste',revision:3,name});

test('VDC mantém obras antigas intactas e só cria alternativas na demonstração',()=>{
  const empty=emptyProject('Obra sem serviços');
  assert.equal(demoVdc(validateData(empty)),empty);
  assert.equal(empty.vdc,undefined);
  const original=validateData(enhanceDemo(seedSchedule(demoProject())));
  const plan=demoVdc(original);
  assert.equal(demoVdc(plan),plan);
  assert.deepEqual(plan.sections,original.sections);
  assert.equal(plan.vdc.scenarios.length,2);
  assert.throws(()=>approve(empty,undefined,'Vazia'),/plano/);
});

test('aprovação independente dos dados vivos e da revisão anterior, inclusive no CSV',()=>{
  const first=sample(),initial=copy(first),[normal,fast]=first.vdc.scenarios;
  const plan=buildVdcPlan(first,fast);
  const a=adoptBaseline(first,plan,fast,{author:'Teste',name:'Cenário acelerado',revision:3});
  const snapshot=copy(a.vdc.baseline);
  plan.rows[0].cost=0;
  plan.rows[0].predecessors.push('alteracao');
  const b=approve(a,normal,'Sequência das redes');
  const saved=validateData(copy(b));
  assert.deepEqual(saved.vdc.history,[snapshot]);
  assert.equal(saved.vdc.baseline.scenarioId,normal.id);
  assert.deepEqual(copy(first),initial);
  assert.deepEqual(b.schedule,first.schedule);
  assert.equal(ganttCSV(snapshot.name,snapshot).split('\r\n').length,plan.rows.length+1);
  const planNow=buildVdcPlan(saved,normal);
  const diff=compareBase(planNow,snapshot);
  assert.equal(diff.days,planNow.duration-snapshot.duration);
  assert.equal(diff.cost,planNow.cost-snapshot.cost);
  assert.equal(diff.added+diff.removed,0);
  const altered={...planNow,rows:[{...planNow.rows[0],id:'substituta'},...planNow.rows.slice(1)]};
  assert.equal(compareBase(altered,snapshot).added,1);
  assert.equal(compareBase(altered,snapshot).removed,1);
  assert.deepEqual(buildCashFlow(saved,planNow,{baseline:snapshot}).baseline,buildCashFlow(saved,snapshot).totals);
});

test('restauração recusa bases repetidas, campos inválidos e vínculos sem origem',()=>{
  const data=approve(sample(),undefined,'Referência');
  const base=data.vdc.baseline;
  for(const change of [
    v=>v.history.push(base),v=>v.baseline.rows[0].predecessors.push('inexistente'),
    v=>v.baseline.rows[0].earlyStart={},v=>v.goals.crews=0,v=>v.baseline.rows[0].cost=-2
  ]){
    const v=copy(data.vdc);change(v);assert.throws(()=>validateVdc(v));
  }
  assert.throws(()=>adoptBaseline(data,{...base,invalid:true},undefined,{name:'Incompleta',author:'QA'}));
});

test('ritmo histórico compartilha somente parâmetros entre disciplinas e unidades compatíveis',()=>{
  const data=sample(), plan=buildVdcPlan(data), fact=productionHistory(data).find(f=>f.id==='D01');
  const target=plan.rows.find(r=>r.id==='D03'),source=data.vdc.scenarios[0];
  const original=copy(data);
  const {draft,next}=benchmarkScenario(data,source,target,fact,'Produção medida',true);
  assert.deepEqual(copy(data),original);
  assert.equal(draft.overrides.D03.productivity,fact.rate);
  assert.equal(draft.overrides.D03.duration,undefined);
  assert.equal(draft.overrides.D03.crews,1);
  assert.equal(draft.overrides.D03.cost,Math.round(target.target*fact.unitCost*100)/100);
  assert.deepEqual(validateData(copy(next)).entries,original.entries);
  assert.throws(()=>benchmarkScenario(next,source,target,fact,'PRODUÇÃO MEDIDA',false),/nome/);
  assert.throws(()=>benchmarkScenario(data,source,target,{...fact,unit:'m²'},'Inválido',true),/unidade/);
  assert.throws(()=>benchmarkScenario(data,source,target,{...fact,discipline:'Água'},'Inválido',true),/disciplina/);
});

test('tablet e web preservam o VDC com o cliente Supabase, inclusive em conflito de revisão',async()=>{
  const user={id:'u',email:'qa@example.invalid'};
  const data=sample(),next=approve(data,data.vdc.scenarios[1],'Revisão 1');
  let state={id:'sample',owner_id:user.id,revision:3,name:data.name,data};
  function device(){
    return createClient('https://example.invalid','test',{
      auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
      global:{fetch:async (url,init)=>{
        const q=new URL(url).searchParams;
        assert.equal(q.get('owner_id'),'eq.u');
        assert.equal(q.get('id'),'eq.sample');
        if(init.method==='PATCH'){
          if(q.get('revision')!=='eq.'+state.revision)return Response.json(null);
          state={...state,...JSON.parse(init.body)};
        }
        return Response.json(init.method==='PATCH'?state:[state]);
      }}
    });
  }
  const tablet=device(),web=device(),old=copy(state);
  await writeProject(tablet,user,old,next,'Aprovação');
  const fetched=await readProject(web,user,'sample');
  assert.deepEqual(fetched.data.vdc,copy(next.vdc));
  assert.equal(fetched.data.demo,false);
  assert.equal(fetched.revision,4);
  await assert.rejects(writeProject(web,user,old,data,'Desatualizada'),ProjectConflict);
  assert.deepEqual((await readProject(tablet,user,'sample')).data.vdc,copy(next.vdc));
});
