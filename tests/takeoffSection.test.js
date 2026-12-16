import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,addEntry,sectionMetrics,validateData} from '../src/model.js';
import {takeoffChanged,takeoffInventory,adoptTakeoff} from '../src/takeoff.js';
import {createTakeoffSection} from '../src/takeoffSection.js';

const shape=(id,x,w)=>({
  id,name:'Via '+id,layer:'POLIGONO-RUAS',closed:true,semantic:'pavimentacao',
  source:{name:'base.dwg',fileId:'base',objectId:'CAD-'+id,revision:2,sha256:'abc',sourceType:'drawing'},
  points:[[x,0],[x+w,0],[x+w,3],[x,3],[x,0]]
});
const project=()=>({
  ...emptyProject('Projeto ilustrativo'),
  cadDetails:[shape('a',0,4),shape('b',10,2)],
  mapReference:{coordinateMode:'meters',scale:.5,ratio:1,minX:0,minY:0,metersPerUnit:2}
});
const draft={name:'  Sub-base    norte ',discipline:'Pavimentação',street:' Via 1  '};
const selection={ids:['a','b'],reviewed:true};

test('Quantitativos cria o primeiro trecho com a área marcada em uma só revisão',()=>{
  const initial=project(),before=structuredClone(initial);
  const saved=createTakeoffSection(initial,draft,{...selection,target:10000,unit:'m'});
  assert.deepEqual(initial,before);
  const reopened=validateData(JSON.parse(JSON.stringify(saved)));
  const [s]=reopened.sections;
  assert.equal(reopened.sections.length,1);
  assert.equal(s.name,'Sub-base norte');
  assert.equal(s.street,'Via 1');
  assert.equal(s.discipline,draft.discipline);
  assert.equal(s.origin,'takeoff');
  assert.deepEqual(s.points,[]);
  assert.equal(s.target,72);
  assert.equal(s.unit,'m²');
  assert.equal(s.needsQuantityReview,false);
  assert.equal(s.takeoff.revision,2);
  assert.deepEqual(s.takeoff.items.map(i=>i.objectId),['CAD-a','CAD-b']);
  assert.equal(takeoffChanged(s,takeoffInventory(reopened).rows),false);
  const reported=addEntry(reopened,{sectionId:s.id,quantity:18,note:'Executado',date:'2026-01-01'});
  assert.equal(sectionMetrics(reported,s).pending,18);
  assert.throws(()=>adoptTakeoff(reported,{sectionId:s.id,...selection}),/protegida/);
});

test('Aplica espessura e fator quando informados e conserva a meta de outros trechos',()=>{
  let d=project();
  const first=createTakeoffSection(d,{...draft,street:''},{ids:['a'],reviewed:true,thickness:'0,25',factor:'1,2'});
  assert.equal(first.sections[0].target,14.4);
  assert.equal(first.sections[0].unit,'m³');
  assert.equal(first.sections[0].street,'A definir');
  const next=createTakeoffSection(first,{...draft,name:'Sul'},{ids:['b'],reviewed:true,sectionId:first.sections[0].id});
  assert.deepEqual(next.sections[0],first.sections[0]);
  assert.notEqual(next.sections[1].id,first.sections[0].id);
  assert.equal(next.sections[1].target,24);
  assert.throws(()=>createTakeoffSection(first,draft,selection),/já adotado/);
});

test('Recusa dados incompletos, sobreposição e seleção sem conferência sem deixar trecho vazio',()=>{
  const d=project();
  for(const invalid of [{name:' '},{name:'x'.repeat(201)},{discipline:''},{discipline:'inválida'},{street:'x'.repeat(201)}])
    assert.throws(()=>createTakeoffSection(d,{...draft,...invalid},selection));
  for(const invalid of [{reviewed:false},{ids:[]},{ids:['a','a']},{ids:['ausente']},{thickness:'-1'}])
    assert.throws(()=>createTakeoffSection(d,draft,{...selection,...invalid}));
  d.cadDetails.push(shape('c',1,1));
  assert.throws(()=>createTakeoffSection(d,draft,{ids:['a','c'],reviewed:true}),/sobrepostas/);
  assert.equal(d.sections.length,0);
});
