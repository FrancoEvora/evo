import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {setAreaDates} from '../src/areaPlan.js';
import {areaRows} from '../src/workAreas.js';
import {scheduleCSV,weeklySchedule} from '../src/schedule.js';
import {
  areaCalendarCSV,areaQuantity,pendingDates,scheduleCatalog,scheduleFocus,scheduleLabel,scheduleView
} from '../src/scheduleAreas.js';

const day = '2026-12-16';
function project(){
  const workAreas = ['Trecho A','Trecho B','Trecho C'].map((name,i)=>({
    id:'t'+i,name,number:i+1,street:'Rua Norte',
    selection:{base:14.12345,baseUnit:'m²',unit:'m²',target:14.123,layer:'POLIGONO-RUAS',count:1,
      items:[{id:'f'+i,geometry:'p'}]}
  }));
  const sections = ['Pintura','Regularização','Compactação'].map((service,i)=>{
    const area=workAreas[i===2?1:0];
    return {id:'s'+i,name:area.name,areaId:area.id,street:area.street,service,discipline:'Pavimentação',
      responsible:'Equipe '+i,points:[],target:30,unit:'m³'};
  });
  const schedule = sections.map((s,i)=>({id:'p'+i,sectionId:s.id,responsible:s.responsible,
    start:'2026-12-14',end:'2026-12-15',unit:s.unit,quantity:20}));
  sections.push({origin:'automatic',id:'inactive',name:'EIXO',needsQuantityReview:true,target:1,unit:'un',points:[]});
  return {...emptyProject('Obra'),workAreas,sections,schedule,areaOrder:['t2','t0','t1'],
    areaPlan:{t2:{date:day}},entries:[{id:'e0',date:'2026-12-15',sectionId:'s0',state:'approved',quantity:20}]};
}

test('o cronograma preserva a ordem e a quantidade de origem de todos os trechos, mesmo sem serviços',()=>{
  const data=project();
  const catalog=scheduleCatalog(areaRows(data));
  assert.deepEqual(catalog.areas.map(a=>a.code),['T03','T01','T02']);
  assert.equal(catalog.services.length,3);
  assert.equal(catalog.byService.has('inactive'),false);
  assert.deepEqual(areaQuantity(catalog.areas[0]),{value:14.123,unit:'m²'});
  assert.match(areaCalendarCSV(catalog.areas).split('\r\n')[1],/^"1";"T03";"Trecho C";"14,123";"m²";"POLIGONO-RUAS";"2026-12-16"$/);
  const week=weeklySchedule(data,day);
  const empty=scheduleView(week,catalog,'t2','','Todos',day);
  assert.equal(empty.area.date,day);
  assert.equal(empty.services.length,0);
  assert.equal(empty.rows.length,0);
  assert.equal(empty.summary.ppc,null);
  assert.equal(data.schedule.length,3);
});

test('foco em trecho ou serviço apenas seleciona a área, só um compromisso real abre detalhes',()=>{
  const data=project();
  const catalog=scheduleCatalog(areaRows(data));
  assert.deepEqual(scheduleFocus(catalog,'t2',data.schedule),{areaId:'t2'});
  assert.equal(scheduleFocus(catalog,'s0',data.schedule).areaId,'t0');
  assert.equal(scheduleFocus(catalog,'s0',data.schedule).commitment,undefined);
  assert.equal(scheduleFocus(catalog,'p0',data.schedule).commitment.id,'p0');
  assert.equal(scheduleFocus(catalog,'inactive',data.schedule),null);
});

test('filtros de trecho, responsável e situação se aplicam ao PPC e ao CSV com o código do projeto',()=>{
  const data=project();
  const catalog=scheduleCatalog(areaRows(data)),week=weeklySchedule(data,day);
  const view=(area='',owner='',filter='Todos')=>scheduleView(week,catalog,area,owner,filter,day);
  assert.equal(view().summary.ppc,33);
  assert.equal(view('t0').summary.ppc,50);
  assert.equal(view('t0','Equipe 0').summary.ppc,100);
  assert.equal(view('t0','Equipe 1').summary.ppc,0);
  assert.deepEqual(view('t0').owners,['Equipe 0','Equipe 1']);
  const {rows}=view('t0','','Em atraso');
  assert.deepEqual(rows.map(r=>r.id),['p1']);
  assert.equal(scheduleLabel(catalog,rows[0].section),'T01 · Trecho A · Pavimentação · Regularização');
  const csv=scheduleCSV(rows,catalog.byService);
  assert.equal(csv.split('\r\n').length,2);
  assert.match(csv,/"T01";"Trecho A";"Rua Norte";"Pavimentação";"Regularização"/);
  assert.doesNotMatch(csv,/T02|T03|Pintura|EIXO/);
});

test('datas em edição são vinculadas pelo ID e não sobrescrevem alterações externas',()=>{
  const data=project();
  const drafts=new Map([['t2',{before:day,date:''}],['t0',{before:'',date:day}]]);
  const catalog=()=>scheduleCatalog(areaRows(data));
  data.areaOrder=['t1','t2','t0'];
  assert.deepEqual(pendingDates(catalog(),drafts).map(c=>[c.area.id,c.date]),[['t2',''],['t0',day]]);
  const saved=setAreaDates(data,pendingDates(catalog(),drafts));
  assert.deepEqual(saved.areaPlan,{t0:{date:day}});
  assert.deepEqual(saved.areaOrder,data.areaOrder);
  assert.deepEqual(saved.schedule,data.schedule);
  assert.deepEqual(saved.sections,data.sections);
  data.areaPlan.t2.date='2026-12-17';
  assert.throws(()=>pendingDates(catalog(),drafts),/cronograma mudou/);
});
