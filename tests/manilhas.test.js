import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyProject,validateData} from '../src/model.js';
import {drainRecords} from '../src/drainage.js';
import {manilhaRows,manilhaColumns,manilhaCells} from '../src/takeoffDrainage.js';
import {estimateManilha,recordManilha,manilhaTotals,manilhaSettings} from '../src/manilhas.js';
import {takeoffInventory,calculateTakeoff} from '../src/takeoff.js';
import {areaManilhas} from '../src/manilhaArea.js';
import {createWorkArea,addAreaService,areaRows} from '../src/workAreas.js';

const tube={kind:'TUBO',label:'CL.1',diameterMm:600,lengthMeters:10.2};
const project=(...items)=>({...emptyProject('Teste'),cadDetails:items,
 mapReference:{coordinateMode:'meters',scale:1,ratio:1,minX:0,minY:0,metersPerUnit:1}});
const edge=(id,y,d,layer='TUBO')=>({
 id,name:id,layer,points:[[0,y],[10,y]],semantic:'drenagem',drainage:d,
 source:{fileId:'drawing',objectId:id,revision:1,sourceType:'drawing',layer}
});
const pair=(id,y,d=tube)=>['a','b'].map((side,i)=>edge(id+side,y+i*.6,{...d,pairId:id}));
const records=data=>drainRecords(data.cadDetails.map(item=>({item})));

test('Padrão em simulação, vírgula decimal, substituições por DN e validação ao reabrir',()=>{
 const initial=estimateManilha(tube);
 assert.equal(initial.count,11);
 assert.equal(initial.usefulMeters,1);
 assert.equal(initial.simulated,true);
 const manilhas=manilhaSettings(' 1,20 ',{600:'1.5',800:'',1000:'2,000'});
 const saved=validateData(JSON.parse(JSON.stringify({...project(),manilhas})));
 assert.deepEqual(saved.manilhas,{usefulMeters:1.2,byDiameter:{600:1.5,1000:2}});
 assert.equal(estimateManilha(tube,saved.manilhas).count,7);
 assert.equal(estimateManilha({...tube,diameterMm:800},saved.manilhas).count,9);
 assert.equal(estimateManilha({...tube,diameterMm:null},saved.manilhas).simulated,false);
 for(const value of ['','0','-1','1.2,3','2e3','1,2001',Infinity,NaN]){
  assert.throws(()=>manilhaSettings(value),/comprimento/);
 }
 assert.throws(()=>manilhaSettings('1',{600:'-1'}),/DN 600/);
 assert.throws(()=>validateData({...project(),manilhas:{usefulMeters:0,byDiameter:{}}}),/manilhas/);
 assert.throws(()=>validateData({...project(),manilhas:{...manilhas,byDiameter:{DN:null}}}),/manilhas/);
});

test('Arredonda cada ligação antes de somar por DN, mesmo com códigos repetidos',()=>{
 const data=project(...pair('A',0),...pair('B',10),...pair('C',20,{...tube,diameterMm:800,lengthMeters:4.5}));
 const settings=manilhaSettings('1',{800:'1,5'});
 const rows=takeoffInventory(data).rows;
 assert.equal(rows.length,3);
 assert.equal(calculateTakeoff(rows).target,30);
 const lines=manilhaRows(rows,settings);
 const totals=manilhaTotals(lines.values());
 assert.equal(totals.count,25);
 assert.deepEqual(totals.groups.map(g=>[g.diameterMm,g.count]),[[600,22],[800,3]]);
 const mapLines=records(data).map(r=>recordManilha(r,{...data,manilhas:settings}));
 assert.deepEqual(manilhaTotals(mapLines),totals);
 assert.equal(estimateManilha({...tube,lengthMeters:2.1},manilhaSettings('0,3')).count,7);
 assert.equal(estimateManilha({...tube,lengthMeters:2.10001},manilhaSettings('0,3')).count,8);
 assert.equal(estimateManilha({...tube,lengthMeters:.01},settings).count,1);
 const cells=manilhaCells(lines.get('Ca'));
 assert.equal(cells.length,manilhaColumns.length);
 assert.deepEqual(cells.slice(0,4),['3','1,5','4,5','Projeto']);
 assert.match(cells[4],/por ligação/);
 assert.match(manilhaCells(estimateManilha(tube))[4],/Simulação/);
});

test('Usa a extensão em planta apenas para tubos identificados e sem extensão declarada',()=>{
 const d={...tube,lengthMeters:undefined};
 const data=project(...pair('A',0,d));
 data.mapReference.metersPerUnit=1.25;
 const row=takeoffInventory(data).rows[0];
 const line=manilhaRows([row]).get(row.id);
 assert.equal(line.count,13);
 assert.equal(line.basis,'Planta (XY)');
 assert.deepEqual(recordManilha(records(data)[0],data),line);
 assert.equal(recordManilha(records(data)[0],{}).count,undefined);
 assert.equal(recordManilha(records(data)[0],{...data,cadSources:[{fileId:'drawing',revision:2}]}),null);
 assert.equal(recordManilha(records(data)[0],{...data,files:[{id:'drawing',cadImport:{supersededBy:'new'}}]}),null);
 for(const n of [0,-1,NaN,Infinity]){
  assert.equal(estimateManilha({...d,lengthMeters:n},undefined,15).count,undefined);
 }
 for(const kind of ['CP','PV','RAMAL','GRELHA','BOLSAO']){
  assert.equal(estimateManilha({...tube,kind,typical:tube},undefined,10),null);
 }
 assert.equal(estimateManilha({...tube,duplicateOf:'X'}),null);
 assert.equal(manilhaRows(takeoffInventory(project(edge('raw',0,undefined))).rows).size,0);
});

test('Pares explícitos em linhas distintas não duplicam a quantidade no CSV ou entre serviços',()=>{
 const items=pair('D',0);
 for(const item of items)item.source.layer=item.layer='REDE';
 const rows=takeoffInventory(project(...items)).rows;
 assert.equal(rows.length,2);
 const lines=[...manilhaRows(rows).values()];
 assert.equal(manilhaTotals(lines).count,11);
 assert.deepEqual(lines.map(x=>manilhaCells(x)[0]),['11','']);
 const other={...rows[1],id:'other',fileId:'other'};
 assert.equal(manilhaTotals(manilhaRows([...rows,other]).values()).count,22);
});

test('Divergência de anotações não vira uma estimativa XY e dados complementares são aproveitados',()=>{
 const data=project(...pair('M',0));
 const estimate=()=>[...manilhaRows(takeoffInventory(data).rows).values()][0];
 delete data.cadDetails[0].drainage.lengthMeters;
 assert.equal(estimate().count,11);
 assert.equal(recordManilha(records(data)[0],data).count,11);
 data.cadDetails[0].drainage.lengthMeters=9;
 assert.match(estimate().warning,/bordas/);
 assert.equal(recordManilha(records(data)[0],data).count,undefined);
 assert.equal(manilhaTotals([estimate()]).pending,1);
 assert.equal(manilhaCells(estimate())[0],'');
});

test('Tubos circulares pluviais importados priorizam a extensão declarada. Outros materiais e seções ficam de fora',()=>{
 const row=edge('P',0,undefined,'REDE');
 row.source.sourceType='pipe';
 row.properties={shape:'CircPipe',networkType:'storm',diameterMeters:.6,declaredLengthMeters:12.5};
 const from=(extra={},props={})=>manilhaRows(takeoffInventory(project({...row,...extra,properties:{...row.properties,...props}})).rows);
 assert.equal(from().get('P').count,13);
 assert.equal(from().get('P').diameterMm,600);
 assert.equal(from({semantic:'agua'}).size,0);
 assert.equal(from({},{networkType:'sanitary'}).size,0);
 assert.equal(from({},{shape:'RectPipe'}).size,0);
 for(const material of ['PVC','PEAD','Aço','Armco','Tunnel Liner','HDPE']){
  assert.equal(from({},{material}).size,0);
  assert.equal(estimateManilha({...tube,label:'Tubulação '+material}),null);
 }
});

test('Contorno salvo e dois serviços com os mesmos tubos contam uma única vez, sem alterar a meta',()=>{
 const data=project(...pair('A',0),...pair('B',10));
 let next=createWorkArea(data,{name:'Trecho T',discipline:'Drenagem',service:'Escavação',withService:true},
   {ids:['Aa','Ba'],reviewed:true,width:'2',thickness:'2'});
 next=addAreaService(next,next.workAreas[0].id,{discipline:'Drenagem',service:'Assentamento',confirmed:true,useBase:true});
 const area=areaRows(next)[0];
 assert.equal(area.selection.items.length,4);
 assert.equal(area.selection.count,2);
 assert.equal(manilhaTotals(areaManilhas(next,area)).count,22);
 const updated=validateData({...next,manilhas:manilhaSettings('1,5')});
 assert.equal(manilhaTotals(areaManilhas(updated,area)).count,14);
 assert.deepEqual(updated.sections.map(s=>[s.target,s.unit]),[[80,'m³'],[20,'m']]);
 assert.deepEqual(areaManilhas({...next,cadSources:[{fileId:'drawing',supersededBy:'new'}]},area),[]);
 assert.deepEqual(areaManilhas(next,{services:[{target:999,unit:'m',discipline:'Drenagem'}]}),[]);
});

test('Vision reutiliza a ligação do mapa, sua revisão e o comprimento útil por DN',async()=>{
 const {visionLayers}=await import('../src/visionLayers.js');
 const {pipeGuideId}=await import('../src/drainage.js');
 const data={...project(...pair('AB',0)),manilhas:manilhaSettings('1',{600:'1,5'})};
 const [record]=records(data);
 const guide=visionLayers(data,'guide');
 assert.equal(guide.length,1);
 assert.equal(guide[0].id,pipeGuideId(record));
 assert.equal(guide[0].points.length,2);
 assert.equal(guide[0].quantities.count,7);
 assert.equal(guide[0].quantities.simulated,false);
 const restored={...data,cadSources:[{fileId:'drawing',revision:2}]};
 assert.equal(visionLayers(restored,'guide').length,0);
 data.cadDetails.pop();
 assert.ok(visionLayers(data,'guide').every(g=>!g.pipe));
});
