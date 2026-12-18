import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,validateData} from '../src/model.js';
import {takeoffInventory,takeoffGroups,reviewSelection,reservations,takeoffChanged} from '../src/takeoff.js';
import {createWorkArea} from '../src/workAreas.js';
import {serviceDiscipline} from '../src/drawingSources.js';

function drawing(...rows){
  const data=emptyProject('Obra de teste');
  data.mapReference={coordinateMode:'meters',scale:1,ratio:1,minX:0,minY:0,metersPerUnit:1};
  data.cadSources=[];
  data.cadDetails=rows.map(([id,discipline,points=[[0,0],[20,0]],layer='REDE',closed=false])=>{
    const source={fileId:id,name:'Projeto.dwg',revision:1,sha256:id,discipline};
    data.cadSources.push(source);
    return {id,name:id,layer,points,closed,semantic:closed?'pavimentacao':'rede',
      source:{...source,layer,sourceType:'drawing',objectId:'E101',classification:{role:'reference'}}};
  });
  return data;
}
const selection=(...ids)=>({ids,reviewed:true});
const makeArea=(d,id,withService=true)=>createWorkArea(d,{
  name:'Trecho '+id,discipline:serviceDiscipline(d.cadSources.find(s=>s.fileId===id).discipline),withService
},selection(id));

test('Desenhos homônimos de drenagem e água mantêm objetos e metas independentes na mesma posição',()=>{
  const d=drawing(['D','drenagem'],['A','agua'],['E','esgoto',[[10,0],[25,0]]]);
  const rows=takeoffInventory(d).rows;
  assert.deepEqual(takeoffGroups(rows).map(g=>[g.fileId,g.cadDiscipline]),[['D','drenagem'],['A','agua'],['E','esgoto']]);
  assert.equal(d.sections.length,0);
  assert.throws(()=>reviewSelection(d,selection('D','A')),/único arquivo/);
  const first=makeArea(d,'D');
  assert.deepEqual([...reservations(first,null,rows).keys()],['D']);
  const saved=validateData(JSON.parse(JSON.stringify(makeArea(makeArea(first,'A'),'E'))));
  assert.deepEqual(saved.sections.map(s=>[s.discipline,s.target,s.takeoff.fileId]),[
    ['Drenagem',20,'D'],['Água',20,'A'],['Esgoto',15,'E']
  ]);
  assert.deepEqual(saved.workAreas.map(a=>a.selection.cadDiscipline),['drenagem','agua','esgoto']);
  const held=reservations(saved,null,rows);
  for(const s of saved.sections){
    assert.equal(held.get(s.takeoff.fileId).id,s.areaId);
    assert.equal(takeoffChanged(s,rows),false);
    assert.throws(()=>makeArea(saved,s.takeoff.fileId),/já adotado/);
  }
});

test('Uma cópia sem disciplina não transmite o bloqueio de uma rede para outra',()=>{
  const d=drawing(['D','drenagem'],['O','outros'],['A','agua',[[4,0],[9,0]]]);
  const first=makeArea(d,'D');
  assert.throws(()=>makeArea(first,'O',false),/adotado/);
  assert.equal(makeArea(first,'A').sections.at(-1).target,5);
});

test('Mesma disciplina ou disciplina incerta mantém bloqueio geométrico entre projetos',()=>{
  const d=drawing(['D','drenagem'],['D2','drenagem'],['D3','drenagem',[[2,0],[8,0]]],['O','outros'],['X','']);
  const next=makeArea(d,'D',false);
  assert.equal(next.sections.length,0);
  for(const id of ['D2','D3','O','X'])assert.throws(()=>makeArea(next,id,false),/adotado|sobrepostas/);
});

test('Contornos sobrepostos em disciplinas distintas podem definir áreas sem misturar serviços',()=>{
  const polygon=n=>[[0,0],[n,0],[n,n],[0,n],[0,0]];
  const d=drawing(['U','urbanismo',polygon(12),'RUAS',true],['P','pavimentacao',polygon(8),'PAV',true],
    ['P2','pavimentacao',polygon(5),'ACESSO',true]);
  const saved=makeArea(makeArea(d,'U',false),'P');
  assert.deepEqual(saved.workAreas.map(a=>a.selection.base),[144,64]);
  assert.equal(saved.sections[0].target,64);
  assert.throws(()=>makeArea(saved,'P2'),/sobrepostas/);
});

test('Uma camada específica da obra pode ser medida após ser importada como referência válida',()=>{
  const d=drawing(['D','drenagem',undefined,'SDU-X-02'],['Z','drenagem',undefined,'COTAS'],
    ['F','drenagem',undefined,'REDE'],['G','agua'],['H','energia']);
  d.cadDetails[2].source.classification.role='ignore';
  d.cadSources[3].revision=2;
  d.files.push({id:'H',cadImport:{supersededBy:'new'}});
  const inventory=takeoffInventory(d);
  assert.deepEqual(inventory.rows.map(r=>[r.id,r.kind]),[['D','Linha a conferir']]);
  assert.equal(inventory.skipped,4);
  const next=makeArea(d,'D');
  assert.equal(next.sections[0].target,20);
  const swapped=structuredClone(inventory.rows);
  swapped[0].fileId='Y';
  assert.equal(takeoffChanged(next.sections[0],swapped),true);
});
