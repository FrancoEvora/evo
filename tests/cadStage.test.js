import test from 'node:test';
import assert from 'node:assert/strict';
import {ACadVersion,CadDocument,DwgWriter,Layer,Line,XYZ} from '@node-projects/acad-ts';
import {parseDWG} from '../src/dwgReader.js';
import {parseDXF} from '../src/dxf.js';
import {parseLandXML} from '../src/landxml.js';
import {analyzeCadImport,classifyCadFeature,mergeCadLayerRules} from '../src/cadIntelligence.js';
import {priorSources,stageDrawing} from '../src/cadStage.js';
import {fileHash,newOriginal,originalParts,uploadOriginal,retrieveOriginal} from '../src/cadFiles.js';
import {guessDiscipline,orderCadFiles} from '../src/cadDiscipline.js';
import {emptyProject,validateData} from '../src/model.js';
import {withLegacySection} from './legacySection.js';

const MiB=1024*1024;
const blank=()=>emptyProject('Obra sintética');
const persist=data=>validateData(JSON.parse(JSON.stringify(data)));

function stage(data,parsed,options){
 const {roles,decisions}=analyzeCadImport(parsed);
 return stageDrawing(data,parsed,{owner:'owner',project:'project',confirmedReference:true,
  roles,classification:decisions,...options});
}

// Generate a valid tiny DWG; the other revision tests exercise the staging boundary directly.
function dwg(){
 const doc=new CadDocument();
 doc.header.version=ACadVersion.AC1032;
 doc.header.insUnits=6;
 const axis=new Line();
 axis.layer=new Layer('EIXOS');
 doc.layers.add(axis.layer);
 axis.startPoint=new XYZ(0,0,0);
 axis.endPoint=new XYZ(40,0,0);
 doc.modelSpace.entities.add(axis);
 return DwgWriter.writeToBuffer(doc);
}
function urban(version=1,{end=40,start=0,station=0,lotWidth=10,omitRoad=false}={}){
 const features=[
  {id:'L',kind:'drawing',name:'Lote 1',layer:'LOTES',closed:true,
   points:[[0,2],[lotWidth,2],[lotWidth,12],[0,12],[0,2]],length:20+2*lotWidth}
 ];
 if(!omitRoad)features.push({id:'R',kind:'drawing',layer:'EIXOS',name:'Rua A',closed:false,
  points:[[start,0],[end,0]],length:Math.abs(end-start),distances:[0,Math.abs(end-start)],stationStart:station});
 const parsed={format:'dwg',discipline:'urbanismo',features,sourceUnit:'meters',warnings:[]};
 const options={file:new File(['synthetic-'+version],'urbanístico.dwg'),sha256:'hash-'+version};
 return (data,extra={})=>stage(data,parsed,{...options,...extra});
}

test('DWG read from a stored native original reuses its identity, content and path',async()=>{
 const bytes=dwg(),file=new File([bytes],'eixos.dwg'),sha256=await fileHash(file);
 const parsed={...parseDWG(bytes),discipline:'viario'};
 const data=blank();
 const saved={...newOriginal(file,'dwg','owner','project'),nativeSource:{sha256,role:'roads',revision:1}};
 data.files.push(saved);
 const base=stage(data,parsed,{file,sha256});
 assert.equal(base.upload,null);
 assert.equal(base.record.path,saved.path);
 assert.equal(base.next.files.length,1);
 assert.equal(base.next.roads.length,1);
 assert.equal(base.next.roads[0].source.fileId,saved.id);
 assert.equal(base.next.roads[0].source.sha256,sha256);
 assert.equal(base.next.roads[0].source.sourceLengthMeters,40);
 assert.deepEqual(data.files,[saved]);
 assert.deepEqual(priorSources(base.next,sha256),[]);
 const copy=new File([file],'eixos renomeados.dwg');
 assert.throws(()=>stage(persist(base.next),parsed,{file:copy,sha256}),/já estão|já importad/);
});

test('reopening an identical DWG can add an omitted layer without a duplicate upload or duplicate road',()=>{
 const first=urban()(blank(),{roles:{R:'roads',L:'ignore'}});
 assert.ok(first.upload);
 assert.equal(first.next.lots.length,0);
 const second=urban()(persist(first.next));
 assert.equal(second.upload,null);
 assert.equal(second.next.files.length,1);
 assert.equal(second.next.cadSources.length,1);
 assert.equal(second.next.lots.length,1);
 assert.equal(second.next.roads.length,1);
 assert.equal(second.prepared.skipped,1);
 assert.equal(second.next.roads[0].id,first.next.roads[0].id);
 assert.equal(second.next.lots[0].source.fileId,first.record.id);
});

test('discipline detection and file ordering prefer urbanism, then axes, without disturbing sibling order',()=>{
 const names=['SDU.dwg','viário.xml','urb-01.dxf','energia.dwg','URBANÍSTICO-02.dwg','eixos.dwg','drenagem.xml'];
 const queue=names.map(name=>({name}));
 assert.deepEqual(orderCadFiles(queue).map(f=>f.name),[2,4,1,5,0,3,6].map(i=>names[i]));
 assert.deepEqual(queue.map(f=>f.name),names);
 for(const [name,expected] of [
  ['redes pluviais.dwg','drenagem'],['Sinalização de vias.dxf','sinalizacao'],['Água potável.xml','agua'],
  ['SES.xml','esgoto'],['pavimento.dwg','pavimentacao'],['terraplenagem.dwg','terraplanagem'],
  ['iluminação.dwg','energia'],['sem identificação.dwg','outros']
 ])assert.equal(guessDiscipline(name),expected);
 assert.equal(guessDiscipline('a.dwg',{features:[{layer:'LOTES'}]}),'urbanismo');
 assert.equal(guessDiscipline('a.xml',{features:[{semantic:'drenagem'}]}),'drenagem');
});

test('a mixed DWG, DXF and LandXML batch preserves one reference and each source type',()=>{
 const mixed=urban()(blank(),{roles:{R:'ignore',L:'lots'}});
 const dxf=['0','SECTION','2','HEADER','9','$INSUNITS','70','6','0','ENDSEC','0','SECTION','2','ENTITIES',
  '0','LINE','5','F1','8','EIXOS','10','0','20','2','11','40','21','2','0','ENDSEC','0','EOF',''].join('\n');
 const axes=stage(mixed.next,{...parseDXF(dxf),discipline:'viario'},{file:new File([dxf],'eixos.dxf'),sha256:'dx'});
 const xml='<LandXML><Units><Metric linearUnit="meter"/></Units><PipeNetworks><PipeNetwork name="Pluvial" pipeNetType="storm"><Structs><Struct name="PV1"><Center>2 0</Center></Struct></Structs></PipeNetwork></PipeNetworks></LandXML>';
 const parsed={...parseLandXML(xml),discipline:'drenagem'};
 const options={file:new File([xml],'drenagem.landxml'),sha256:'lx'};
 assert.throws(()=>stage(axes.next,parsed,{...options,confirmedReference:false}),/Confirme/);
 const final=persist(stage(axes.next,parsed,options).next);
 assert.deepEqual(final.mapReference,mixed.next.mapReference);
 assert.deepEqual(final.sourceExtent,[0,2,40,12]);
 assert.deepEqual(final.cadSources.map(s=>s.format),['dwg','dxf','landxml']);
 assert.deepEqual(final.files.map(f=>f.type),['xml','dxf','dwg']);
 assert.deepEqual(final.cadDetails[0].points[0],final.roads[0].points[0]);
 assert.deepEqual(final.lots[0].points[0],final.roads[0].points[0]);
 assert.equal(final.cadDetails[0].semantic,'drenagem');
 assert.equal(mixed.next.files.length,1);
 assert.equal(axes.next.files.length,2);
});

test('a revision without dependent sections archives the original and recomputes extents',()=>{
 const first=urban()(blank());
 const base=persist(first.next);
 const revision=urban(2,{end:28});
 assert.throws(()=>revision(base),/outra revisão/);
 assert.throws(()=>revision(base,{replaceId:'missing'}),/anterior/);
 const second=revision(base,{replaceId:first.record.id});
 const current=persist(second.next);
 assert.deepEqual(second.comparison,{retained:1,removed:1,added:1});
 assert.deepEqual(current.sourceExtent,[0,0,28,12]);
 assert.deepEqual(current.mapReference,base.mapReference);
 assert.equal(current.lots[0].id,base.lots[0].id);
 assert.notEqual(current.roads[0].id,base.roads[0].id);
 assert.equal(current.files.length,2);
 assert.equal(current.files[1].cadImport.supersededBy,second.record.id);
 assert.equal(current.files[1].path,first.record.path);
 assert.equal(current.cadSources[0].supersededBy,second.record.id);
 assert.equal(current.cadSources[1].replaces,first.record.id);
 assert.equal(current.cadSources[1].revision,2);
 assert.deepEqual(priorSources(current,'hash-3').map(s=>s.fileId),[second.record.id]);
 assert.throws(()=>urban()(current),/arquivada/);
 assert.deepEqual(base,persist(first.next));
});

test('As revisões e camadas adicionais não trocam a disciplina nem substituem o urbanístico por drenagem',()=>{
 const base=urban()(blank());
 const project=persist(base.next);
 const feature={id:'D',kind:'drawing',layer:'REDE PLUVIAL',name:'Coletor',points:[[0,4],[10,4]],length:10};
 const drawing={format:'dwg',discipline:'drenagem',features:[feature],sourceUnit:'meters',warnings:[]};
 const opts={file:new File(['coletores'],'Drenagem.dwg'),sha256:'drenagem-1'};
 assert.deepEqual(priorSources(project,opts.sha256,'drenagem'),[]);
 assert.throws(()=>stage(project,drawing,{...opts,replaceId:base.record.id}),/mesma disciplina/);
 assert.throws(()=>stage(project,drawing,{...opts,sha256:base.record.cadImport.sha256}),/mantenha a disciplina/);
 assert.throws(()=>stage(project,drawing,{...opts,file:new File(['coletores'],base.record.name)}),/outra disciplina/);
 const network=stage(project,drawing,opts);
 const next=persist(network.next);
 assert.deepEqual(priorSources(next,'drenagem-2','drenagem').map(s=>s.fileId),[network.record.id]);
 const revision=stage(next,drawing,{...opts,sha256:'drenagem-2',replaceId:network.record.id});
 assert.equal(revision.record.cadImport.revision,2);
 assert.equal(revision.record.cadImport.replaces,network.record.id);
 assert.deepEqual(revision.next.files.find(f=>f.id===base.record.id),project.files[0]);
 assert.deepEqual(revision.next.roads,project.roads);
 assert.deepEqual(revision.next.lots,project.lots);
 assert.equal(revision.next.sections.length,0);
});

test('Um filtro do urbanístico não esconde uma camada de mesmo nome em outro projeto técnico',()=>{
 const pipe={id:'D',kind:'drawing',layer:'TUBOS',points:[[0,1],[1,1]]};
 let rules=mergeCadLayerRules([],{TUBOS:'ignore'},'urbanismo');
 rules=mergeCadLayerRules(rules,{TUBOS:'reference'},'drenagem');
 assert.equal(rules.length,2);
 const read=discipline=>classifyCadFeature(pipe,'dwg',rules,discipline);
 assert.equal(read('urbanismo').role,'ignore');
 assert.equal(read('drenagem').role,'reference');
 assert.equal(read('drenagem').semantic,'drenagem');
 assert.equal(read('agua').semantic,'agua');
 assert.equal(read('agua').learned,undefined);
 assert.deepEqual(persist({...blank(),cadLayerRules:rules}).cadLayerRules,rules);
});

test('linked sections allow lot-only revisions but reject changes in axis, direction or stations',()=>{
 const first=urban()(blank());
 const base=withLegacySection(first.next);
 const sectionId=base.sections[0].id;
 base.sections[0].needsQuantityReview=false;
 base.resources=[{id:'supply',sectionId,quantity:1,used:1,price:42,stock:0}];
 base.entries=[{id:'entry',sectionId,quantity:1,state:'approved'}];
 base.expenses=[{id:'bill',sectionId,amount:42,paid:true}];
 const data=persist(base),before=structuredClone(data),opts={replaceId:first.record.id};
 const next=urban(2,{lotWidth:12})(data,opts).next;
 assert.equal(next.roads[0].id,data.sections[0].roadId);
 assert.equal(next.lots[0].area,120);
 assert.equal(next.sections[0].source.sha256,'hash-1');
 assert.equal(next.roads[0].source.sha256,'hash-2');
 for(const key of ['sections','resources','entries','expenses'])assert.deepEqual(next[key],before[key]);
 assert.equal(next.sections.length,1);
 assert.equal(next.sections[0].id,sectionId);
 for(const change of [{end:41},{start:40,end:0},{station:10},{omitRoad:true}]){
  assert.throws(()=>urban(2,change)(data,opts),/bloqueada|trechos ligados/);
  assert.deepEqual(data,before);
 }
});

function memoryBucket(){
 const blobs=new Map();
 return {
  blobs,
  async upload(path,blob,options){
   assert.equal(options.upsert,false);
   assert.equal(options.contentType,'application/octet-stream');
   if(blobs.has(path))return {error:Error('Duplicado')};
   blobs.set(path,blob);
   return {error:null};
  },
  async download(path){return blobs.has(path)?{data:blobs.get(path)}:{error:Error('Ausente')};}
 };
}

test('private originals enforce size limits and keep small files in one object',async()=>{
 const file=new File(['abc'],'eixos.dxf');
 const doc=newOriginal(file,'dxf','owner','project');
 const storage=memoryBucket();
 assert.equal(doc.path,'owner/project/'+doc.id+'.dxf');
 assert.equal(await fileHash(file),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
 await uploadOriginal(storage,doc,file);
 assert.equal(await (await retrieveOriginal(storage,doc)).text(),'abc');
 assert.equal(originalParts('x',{size:10*MiB},'dwg').path,'x.dwg');
 assert.equal(originalParts('x',{size:50*MiB},'dwg').parts.at(-1).end,50*MiB);
 for(const [size,type] of [[0,'dwg'],[10*MiB+1,'dxf'],[50*MiB+1,'dwg']]){
  assert.throws(()=>originalParts('x',{size},type),/Tamanho/);
 }
});

test('multipart DWGs are restored in order and fail on missing, short, corrupt or overlapping parts',async()=>{
 const file=new File([new Uint8Array(6*MiB),new Uint8Array(6*MiB).fill(17),'abc'],'original.dwg');
 const sha256=await fileHash(file);
 const doc={...newOriginal(file,'dwg','owner','project'),cadImport:{sha256}};
 const storage=memoryBucket();
 assert.deepEqual(doc.parts.map(p=>[p.start,p.end]),[[0,6*MiB],[6*MiB,12*MiB],[12*MiB,12*MiB+3]]);
 assert.ok(doc.parts.every(p=>p.path.startsWith('owner/project/'+doc.id+'-')));
 await uploadOriginal(storage,doc,file);
 const restored=await retrieveOriginal(storage,doc);
 assert.equal(restored.name,file.name);
 assert.equal(restored.size,file.size);
 assert.equal(await fileHash(restored),sha256);
 await assert.rejects(uploadOriginal(storage,doc,file),/Duplicado/);
 const last=doc.parts.at(-1);
 await assert.rejects(retrieveOriginal(storage,{...doc,parts:[...doc.parts.slice(0,2),{...last,start:last.start-1}]}),/Intervalo/);
 storage.blobs.set(last.path,new Blob(['xyz']));
 await assert.rejects(retrieveOriginal(storage,doc),/diverge/);
 storage.blobs.set(last.path,new Blob(['a']));
 await assert.rejects(retrieveOriginal(storage,doc),/incompleta/);
 storage.blobs.delete(last.path);
 await assert.rejects(retrieveOriginal(storage,doc),/Ausente/);
});

test('an additional selection updates the full source extent and reports only the newly added features',()=>{
 const first=urban()(blank(),{roles:{R:'roads',L:'ignore'}});
 const second=urban()(persist(first.next));
 assert.deepEqual(second.next.cadSources[0].sourceExtent,[0,0,40,12]);
 assert.deepEqual(second.record.cadImport.counts,{roads:1,lots:1,reference:0});
 assert.deepEqual(second.counts,{roads:0,lots:1,reference:0});
});

test('resume an interrupted upload without rewriting earlier private objects',async()=>{
 const file=new File([new Uint8Array(11*MiB)],'base.dwg');
 const doc=newOriginal(file,'dwg','a','b');
 const storage=memoryBucket(),done=new Set();
 const offline={upload:(path,...args)=>done.size?{error:Error('offline')}:storage.upload(path,...args)};
 await assert.rejects(uploadOriginal(offline,doc,file,done),/offline/);
 assert.equal(done.size,1);
 await uploadOriginal(storage,doc,file,done);
 assert.equal(done.size,2);
 assert.equal((await retrieveOriginal(storage,doc)).size,file.size);
});

test('overlapping drawings retain distinct axes without creating sections',()=>{
 const a=urban()(blank());
 const b=urban(2,{end:80})(a.next,{file:new File(['another'],'another.dwg')});
 assert.equal(b.next.roads.length,2);
 assert.deepEqual(new Set(b.next.roads.map(r=>r.source.fileId)),new Set([a.record.id,b.record.id]));
 assert.deepEqual(b.next.sections,[]);
});

test('revisão preserva geometria usada em quantitativo adotado ou bloqueia a troca',()=>{
 const first=urban()(blank());
 const id=first.next.lots[0].id;
 const data=persist({...first.next,sections:[{id:'S',name:'Área 01',target:100,unit:'m²',points:[],takeoff:{items:[{id}]}}]});
 const replaceId=first.record.id;
 assert.throws(()=>urban(2,{lotWidth:11})(data,{replaceId}),/quantitativo adotado/);
 const second=urban(2)(data,{replaceId});
 assert.equal(second.next.lots[0].id,id);
 assert.equal(second.next.sections[0].target,100);
});
