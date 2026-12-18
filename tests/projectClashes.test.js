import test from 'node:test';
import assert from 'node:assert/strict';
import {clashCatalog,projectClashes} from '../src/projectClashes.js';
import {emptyProject} from '../src/model.js';
import {parseLandXML} from '../src/landxml.js';
import {prepareCadImport,applyCadImport} from '../src/cadImport.js';
import {takeoffInventory} from '../src/takeoff.js';
import {createWorkArea} from '../src/workAreas.js';

const catalog=[
  {fileId:'A',discipline:'drenagem',revision:1,name:'Drenagem.dwg'},
  {fileId:'B',discipline:'agua',revision:1,name:'Água.dwg'}
];
const shape=(id,points,extra={})=>({id,name:id,points,
  source:{...catalog[id[0]==='A'?0:1],sourceType:'drawing',classification:{role:'reference'},objectId:id.slice(1),layer:'REDE'},...extra});
const data=(...cadDetails)=>({...emptyProject('Ensaio'),cadSources:structuredClone(catalog),
  mapReference:{coordinateMode:'meters',minX:0,minY:0,ratio:1,scale:2,metersPerUnit:.5},cadDetails});
const run=(project,options)=>projectClashes(clashCatalog(project),{fileA:'A',fileB:'B',...options});
const only=(project,options)=>{
  const {hits,truncated}=run(project,options);
  assert.equal(hits.length,1);assert.equal(truncated,false);return hits[0];
};
const a=shape('A1',[[0,0],[10,0]]), b=shape('B1',[[3,-2],[3,3]]);

test('Interseção entre projetos preserva os objetos, a posição no plano, os serviços e as medições',()=>{
  const p=data(a,b);
  p.sections=[{id:'coletor',name:'Rede leste',source:a.source,points:a.points}];
  p.cadAliases={B1:{name:'Adutora'}};
  const backup=structuredClone(p);
  const h=only(p);
  assert.equal(h.kind,'cross');
  assert.deepEqual(h.point,[3,0]);
  assert.equal(h.distance,0);
  assert.equal(h.vertical,null);
  assert.equal(h.a.objectId,h.b.objectId);
  assert.notEqual(h.a.fileId,h.b.fileId);
  assert.equal(h.a.areas[0].services[0].id,'coletor');
  assert.equal(h.b.name,'Adutora');
  assert.deepEqual(h.b.areas,[]);
  assert.equal(only(p,{fileA:'B',fileB:'A'}).id,h.id);
  assert.deepEqual(run(p,{fileB:'A'}).hits,[]);
  assert.deepEqual(p,backup);
});

test('Filtra camada, revisão e elementos ignorados ou substituídos, mesmo com o mesmo identificador CAD',()=>{
  const p=data(a,b);
  p.cadSources.push({fileId:'Antigo',supersededBy:'B'});
  p.cadDetails.push(...[
    {revision:2},{supersededBy:'A'},{classification:{role:'ignore'}},{fileId:'Antigo'},{layer:'Desvio'}
  ].map((change,i)=>shape('A'+(i+2),a.points,{source:{...a.source,objectId:String(i+2),...change}})));
  assert.equal(run(p).hits.length,2);
  assert.equal(only(p,{layerA:'Desvio'}).a.layer,'Desvio');
  assert.equal(run(p,{layerB:'Ausente'}).hits.length,0);
  const c=clashCatalog(p);
  assert.equal(c.sources.length,2);
  assert.deepEqual(c.sources[0].layers,[{name:'Desvio',count:1},{name:'REDE',count:1}]);
});

test('Trechos escolhidos em Quantitativos vinculam apenas os objetos da seleção vigente',()=>{
  const p=data(a,b);
  const rows=takeoffInventory(p).rows;
  assert.equal(rows.length,2);
  const next=createWorkArea(p,{name:'Ipês',discipline:'Drenagem',withService:true},{ids:[a.id],reviewed:true});
  const hit=only(next);
  assert.equal(hit.a.areas.length,1);
  assert.equal(hit.a.areas[0].name,'Ipês');
  assert.equal(hit.a.areas[0].services[0].id,next.sections[0].id);
  assert.equal(hit.b.areas.length,0);
  next.workAreas[0].selection.revision=2;
  if(next.sections[0].takeoff)next.sections[0].takeoff.revision=2;
  assert.equal(only(next).a.areas.length,0);
});

test('Contatos em vértices, sobreposição e pontos repetidos não multiplicam o mesmo achado',()=>{
  const A=shape('A1',[[0,0],[0,0],[5,0],[10,0]]);
  const B=shape('B1',[[5,-2],[5,0],[5,3]]);
  const h=only(data(A,B));
  assert.deepEqual(h.point,[5,0]);assert.equal(h.kind,'cross');
  assert.equal(only(data(A,shape('B1',[[5,0],[7,1]]))).kind,'touch');
  const overlap=only(data(A,shape('B1',[[10,0],[7,0],[5,0],[1,0]])));
  assert.equal(overlap.kind,'overlap');
  assert.equal(overlap.point[0],5.5);
  const runs=run(data(a,shape('B1',[[1,0],[3,0],[3,2],[5,2],[5,0],[7,0]])));
  assert.deepEqual(runs.hits.map(h=>h.point),[[2,0],[6,0]]);
  assert.equal(only(data(a,shape('B1',[[3,1],[5,0],[7,1]]))).kind,'touch');
  const two=run(data(a,shape('B1',[[2,-1],[2,1],[8,1],[8,-1]])));
  assert.equal(two.hits.length,2);assert.notEqual(two.hits[0].id,two.hits[1].id);
});

test('Contorno inclui o interior, o último lado e os dispositivos pontuais, sem preencher linhas abertas',()=>{
  const A=shape('A1',[[0,0],[10,0],[10,10],[0,10]],{closed:true});
  const point=shape('B1',[[2,3]]);
  assert.equal(only(data(A,point),{tolerance:2}).kind,'inside');
  assert.equal(only(data(A,shape('B1',[[0,3]]))).kind,'touch');
  assert.equal(only(data(A,shape('B1',[[-3,3],[2,3]]))).kind,'cross');
  assert.equal(only(data(A,shape('B1',[[2,1],[8,3]]))).kind,'inside');
  assert.equal(run(data({...A,closed:false},point)).hits.length,0);
});

test('A proximidade é medida em metros pela projeção no segmento, inclusive sem vértice próximo',()=>{
  const p=data(a,shape('B1',[[5,2],[6,3]]));
  assert.equal(run(p,{tolerance:.999}).hits.length,0);
  const h=only(p,{tolerance:1});
  assert.equal(h.kind,'near');
  assert.deepEqual(h.pointA,[5,0]);assert.deepEqual(h.pointB,[5,2]);
  assert.deepEqual(h.point,[5,1]);assert.equal(h.distance,1);
  for(const tolerance of [-1,NaN,51])assert.throws(()=>run(p,{tolerance}),/proximidade/);
  p.mapReference=null;
  assert.equal(run(p).hits.length,0);assert.throws(()=>run(p,{tolerance:1}),/escala/);
  assert.equal(only({...data(a,b),mapReference:null}).distance,0);
});

function install(data,file,coords,elevations,wall) {
  const [one,two]=['P1','P2'].map((name,i)=>
    '<Struct name="'+name+'"><Center>'+coords[i]+'</Center><Invert refPipe="T1" elev="'+elevations[i]+'"/></Struct>');
  const shape='<CircPipe diameter="500" thickness="'+wall+'"/>';
  const parsed=parseLandXML('<LandXML xmlns="http://www.landxml.org/schema/LandXML-1.2" version="1.2">'+
    '<Units><Metric linearUnit="meter" diameterUnit="millimeter"/></Units>'+
    '<PipeNetwork name="Rede" pipeNetType="'+(file.fileId==='A'?'storm':'water')+'">'+
    '<Structs>'+one+two+'</Structs><Pipes><Pipe refStart="P1" refEnd="P2" name="T1">'+shape+'</Pipe></Pipes>'+
    '</PipeNetwork></LandXML>');
  const source={...file,sha256:file.fileId};
  return applyCadImport(data,prepareCadImport(data,parsed,{source,confirmedReference:true,selected:parsed.features.map(f=>f.id)}),source);
}
test('Dois LandXML com redes homônimas resolvem os Inverts por arquivo e interpolam a cota no cruzamento',()=>{
  const p=install(emptyProject('Teste'),catalog[0],['100 200','100 220'],[100,98],.05);
  const twin=z=>install(p,catalog[1],['90 205','110 205'],[z,z],.05);
  const h=only(twin(100));
  assert.ok(h.vertical.conflict);
  assert.equal(h.vertical.zA,99.5);
  assert.equal(h.vertical.zB,100);
  assert.ok(Math.abs(h.vertical.clearance+.1)<1e-8);
  const gap=only(twin(101));
  assert.ok(!gap.vertical.conflict);
  assert.ok(Math.abs(gap.vertical.clearance-.9)<1e-8);
  assert.equal(only(twin(99)).vertical.conflict,true);
});
test('Sem espessura, sem cota ligada ao tubo ou em curva, a triagem fica em planta',()=>{
  const p=install(emptyProject('Teste'),catalog[0],['100 200','100 220'],[100,98],.05);
  const other=install(p,catalog[1],['90 205','110 205'],[100,100],.05);
  for(const change of [{thicknessMeters:undefined},{curved:true},{refEnd:'Outro'},{diameterMeters:0}]){
    const copy=structuredClone(other);
    Object.assign(copy.cadDetails[2].properties,change);
    assert.equal(only(copy).vertical,null);
  }
  other.cadDetails[0].properties.inverts[0].refPipe='Outro';
  assert.equal(only(other).vertical,null);
});
test('A busca espacial ignora pares distantes e indica a análise parcial quando excede o limite',()=>{
  const p=data();
  for(let i=0;i<2000;i++)p.cadDetails.push(shape('A'+i,[[0,i],[1,i]]),shape('B'+i,[[.5,i]]));
  const all=run(p,{limit:2000});
  assert.equal(all.pairs,2000);assert.equal(all.hits.length,2000);assert.equal(all.truncated,false);
  const partial=run(p,{limit:30});
  assert.equal(partial.truncated,true);assert.equal(partial.hits.length,30);
});
