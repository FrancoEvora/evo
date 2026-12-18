import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,validateData} from '../src/model.js';
import {areaDrawings,areaOrigin,scopeSchedule,serviceOrigin,fromDrawing} from '../src/areaDrawings.js';
import {areaRows} from '../src/areaSchema.js';
import {scheduleCatalog,scheduleView,pendingDates,areaCalendarCSV} from '../src/scheduleAreas.js';
import {setAreaDates} from '../src/areaPlan.js';
import {weeklySchedule} from '../src/schedule.js';
import {setAreaEstimate,estimateAreas} from '../src/areaBudget.js';

function fixture(){
  const cadSources=[{fileId:'urb',name:'Base.dwg',discipline:'urbanismo',revision:1},
    {fileId:'dren',name:'Pluvial.dwg',discipline:'drenagem',revision:3}];
  const pick=(source,id)=>({fileId:source.fileId,file:source.name,revision:source.revision,
    layer:'Trechos',count:1,items:[{id,geometry:id}],base:20,baseUnit:'m',unit:'m',target:20});
  const workAreas=['Norte','Sul','Leste'].map((name,i)=>({
    id:'area'+i,name,street:'',number:i+1,selection:pick(cadSources[i===2?1:0],'obj'+i)
  }));
  const sections=['Drenagem','Pavimentação','Água'].map((discipline,i)=>{
    const a=workAreas[1];
    return {name:a.name,street:a.street,areaId:a.id,id:'s'+i,service:discipline,discipline,unit:'m',target:20,points:[],
      takeoff:i===0?pick(cadSources[1],'tubo'):i===1?a.selection:undefined};
  });
  const schedule=sections.map((s,i)=>({id:'p'+i,sectionId:s.id,responsible:'Equipe',quantity:20,
    unit:s.unit,start:'2026-12-15',end:'2026-12-15'}));
  return validateData({...emptyProject('QA'),cadSources,workAreas,sections,schedule,areaOrder:['area0','area2','area1']});
}

test('Projeto de origem separa o desenho do trecho da meta e preserva ordem, inclusive sem serviços',()=>{
  const data=fixture();
  const areas=areaRows(data);
  const drawing=areaDrawings(data,areas);
  assert.deepEqual(drawing.options.map(o=>o.label),['Drenagem · Pluvial.dwg · R3','Urbanístico · Base.dwg · R1']);
  const a=areas[2];
  assert.equal(areaOrigin(a).fileId,'urb');
  assert.equal(serviceOrigin(a,a.services[0]).fileId,'dren');
  assert.equal(serviceOrigin(a,a.services[2]).fileId,'urb');
  assert.ok(fromDrawing(a,'dren')&&fromDrawing(a,'urb'));
  const filtered=scopeSchedule(areas,'dren');
  assert.deepEqual(filtered.map(row=>[row.position,row.services.map(s=>s.id)]),[[2,[]],[3,['s0']]]);
  assert.equal(areas[2].services.length,3);
  assert.equal(scopeSchedule(areas,''),areas);
  const lines=areaCalendarCSV(filtered).split('\r\n');
  assert.match(lines[1],/^"2";"T03".*"Pluvial.dwg";"3"/);
  assert.match(lines[2],/^"3";"T02".*"Base.dwg";"1";"Pluvial.dwg R3"/);
});

test('Filtro semanal inclui apenas metas do desenho selecionado, preservando os dados de cálculo da obra',()=>{
  const data=fixture(),day='2026-12-16';
  const week=weeklySchedule(data,day);
  const view=id=>scheduleView(week,scheduleCatalog(scopeSchedule(areaRows(data),id)),'','','Todos',day);
  assert.deepEqual(view('dren').rows.map(r=>r.sectionId),['s0']);
  assert.deepEqual(view('urb').rows.map(r=>r.sectionId).sort(),['s1','s2']);
  assert.equal(view('').total,3);
  assert.equal(data.schedule.length,3);
});

test('Alterar data em filtro preserva ordem, orçamento, metas e agenda dos demais trechos',()=>{
  const data=setAreaEstimate(fixture(),'area0',{mode:'area',rate:12});
  const catalog=scheduleCatalog(scopeSchedule(areaRows(data),'dren'));
  const saved=setAreaDates(data,pendingDates(catalog,new Map([['area2',{date:'2026-12-18',before:''}]])));
  assert.equal(saved.areaPlan.area2.date,'2026-12-18');
  assert.equal(estimateAreas(saved).total,240);
  assert.deepEqual(saved.areaOrder,data.areaOrder);
  assert.deepEqual(saved.schedule,data.schedule);
  assert.deepEqual(saved.sections,data.sections);
});
