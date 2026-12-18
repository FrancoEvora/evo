import assert from 'node:assert/strict';
import test from 'node:test';
import {clashCatalog,projectClashes} from '../src/projectClashes.js';
import {reviewCSV,occurrenceFor,serviceOptions,status} from '../src/projectClashReview.js';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {seedSchedule} from '../src/schedule.js';
import {addOccurrence} from '../src/occurrences.js';
import {today} from '../src/model.js';

function sample(){
  const data=enhanceDemo(seedSchedule(demoProject()));
  const catalog=clashCatalog(data);
  const sources=['drenagem','agua'].map(d=>catalog.sources.find(s=>s.discipline===d));
  const {hits}=projectClashes(catalog,{fileA:sources[0].fileId,fileB:sources[1].fileId});
  return {data,sources,hits};
}
test('Revisão prepara ocorrência georreferenciada sem modificar a obra ou criar compromisso',()=>{
  const {data,sources,hits}=sample();
  const hit=hits.find(h=>status(h)==='risk');
  const before=structuredClone(data);
  const draft=occurrenceFor(data,hit,sources,0);
  assert.equal(draft.geo.source,'map');
  assert.equal(draft.areaId,'D01');
  assert.deepEqual(serviceOptions(hit.a,sources[0]).map(s=>s.id),['D01']);
  assert.deepEqual(serviceOptions(hit.b,sources[1]).map(s=>s.id),['A01']);
  const result=addOccurrence(data,{title:draft.vision.title,note:draft.vision.description,
    areaId:draft.areaId,date:today(),geo:draft.geo});
  assert.equal(result.occurrences[0].geo.easting,130);
  assert.equal(result.occurrences[0].status,'open');
  assert.match(result.occurrences[0].note,/TUBO_DRENAGEM/);
  assert.deepEqual(data,before);
  assert.deepEqual(result.schedule,before.schedule);
  assert.equal(occurrenceFor({...data,mapReference:null},hit,sources,0),null);
});
test('CSV de interferências preserva sinal da folga, escapa identificadores CAD e identifica análise incompleta',()=>{
  const {data,sources,hits}=sample();
  const hit=hits.find(h=>status(h)==='risk');
  hit.a.name='  =2+3';
  const csv=reviewCSV(data,[hit],sources,.5,true);
  const [header,line]=csv.split('\r\n');
  assert.equal(header.split(';').length,line.split(';').length);
  assert.match(line,/Parcial/);
  assert.match(line,/"'=2\+3"/);
  assert.match(line,/;-0,222$/);
  assert.match(line,/;0,5;/);
  const unknown=reviewCSV(data,hits.filter(h=>status(h)==='plan'),sources,0,false);
  assert.match(unknown,/Conferir em planta/);
  assert.doesNotMatch(unknown,/;-0,222/);
});
