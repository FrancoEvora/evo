import {test} from 'node:test';
import assert from 'node:assert/strict';
import {enhanceDemo} from '../src/demoCoordination.js';
import {demoProject} from '../src/demo.js';
import {seedSchedule,saveCommitment} from '../src/schedule.js';
import {dependencyDraft} from '../src/dependencyReview.js';
import {buildTimeline,timelineFrame} from '../src/timeline.js';
import {clashCatalog,projectClashes} from '../src/projectClashes.js';
import {occurrenceFor} from '../src/projectClashReview.js';
import {addOccurrence} from '../src/occurrences.js';
import {validateData,today} from '../src/model.js';

const day='2026-12-18';
const sample=()=>enhanceDemo(seedSchedule(demoProject(),day),day);

test('A demonstração adiciona o exemplo uma única vez e preserva a obra real e os ajustes já feitos',()=>{
  const orig=seedSchedule(demoProject(),day);
  const clean={...orig,demo:false};
  assert.equal(enhanceDemo(clean),clean);
  const prior={...orig,areaPlan:{D02:{date:'2027-06-01'}}};
  const d=enhanceDemo(prior);
  assert.equal(d.areaPlan.D02.date,'2027-06-01');
  assert.equal(d.areaPlan.D01,undefined);
  assert.equal(enhanceDemo(d),d);
  assert.equal(orig.cadSources,undefined);
  assert.equal(validateData(sample()).areaPlan.D01.date,'2026-12-16');
});

test('O cruzamento com cotas gera ocorrência de conferência sem alterar produção ou inventar localização GPS',()=>{
  const d=sample(),catalog=clashCatalog(d);
  const {hits}=projectClashes(catalog,{fileA:'exemplo-drenagem',fileB:'exemplo-agua'});
  assert.equal(hits.length,2);
  const hit=hits.find(h=>h.vertical?.conflict);
  assert.ok(hit.vertical.clearance<-.22);
  assert.ok(hits.some(h=>!h.vertical));
  const {geo,areaId,vision}=occurrenceFor(d,hit,[hit.a,hit.b].map(i=>catalog.sources.find(s=>s.fileId===i.fileId)),0);
  const next=validateData(addOccurrence(d,{date:today(),geo,areaId,title:vision.title,note:vision.description}));
  assert.equal(next.occurrences[0].geo.latitude,null);
  assert.equal(next.occurrences[0].areaId,'D01');
  assert.equal(next.entries,d.entries);
  assert.equal(next.expenses,d.expenses);
});

test('Vínculo sugerido só passa a afetar a simulação da outra disciplina depois da confirmação',()=>{
  const d=sample();
  const req={sectionId:'A01',predecessorId:'D01',commitmentId:'week-A01'};
  const draft=dependencyDraft(d,req,day);
  const frame=x=>timelineFrame(buildTimeline(x),day,{discipline:'Água'}).rows[0];
  assert.equal(frame(d).blocked,false);
  const saved=saveCommitment(d,draft,day);
  assert.equal(frame(saved).blocked,true);
  assert.equal(saved.schedule.length,d.schedule.length);
  assert.ok(!saved.schedule.some(r=>r.suggestedDependency));
  const change=dependencyDraft(saved,{...req,predecessorId:'P02'},day);
  assert.equal(change.predecessorId,'D01');
  assert.equal(dependencyDraft(d,{...req,commitmentId:'week-P01'},day),null);
  assert.equal(dependencyDraft(d,{...req,predecessorId:'A01'},day),null);
  assert.equal(dependencyDraft(d,req,'2027-01-01'),null);
});
