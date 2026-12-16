import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {exampleTakeoffProject,takeoffInventory,takeoffGroups,byProximity,calculateTakeoff,adoptTakeoff,takeoffChanged,reservations} from '../src/takeoff.js';

const object=(id,points,layer='TUBO',sourceType='drawing',extra={})=>({
  id,name:id,points,layer,semantic:'drenagem',
  source:{name:'drenagem.dwg',fileId:'file',revision:1,sha256:'hash',layer,objectId:'oid-'+id,sourceType},...extra
});
const line=object('a',[[0,0],[3,4]]);
const second=object('b',[[3,4],[3,6]]);
const ring=(id,x,y,w,h)=>object(id,[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],'CALÇADAS','drawing',{closed:true,semantic:'pavimentacao'});
const make=(...items)=>({
  ...emptyProject('Teste'),cadDetails:items,
  mapReference:{coordinateMode:'meters',scale:.5,ratio:1,minX:0,minY:0,metersPerUnit:2},
  sections:[0,1].map(i=>({id:'s'+i,name:'Trecho '+i,points:[[1,i],[5,i]],target:1,unit:'un',needsQuantityReview:true}))
});
const adopt=(data,ids,opts={})=>adoptTakeoff(data,{sectionId:'s0',ids,reviewed:true,...opts});

test('Agrupa por camada, tipo e arquivo em XY. Exclui anotações, segmentos de símbolos e traços de talude',()=>{
  const device=object('d',[[1,2]],'H2-DISPOSITIVO','structure',{properties:{block:'PV'}});
  const other=object('c',[[2,3],[5,5]]);
  other.source.fileId='other'; other.source.name='água.dwg';
  const d=make(line,second,device,other,object('e',line.points,'H2-DISPOSITIVO'),
    object('f',line.points,'COTAS-TUBO'),object('g',line.points,'F-HZ-OFFSET-ATERRO','drawing',{semantic:'terraplanagem'}),
    object('h',line.points,'DESENHO'),object('i',line.points,'HACHURA'),object('j',[[2,2],[2,2]]));
  const {rows,skipped}=takeoffInventory(d);
  assert.equal(skipped,6);
  const groups=takeoffGroups(rows);
  assert.equal(groups.length,3);
  assert.equal(groups.find(g=>g.kind.includes('PV')).total,1);
  assert.equal(groups.find(g=>g.unit==='m'&&g.file==='drenagem.dwg').total,14);
  assert.equal(takeoffInventory({...d,mapReference:null}).rows.length,0);
  assert.equal(takeoffInventory({...d,cadSources:[{fileId:'file',supersededBy:'new'}]}).rows.length,1);
});

test('Converte pares de bordas em um único eixo estimado e registra os dois objetos sem dobrar a metragem',()=>{
  const a=object('a',[[0,0],[10,0]]), b=object('b',[[10.02,.3],[0,.3]]);
  const d=make(a,b),rows=takeoffInventory(d).rows;
  assert.equal(rows.length,1);
  assert.deepEqual(rows[0].points,[[0,.15],[10.01,.15]]);
  const memory=adopt(d,['a']).sections[0].takeoff;
  assert.equal(memory.target,20.02);
  assert.equal(memory.items.length,2);
  assert.equal(memory.items[1].quantity,0);
  assert.equal(memory.count,1);
  const ambiguous=make(a,b,object('c',[[0,.6],[10,.6]]));
  assert.equal(takeoffInventory(ambiguous).rows.length,0);
});

test('Mantém condutos técnicos paralelos separados e usa a extensão horizontal, sem inferir declive',()=>{
  const d=make(object('a',[[0,0],[10,0]],'Rede','pipe',{properties:{declaredLengthMeters:40}}),
    object('b',[[0,.25],[10,.25]],'Rede','pipe'));
  const next=adopt(d,['a','b']);
  assert.equal(next.sections[0].target,40);
  assert.equal(next.sections[0].takeoff.count,2);
});

test('Descarta contornos abertos, degenerados e com autointerseção. Usa escala ao quadrado',()=>{
  const a=ring('a',0,0,10,3),bad={...ring('b',0,0,2,2),points:[[0,0],[3,4],[3,0],[0,1],[0,0]]};
  const rows=takeoffInventory(make(a,bad,ring('c',0,0,0,2),{...ring('d',0,0,2,2),points:a.points.slice(0,-1)})).rows;
  assert.equal(rows.length,1);
  assert.equal(rows[0].quantity,120);
  assert.equal(calculateTakeoff(rows,{thickness:'0,15'}).target,18);
  assert.throws(()=>calculateTakeoff(rows,{width:2}),/largura/);
});

test('Calcula somente conversões explicitadas, aceita vírgula decimal e valida os dados antes de atualizar',()=>{
  const d=make(line,second),rows=takeoffInventory(d).rows;
  assert.equal(calculateTakeoff(rows).target,14);
  const next=adopt(d,['a','b'],{width:'2,5',thickness:'0,20',factor:'1.05'});
  const s=next.sections[0];
  assert.equal(s.target,7.35);
  assert.equal(s.unit,'m³');
  assert.equal(s.needsQuantityReview,false);
  assert.equal(s.takeoff.layer,'TUBO');
  assert.equal(s.takeoff.items[0].objectId,'oid-a');
  assert.equal(takeoffChanged(s,rows),false);
  assert.equal(takeoffChanged({...s,target:50},rows),true);
  assert.equal(takeoffChanged(s,[]),true);
  assert.equal(d.sections[0].needsQuantityReview,true);
  assert.equal(d.entries.length,0);
  assert.throws(()=>adopt(d,['a'],{thickness:1}),/largura/);
  for(const factor of ['-1',0,'1,2,3',NaN,Infinity,'  ']) assert.throws(()=>adopt(d,['a'],{factor}));
  assert.throws(()=>adopt(make(object('pv',[[1,2]],'PV','structure')),['pv'],{factor:2}),/contagem/);
});

test('Usa proximidade apenas para conferir, sem recorte ou seleção automática',()=>{
  const d=make(line,object('pv',[[10,10]],'PV','structure'));
  const rows=takeoffInventory(d).rows;
  const near=byProximity(d,d.sections[0],rows,2);
  assert.equal(near.length,1);
  assert.equal(near[0].sharedWith,'Trecho 1');
  assert.equal(near[0].quantity,10);
  assert.equal(byProximity(d,d.sections[0],rows,null).length,2);
  assert.equal(byProximity(d,d.sections[0],rows,-5).length,0);
});

test('Impede troca de metas medidas, trechos inexistentes, objetos ausentes, mistura de camadas e confirmação implícita',()=>{
  const d=make(line,ring('r',0,0,4,4));
  assert.throws(()=>adopt(d,['a'],{reviewed:false}),/Confira/);
  assert.throws(()=>adopt(d,['a'],{sectionId:'x'}),/trecho/);
  assert.throws(()=>adopt(d,['x']),/desatualizada/);
  assert.throws(()=>adopt(d,['a','a']),/duplicada/);
  assert.throws(()=>adopt(d,['a','r']),/único/);
  assert.throws(()=>adopt({...d,schedule:[{sectionId:'s0',quantity:5,unit:'m²'}]},['a']),/planejados/);
  for(const state of ['approved','pending']){
    const measured={...d,entries:[{id:'e',state,quantity:.1,sectionId:'s0'}]};
    assert.throws(()=>adopt(measured,['a']),/execução/);
  }
});

test('Bloqueia cópias entre camadas, linhas parcialmente coincidentes e reuso em outros trechos',()=>{
  const d=make(line,object('b',[[3,4],[0,0]],'TUBO SECUNDÁRIO'),object('c',[[0,0],[1.5,2]],'REDE'));
  const next=adopt(d,['a']);
  const held=reservations(next,'s1',takeoffInventory(next).rows);
  assert.equal(held.get('b').id,'s0');
  for(const id of ['a','b','c']) assert.throws(()=>adopt(next,[id],{sectionId:'s1'}),/adotado|sobrepostas/);
  assert.equal(adopt(next,['a']).sections[0].target,10);
});

test('Áreas vizinhas podem compartilhar bordas. Áreas internas e sobrepostas não podem ser somadas',()=>{
  const d=make(ring('a',0,0,10,3),ring('b',10,0,4,3),ring('c',9,1,3,10),ring('d',2,1,2,1));
  const next=adopt(d,['a','b']);
  assert.equal(next.sections[0].target,168);
  assert.throws(()=>adopt(d,['a','c']),/sobrepostas/);
  assert.throws(()=>adopt(d,['a','d']),/aninhadas/);
  assert.throws(()=>adopt(next,['c'],{sectionId:'s1'}),/sobrepostas/);
});

test('Simulação fictícia isolada usa uma rede com quatro condutos e pista de largura constante',()=>{
  const d=exampleTakeoffProject();
  assert.equal(d.demo,true);
  const section=d.sections[0];
  const near=byProximity(d,section,takeoffInventory(d).rows,10);
  const pipes=near.filter(r=>r.item.source.sourceType==='pipe');
  assert.equal(pipes.length,4);
  const next=adopt(d,pipes.map(r=>r.id),{sectionId:section.id});
  assert.equal(next.sections[0].target,120);
  assert.equal(next.sections[0].unit,'m');
  assert.equal(next.sections[0].needsQuantityReview,false);
  assert.equal(d.sections[0].needsQuantityReview,true);
  assert.equal(near.find(r=>r.kind==='Contorno').quantity,840);
  assert.deepEqual(exampleTakeoffProject(),d);
});
