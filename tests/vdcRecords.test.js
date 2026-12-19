import assert from 'node:assert/strict';
import test from 'node:test';
import {today,validateData} from '../src/model.js';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {detachDiaryFiles} from '../src/diary.js';
import {
  validateRecords,recordSummary,saveRecord,currentSurvey,deviation,demoRecords,surveyRecords,recordsCSV,resolvedArea
} from '../src/vdcRecords.js';

function project(){
  const data=enhanceDemo(demoProject());
  return {...data,vdc:{records:demoRecords(data)}};
}
const input={type:'quality',checkType:'test',title:'Tubo de concreto',responsible:'Equipe',date:today(),due:today(),status:'pending',
  criteria:'Faixa definida pela engenharia',areaId:'D01',sectionId:'D01',low:'0,8',high:'1,20',value:'0,90',unit:'m'};
const first=data=>data.vdc.records[0];

test('Demonstração VDC mantém os três registros isolados da obra',()=>{
  const d=project();
  assert.deepEqual(demoRecords({...d,demo:false}),[]);
  assert.equal(validateData(d),d);
  assert.equal(recordSummary(d).open,3);
  assert.equal(recordSummary(d,'2099-12-31').overdue,3);
  assert.equal(surveyRecords(d).length,1);
  assert.ok(Math.abs(deviation(surveyRecords(d)[0]).horizontal-.05)<1e-8);
  assert.ok(Math.abs(deviation(surveyRecords(d)[0]).vertical-.009)<1e-8);
  assert.doesNotThrow(()=>validateRecords(undefined));
});

test('Decisão e parecer preservam o autor, o prazo e o histórico, sem aprovar produção',()=>{
  const d=project(),r=d.vdc.records.find(x=>x.type==='decisions');
  const review={...r,status:'approved',responsible:'Obras',comment:'Sequência aprovada'};
  const next=saveRecord(d,review,'Maria');
  const item=first(next);
  assert.equal(item.history.at(-1).author,'Maria');
  assert.equal(item.history[1].previous.responsible,'Engenharia');
  assert.equal(item.history[0].status,'pending');
  assert.equal(item.status,'approved');
  assert.equal(recordSummary(next).approved,1);
  assert.equal(next.entries,d.entries);
  assert.equal(next.expenses,d.expenses);
  assert.equal(r.history.length,1);
  assert.throws(()=>saveRecord(next,review,'José'),/histórico mudou/);
  assert.throws(()=>saveRecord(d,{...review,comment:' '},'Maria'),/parecer/);
  assert.throws(()=>validateRecords([{...item,status:'pending'}]),/diverge/);
});

test('Qualidade registra não conformidade e só aceita após nova aferição válida',()=>{
  const d=project();
  const rejected=saveRecord(d,{...input,status:'rejected',value:'0,60',comment:'Refazer'},'QA');
  const review={...first(rejected),status:'approved',comment:'Nova medição'};
  assert.throws(()=>saveRecord(rejected,review,'QA'),/fora da faixa/);
  assert.throws(()=>saveRecord(rejected,{...review,value:null},'QA'),/Falta o valor/);
  assert.throws(()=>saveRecord(d,{...input,unit:''},'QA'),/unidade/);
  assert.throws(()=>saveRecord(d,{...input,low:2},'QA'),/mínimo/);
  const fixed=saveRecord(rejected,{...review,value:'0,85'},'QA');
  assert.equal(first(fixed).value,.85);
  assert.equal(first(fixed).history[1].previous.value,.6);
  assert.equal(validateData(fixed),fixed);
});

test('Mudança da origem esconde pontos locais e preserva a referência original de um levantamento UTM',()=>{
  const d=project(),local=surveyRecords(d)[0];
  assert.equal(currentSurvey({...d,mapReference:{...d.mapReference,minX:10}},local),null);
  const mapReference={...d.mapReference,crs:'EPSG:31983',minX:234000,minY:7926000};
  const g={...d,mapReference};
  assert.equal(surveyRecords(g).length,0);
  const p={easting:'234.010,15',northing:7926540};
  const sample={...input,type:'survey',planned:p,measured:{...p,easting:234010.20},method:'Estação total'};
  const next=saveRecord(g,sample,'Topografia');
  const [item]=surveyRecords(next);
  assert.equal(item.measured.crs,'EPSG:31983');
  assert.equal(deviation(item).vertical,null);
  assert.ok(Math.abs(deviation(item).horizontal-.05)<1e-8);
  const projected=surveyRecords({...next,mapReference:{...mapReference,minX:233900}})[0];
  assert.ok(Math.abs(projected.measured.x-item.measured.x-300)<1e-6);
  assert.equal(surveyRecords({...next,mapReference:{...mapReference,crs:'EPSG:31982'}}).length,0);
  assert.throws(()=>saveRecord(g,{...sample,status:'approved',comment:'OK',limitZ:0},'QA'),/cotas/);
  assert.throws(()=>saveRecord(g,{...sample,status:'approved',comment:'OK',limitXY:.02},'QA'),/horizontal/);
});

test('Vínculos com diário, exportação e anexos privados na cópia de segurança',()=>{
  const d=project();
  const fid='5d0f655f-5083-4d6b-a0fc-f2bfde128abc';
  const attachment={kind:'Laudo',sha256:'0'.repeat(64),id:fid,mime:'application/pdf',name:'a.pdf',size:120,
    path:[fid,fid,'diary',fid+'.pdf'].join('/')};
  assert.throws(()=>saveRecord(d,{...input,entryId:'inválido'},'QA'),/indisponível/);
  assert.throws(()=>saveRecord(d,{...input,sectionId:'D02'},'QA'),/serviço/);
  const item={...input,title:'=incorreto',entryId:d.entries.find(e=>e.sectionId==='D01').id};
  const d2=saveRecord(d,item,'QA',[attachment]);
  assert.match(recordsCSV(d2.vdc.records),/'=incorreto/);
  assert.equal(first(d2).attachments.length,1);
  const portable=detachDiaryFiles(d2);
  assert.equal(first(portable).attachments,undefined);
  assert.deepEqual(first(portable).archivedFiles,['Laudo · a.pdf']);
  assert.equal(validateData(portable),portable);
  assert.equal(resolvedArea([{id:'new',anchorSectionId:'D01'}],item).id,'new');
});
