import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {prepareDiaryFile,retrieveDiaryFile,uploadDiaryFiles,validateDiaryAttachments} from '../src/diaryFiles.js';
import {attachToEntry,openDiary,serializeDiary} from '../src/diary.js';
import {gpsLocation,mapLocation} from '../src/geoRecords.js';

const pdf = (text='Registros de campo')=>new File(['%PDF-1.7\n'+text+'\n%%EOF\n'],'ART 100.pdf',{type:'application/pdf'});
const attachment = (body='Teste')=>({file:pdf(body),kind:'ART'});
const photo = ()=>new File([Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64')],'Vista lateral.png',{type:'image/png'});
// Two genuine ZIP entries for the OOXML content list and main Word document.
const word=Buffer.from('UEsDBBQAAAAAAFeEkF3HHBc8CAAAAAgAAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbDxUeXBlcy8+UEsDBBQAAAAAAFeEkF1fW9FMCwAAAAsAAAARAAAAd29yZC9kb2N1bWVudC54bWw8ZG9jdW1lbnQvPlBLAQIUAxQAAAAAAFeEkF3HHBc8CAAAAAgAAAATAAAAAAAAAAAAAACAAQAAAABbQ29udGVudF9UeXBlc10ueG1sUEsBAhQDFAAAAAAAV4SQXV9b0UwLAAAACwAAABEAAAAAAAAAAAAAAIABOQAAAHdvcmQvZG9jdW1lbnQueG1sUEsFBgAAAAACAAIAgAAAAHMAAAAAAA==','base64');

function bucket() {
  const logs={writes:[],reads:[],objects:new Map()};
  const storage={
    async upload(path,blob,options) {
      assert.equal(options.upsert,false);
      assert.equal(blob.type,options.contentType);
      logs.writes.push(path);
      if(logs.objects.has(path)) return {error:new Error('duplicate')};
      logs.objects.set(path,blob);
      return {error:null};
    },
    async download(path) {
      logs.reads.push(path);
      return {data:logs.objects.get(path)};
    }
  };
  const client={storage:{from(name){assert.equal(name,'manny-files');return storage;}}};
  return {logs,storage,ctx:{client,owner:crypto.randomUUID(),project:crypto.randomUUID()}};
}

test('No storage for demo or empty forms. Eight files allowed per record',async()=>{
  validateDiaryAttachments();
  validateDiaryAttachments([]);
  assert.deepEqual(await uploadDiaryFiles(undefined,[]),[]);
  await assert.rejects(uploadDiaryFiles({},[attachment()]),/conta/);
  const {ctx,logs}=bucket();
  const items=Array.from({length:9},(_,i)=>attachment(String(i)));
  await assert.rejects(uploadDiaryFiles(ctx,items),/8 anexos/);
  assert.equal(logs.writes.length,0);
  const stored=await uploadDiaryFiles(ctx,items.slice(0,8));
  assert.equal(stored.length,8);
  await assert.rejects(uploadDiaryFiles(ctx,[attachment('0')],stored.slice(0,1)),/repetido/);
  await assert.rejects(uploadDiaryFiles(ctx,[attachment('9')],stored),/8 anexos/);
  assert.equal(logs.writes.length,8);
});

test('Photo, ART and Word are private, scoped, immutable and verified on read',async()=>{
  const {ctx,logs}=bucket();
  const items=[{file:photo(),kind:'Foto'},attachment(),{file:new File([word],'avaliação.DOCX'),kind:'Laudo'}];
  const results=await uploadDiaryFiles(ctx,items);
  assert.equal(logs.reads.length,0);
  assert.equal(logs.objects.get(results[2].path).type,'application/octet-stream');
  assert.deepEqual(results.map(a=>a.kind),['Foto','ART','Laudo']);
  validateDiaryAttachments(JSON.parse(JSON.stringify(results)));
  for (const [i,a] of results.entries()) {
    const {file}=items[i];
    assert.equal(a.path,[ctx.owner,ctx.project,'diary',a.id+'.'+file.name.split('.').pop().toLowerCase()].join('/'));
    assert.equal(a.name,file.name);
    assert.equal(a.size,file.size);
    assert.equal(a.sha256,createHash('sha256').update(Buffer.from(await file.arrayBuffer())).digest('hex'));
    assert.equal('file' in a,false);
    const original=await retrieveDiaryFile(ctx,a);
    assert.equal(original.type,a.mime);
    assert.deepEqual(await original.arrayBuffer(),await file.arrayBuffer());
  }
});

test('Validate entire batch before writing and reject disguised, empty, oversized or duplicated files',async()=>{
  const {ctx,logs}=bucket();
  for (const bad of [
    new File([],'vazio.pdf'),new File(['no'],'outro.svg'),new File(['text'],'foto.png',{type:'image/png'}),
    new File(['%PDF-1.7'],'arte.pdf'),new File(['text'],'../foto.jpg'),
    new File([new Uint8Array(10485761)],'grande.pdf'),
    new File([word],'incorreto.xlsx'),new File([word.subarray(0,55)],'incompleto.docx')
  ]) {
    await assert.rejects(uploadDiaryFiles(ctx,[attachment(),{file:bad,kind:'Outro'}]));
  }
  await assert.rejects(uploadDiaryFiles(ctx,[attachment(),attachment()]),/repetido/);
  await assert.rejects(uploadDiaryFiles(ctx,[{...attachment(),kind:'desconhecido'}]));
  assert.equal(logs.writes.length,0);
  const maxPdf=new File(['%PDF-1.7',new Uint8Array(10485760-13),'%%EOF'],'limite.pdf');
  assert.equal((await prepareDiaryFile(maxPdf)).size,10485760);
});

test('Block forged paths before any read and detect tampering in content or metadata',async()=>{
  const {ctx,logs}=bucket();
  const [a]=await uploadDiaryFiles(ctx,[attachment('abc')]);
  for (const path of [
    a.path.replace(ctx.owner,crypto.randomUUID()),a.path.replace(ctx.project,crypto.randomUUID()),
    a.path.replace('/diary/','/other/'),a.path.replace(a.id,crypto.randomUUID()),
    a.path+'/../other',a.path+'?download=1',a.path.replace('/diary/','/%2Fdiary/')
  ]) {
    await assert.rejects(retrieveDiaryFile(ctx,{...a,path}));
  }
  for (const change of [{size:0},{mime:'text/html'},{sha256:'??'},{name:'x.jpg'},{kind:''}]) {
    await assert.rejects(retrieveDiaryFile(ctx,{...a,...change}));
  }
  assert.equal(logs.reads.length,0);
  logs.objects.set(a.path,pdf('xyz'));
  await assert.rejects(retrieveDiaryFile(ctx,a),/diverge/);
  logs.objects.delete(a.path);
  await assert.rejects(retrieveDiaryFile(ctx,a),/Falha/);
});

test('Keep successful uploads after failure, and reuse verified receipts only within the same scope',async()=>{
  const {ctx,logs,storage}=bucket();
  const original=storage.upload;
  const items=[attachment('1'),attachment('2')];
  storage.upload=async(...args)=>logs.writes.length===1?{error:new Error('offline')}:original(...args);
  await assert.rejects(uploadDiaryFiles(ctx,items),/enviar/);
  assert.equal(logs.writes.length,1);
  storage.upload=original;
  const [first,second]=await uploadDiaryFiles(ctx,items);
  assert.deepEqual(logs.writes,[first.path,second.path]);
  const saved=await uploadDiaryFiles(ctx,[{...items[0],kind:'Laudo'}]);
  assert.equal(saved[0].kind,'Laudo');
  assert.equal(logs.writes.length,2);
  const [other]=await uploadDiaryFiles({...ctx,project:crypto.randomUUID()},[items[0]]);
  assert.notEqual(other.path,first.path);
  assert.equal(logs.writes.length,3);
});

test('A lost response after server persistence or concurrent request does not create another object',async()=>{
  const {ctx,logs,storage}=bucket();
  const original=storage.upload;
  storage.upload=async(...args)=>{await original(...args);throw Error('timeout');};
  const items=[attachment()];
  const [a,b]=await Promise.all([uploadDiaryFiles(ctx,items),uploadDiaryFiles(ctx,items)]);
  assert.deepEqual(a,b);
  assert.equal(logs.writes.length,1);
  assert.deepEqual(logs.reads,[a[0].path]);
});

test('Associate a position only with the chosen new photo, preserving the entry and original bytes',async()=>{
  const {ctx,logs}=bucket();
  const plan={mapReference:{coordinateMode:'meters',crs:'SA-SIR-23S',minX:233500,minY:7927000,scale:1}};
  const original=mapLocation(plan,[90,650]);
  const geo=gpsLocation(plan,{coords:{latitude:original.latitude,longitude:original.longitude,accuracy:4},timestamp:Date.now()});
  const item={file:photo(),kind:'Foto'};
  const [saved,document]=await uploadDiaryFiles(ctx,[{...item,geo},attachment()]);
  const entry={id:'log',kind:'standalone',geo:original,attachments:[document]};
  const updated=attachToEntry({entries:[entry]},entry.id,[saved]);
  const [reopened]=openDiary(JSON.parse(JSON.stringify(serializeDiary(updated)))).entries;
  assert.deepEqual(reopened.geo,original);
  assert.equal(reopened.attachments[0].geo,undefined);
  assert.deepEqual(reopened.attachments[1].geo,geo);
  const image=await retrieveDiaryFile(ctx,reopened.attachments[1]);
  assert.deepEqual(await image.arrayBuffer(),await item.file.arrayBuffer());
  const [untagged]=await uploadDiaryFiles(ctx,[item]);
  assert.equal(untagged.path,saved.path);
  assert.equal(Object.hasOwn(untagged,'geo'),false);
  assert.equal(logs.writes.length,2);
});

test('Reject invalid photo coordinates and document tags before storage access',async()=>{
  const {ctx,logs}=bucket();
  const geo=mapLocation({mapReference:{coordinateMode:'meters',minX:0,minY:0,scale:1}},[125,630]);
  const item={file:photo(),kind:'Foto',geo};
  await assert.rejects(uploadDiaryFiles(ctx,[{...attachment(),geo}]),/somente a uma foto/);
  await assert.rejects(uploadDiaryFiles(ctx,[{...attachment(),kind:'Foto',geo}]),/somente a uma foto/);
  await assert.rejects(uploadDiaryFiles(ctx,[{...item,kind:'ART'}]),/somente a uma foto/);
  await assert.rejects(uploadDiaryFiles(ctx,[attachment(),{...item,geo:{...geo,northing:null}}]));
  assert.equal(logs.writes.length,0);
  const [tagged]=await uploadDiaryFiles(ctx,[item]);
  assert.deepEqual(tagged.geo,geo);
  await assert.rejects(retrieveDiaryFile(ctx,{...tagged,geo:{...geo,source:'gps'}}));
  assert.equal(logs.reads.length,0);
});
