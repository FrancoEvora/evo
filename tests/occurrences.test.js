import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,today,validateData} from '../src/model.js';
import {mapLocation,gpsLocation,comparePoint} from '../src/geoRecords.js';
import {moveAreaReferences} from '../src/areaSchema.js';
import {detachDiaryFiles} from '../src/diary.js';
import {addOccurrence,changeOccurrenceStatus,validateOccurrences} from '../src/occurrences.js';

const ref={coordinateMode:'meters',minX:500000,minY:7400000,scale:2,metersPerUnit:.5,ratio:1,crs:'EPSG:31983'};
const data={...emptyProject('Teste'),mapReference:ref};
const geo=mapLocation(data,[60,740]);
const gps=gpsLocation(data,{coords:{latitude:geo.latitude,longitude:geo.longitude,accuracy:7},timestamp:Date.now()});
const input={geo,title:'  Caixa obstruída  ',note:'  Limpar  ',responsible:'  Equipe Norte ',date:today()};

test('obra antiga abre e a ocorrência avulsa não altera execução, trechos ou custos',()=>{
  assert.equal(validateOccurrences(data),data);
  const saved=validateData(addOccurrence(data,{...input,amount:500,quantity:2,status:'resolved'}));
  const {occurrences:[item],...base}=saved;
  assert.deepEqual(base,data);
  assert.equal(item.title,'Caixa obstruída');
  assert.equal(item.responsible,'Equipe Norte');
  assert.equal(item.note,'Limpar');
  assert.equal(item.areaId,null);
  assert.equal(item.status,'open');
  assert.equal(item.amount,undefined);
  assert.equal(item.quantity,undefined);
  assert.deepEqual(validateData(JSON.parse(JSON.stringify(saved))),saved);
});

test('compara a leitura com o ponto UTM em metros e preserva ambos ao resolver e reabrir',()=>{
  const comparison=mapLocation(data,[66,732]);
  const opened=addOccurrence(data,{...input,geo:gps,comparison});
  const [item]=opened.occurrences;
  const offset=comparePoint(item.geo,item.comparison);
  assert.ok(Math.abs(offset.distance-5)<.001);
  assert.ok(offset.uncertain);
  const closed=validateData(changeOccurrenceStatus(opened,item.id,'resolved'));
  assert.equal(item.status,'open');
  assert.equal(closed.occurrences[0].status,'resolved');
  assert.ok(closed.occurrences[0].resolvedAt);
  const reopened=validateData(changeOccurrenceStatus(closed,item.id,'open'));
  assert.deepEqual(reopened.occurrences[0],{...item,resolvedAt:null});
  assert.throws(()=>changeOccurrenceStatus(closed,'inexistente','open'));
  assert.throws(()=>changeOccurrenceStatus(opened,item.id,'approved'));
  const alternate=mapLocation({...data,mapReference:{...ref,crs:'EPSG:31982'}},[66,732]);
  for(const point of [gps,alternate,{...comparison,northing:NaN}])
    assert.throws(()=>addOccurrence(data,{...input,geo:gps,comparison:point}));
});

test('aceita marcação na planta local sem inventar um fuso ou um trecho',()=>{
  const local={...data,mapReference:{...ref,crs:null}};
  const point=mapLocation(local,[133,162]);
  const saved=validateData(addOccurrence(local,{...input,geo:point,areaId:''}));
  assert.equal(saved.occurrences[0].geo.crs,null);
  assert.equal(saved.occurrences[0].areaId,null);
  assert.throws(()=>addOccurrence(local,{...input,geo:point,comparison:point}));
});

test('mantém a ocorrência no trecho ao converter um serviço legado em trecho com serviços',()=>{
  const section={id:'a',name:'Acesso',unit:'m²',target:60,points:[]};
  const legacy=validateData(addOccurrence({...data,sections:[section]},{...input,areaId:'a'}));
  const next=moveAreaReferences(legacy,'a','via');
  const area={id:'via',number:1,anchorSectionId:'a',name:'Acesso',street:'',selection:null};
  const linked={...section,areaId:'via',street:'',discipline:'Drenagem',service:'Tubo'};
  const saved=validateData({...next,sections:[linked],workAreas:[area]});
  assert.equal(saved.occurrences[0].areaId,'via');
  assert.throws(()=>addOccurrence(saved,{...input,areaId:'a'}));
  assert.throws(()=>addOccurrence(data,{...input,areaId:'outra obra'}));
});

test('fotos com ponto e ART usam validação do diário e cópia portátil mantém apenas os nomes',()=>{
  function file(kind,ext,mime){
    const id=crypto.randomUUID();
    return {id,kind,mime,name:'anexo.'+ext,size:4096,sha256:id.replaceAll('-','').repeat(2),
      path:[crypto.randomUUID(),crypto.randomUUID(),'diary',id+'.'+ext].join('/')};
  }
  const photo={...file('Foto','jpg','image/jpeg'),geo};
  const art=file('ART','pdf','application/pdf');
  const saved=validateData(addOccurrence(data,{...input,attachments:[photo,art]}));
  const portable=validateData(detachDiaryFiles(saved));
  assert.deepEqual(portable.occurrences[0].archivedFiles,['Foto · anexo.jpg','ART · anexo.pdf']);
  assert.equal(portable.occurrences[0].attachments,undefined);
  assert.equal(saved.occurrences[0].attachments.length,2);
  for(const files of [[photo,photo],[{...photo,path:'outra-obra'}],[{...art,geo}]])
    assert.throws(()=>addOccurrence(data,{...input,attachments:files}));
});

test('rejeita cadastro incompleto ou adulterado, inclusive na leitura de backup',()=>{
  const opened=addOccurrence(data,input);
  const [item]=opened.occurrences;
  const invalid=[null,{},[item,item],[null],...[
    {id:''},{title:'    '},{title:'x'.repeat(201)},{date:'2025-02-29'},{date:'2999-01-01'},
    {note:23},{responsible:[]},{createdAt:'hoje'},{geo:null},{geo:{...geo,easting:geo.easting+2}},
    {status:'approved'},{status:'resolved'},{areaId:'inexistente'},{attachments:[{}]},{archivedFiles:[{}]}
  ].map(patch=>[{...item,...patch}])];
  for(const occurrences of invalid)assert.throws(()=>validateData({...data,occurrences}));
});
