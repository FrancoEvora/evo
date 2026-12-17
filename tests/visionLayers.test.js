import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject} from '../src/model.js';
import {addAreaService,createWorkArea,renameWorkArea} from '../src/workAreas.js';
import {visionLayers,visionStatusColors} from '../src/visionLayers.js';

const mapReference={coordinateMode:'meters',minX:230000,minY:7920000,scale:2,metersPerUnit:.5,ratio:1,crs:'SA-SIR-23S'};
const project=(...cadDetails)=>({...emptyProject('Teste'),mapReference,cadDetails});
const path=(id,semantic,sourceType='drawing',layer=id)=>({
  id,name:id,semantic,layer,points:[[60,740],[80,700]],
  source:{fileId:'drawing',objectId:id,revision:1,sha256:'abc',name:'Projeto.dwg',sourceType}
});
const square=(id,x)=>({...path(id,'pavimentacao','drawing','POLIGONO-RUAS'),
  points:[[x,740],[x+20,740],[x+20,720],[x,720],[x,740]],closed:true});
const asOf='2026-12-17';
function area(){
  const data=project(square('A',60),square('B',130));
  return createWorkArea(data,{name:'Rua de acesso'},{ids:['A','B'],reviewed:true});
}

test('projeto respeita a inversão de Y, nomes, tipos e geometrias originais sem gerar larguras',()=>{
  const data={...project(square('A',60)),roads:[path('eixo','viario')],lots:[{...square('C',140),label:'Lote 7'}],
    cadAliases:{eixo:{name:'Via principal'}}};
  const original=JSON.stringify(data);
  const result=visionLayers(data);
  const road=result.find(item=>item.kind==='roads');
  assert.equal(road.label,'Via principal');
  assert.deepEqual(road.points,[[230000,7920000],[230010,7920020]]);
  assert.equal(road.closed,false);
  assert.equal(result.find(item=>item.kind==='lots').label,'Lote 7');
  const paved=result.find(item=>item.kind==='pavimentacao');
  assert.equal(paved.closed,true);
  assert.equal(paved.layer,'POLIGONO-RUAS');
  assert.equal(JSON.stringify(data),original);
  assert.equal(result.length,3);
  assert.deepEqual(visionLayers(data,'planning'),[]);
});

test('redes exigem classificação do objeto e não confundem contorno de apoio, rede aérea ou poste',()=>{
  const data=project({...path('apoio'),source:{discipline:'drenagem',layer:'DIVISA'}},
    {...path('PV','drenagem','structure'),points:[[65,735]]},path('Ramal','esgoto'),
    {...path('adutora',null,'pipe'),properties:{networkType:'water'}},path('Cabo','energia'),
    path('Luz','energia','drawing','POSTES'),path('Linha','energia','drawing','Rede aérea'),
    path('Genérica','rede'),square('Rua',60));
  const result=visionLayers(data,'underground');
  assert.deepEqual(result.map(item=>item.kind).sort(),['agua','drenagem','energia','esgoto','rede']);
  const pv=result.find(item=>item.label==='PV');
  assert.deepEqual(pv.points,[[230002.5,7920002.5]]);
  assert.equal(pv.closed,false);
  assert.ok(result.every(item=>item.points.every(p=>p.length===2)));
});

test('não repete objeto, revisão substituída, arquivo inativo ou objeto ignorado',()=>{
  const current=path('Vigente','drenagem');
  const withSource=(id,change)=>({...current,id,source:{...current.source,objectId:id,...change}});
  const data={...project(current,{...current,id:'repetida'},withSource('velha',{fileId:'legacy'}),
    withSource('antiga',{revision:0}),withSource('trocada',{supersededBy:'new'}),
    withSource('fora',{classification:{role:'ignore'}}),withSource('arquivo',{fileId:'archive'})),
    cadSources:[{fileId:'legacy',supersededBy:'drawing'},{fileId:'drawing',revision:1}],
    files:[{id:'archive',cadImport:{supersededBy:'drawing'}}]};
  for(const mode of ['project','inspection','underground'])
    assert.deepEqual(visionLayers(data,mode).map(row=>row.id),['cad:Vigente']);
});

test('trecho sem serviço preserva nome, origem e polígonos distintos em inspeção e planejamento',()=>{
  const data=area();
  const renamed=renameWorkArea(data,data.workAreas[0].id,{name:'Avenida A'});
  for(const mode of ['planning','inspection']){
    const result=visionLayers(renamed,mode);
    assert.equal(result.length,2);
    assert.notEqual(result[0].id,result[1].id);
    assert.ok(result.every(row=>row.areaId===data.workAreas[0].id&&row.closed&&row.status==='Sem serviço'));
    assert.ok(result.every(row=>row.label==='T01 · Avenida A'&&row.kind==='trecho'));
    assert.equal(result[0].points.at(-1)[0],230000);
    assert.equal(result[1].points[0][0],230035);
  }
  assert.equal(visionLayers(renamed,'project').length,2);
  renamed.cadDetails[0].source.revision++;
  assert.deepEqual(visionLayers(renamed,'planning'),[]);
  assert.ok(visionLayers(renamed,'inspection').every(item=>!item.areaId));
});

test('planejamento seleciona serviços pela disciplina e só conclui com todas as metas aprovadas',()=>{
  let data=area();
  for(const discipline of ['Pavimentação','Drenagem']){
    data=addAreaService(data,data.workAreas[0].id,{service:'Serviço',discipline,useBase:true,confirmed:true});
  }
  const [first,last]=data.sections;
  const entry=(s,state)=>({sectionId:s.id,state,date:asOf,quantity:s.target});
  data.entries=[entry(first,'approved'),entry(last,'pending'),entry(last,'rejected')];
  const read=(discipline='Todas')=>visionLayers(data,'planning',{asOf,discipline});
  const pending=read();
  assert.equal(pending.length,2);
  assert.ok(pending.every(row=>row.status==='Pendente'&&row.color===visionStatusColors.Pendente&&!row.serviceId));
  const complete=read(first.discipline);
  assert.ok(complete.every(row=>row.status==='Concluído'&&row.color===visionStatusColors['Concluído']&&row.serviceId===first.id));
  assert.deepEqual(read('Energia'),[]);
  data.entries=[entry(first,'approved'),entry(last,'approved')];
  assert.equal(read()[0].status,'Concluído');
  last.blocked=true;
  assert.equal(read()[0].status,'Bloqueado');
  assert.equal(read()[0].color,visionStatusColors.Bloqueado);
});

test('vencimento de serviço, data do trecho e reprogramação de quantidade seguem o corte da obra',()=>{
  const data=area(),id=data.workAreas[0].id;
  const next=addAreaService(data,id,{service:'Base',discipline:'Pavimentação',useBase:true,confirmed:true});
  const s=next.sections[0];
  const read=()=>visionLayers(next,'planning',{asOf})[0].status;
  next.areaPlan={[id]:{date:'2026-12-16'}};
  assert.equal(read(),'Em atraso');
  s.deadline='2026-12-22';
  assert.equal(read(),'Pendente');
  const row={id:'janela',start:'2026-12-14',end:'2026-12-16',quantity:10,sectionId:s.id};
  next.schedule=[row];
  assert.equal(read(),'Em atraso');
  next.schedule.push({...row,id:'futura',start:'2026-12-18',end:'2026-12-19',originId:row.id});
  assert.equal(read(),'Pendente');
  next.schedule[1].blocked=true;
  assert.equal(read(),'Bloqueado');
  next.schedule=[];
  s.deadline='2026-12-16';
  assert.equal(read(),'Em atraso');
  next.entries=[{sectionId:s.id,quantity:s.target,state:'approved',date:'2026-12-18'}];
  assert.equal(read(),'Em atraso');
});

test('somente trechos reais do legado e referências métricas válidas são exibidos',()=>{
  const base={name:'Linha',target:1,unit:'un',origin:'automatic',needsQuantityReview:true,points:[[60,740],[72,736]]};
  const data={...project(),sections:[{...base,id:'sugestao'},{...base,id:'editado',customName:true}]};
  assert.deepEqual(visionLayers(data,'planning').map(r=>r.areaId),['editado']);
  for(const reference of [null,{...mapReference,coordinateMode:'geographic'},{...mapReference,scale:0},{...mapReference,ratio:2}])
    assert.deepEqual(visionLayers({...data,mapReference:reference},'planning'),[]);
  const local={...data,mapReference:{...mapReference,crs:null}};
  assert.equal(visionLayers(local,'planning').length,1);
  assert.deepEqual(visionLayers(data,'???'),[]);
});

test('bordas de tubo adotadas preservam o traçado estimado único e os originais da rede',()=>{
  const a={...path('a','drenagem','drawing','TUBO'),points:[[60,740],[100,740]]};
  const b={...path('b','drenagem','drawing','TUBO'),points:[[60,738],[100,738]]};
  const data=createWorkArea(project(a,b),{name:'Avenida Sul'},{ids:['a'],reviewed:true});
  const paths=visionLayers(data,'planning');
  assert.equal(paths.length,1);
  assert.equal(paths[0].dash,true);
  assert.match(paths[0].label,/Eixo estimado/);
  assert.deepEqual(paths[0].points,[[230000,7920000.5],[230020,7920000.5]]);
  assert.equal(visionLayers(data,'underground').length,2);
  data.cadSources=[{fileId:'drawing',revision:2}];
  assert.equal(visionLayers(data,'inspection').length,0);
});
