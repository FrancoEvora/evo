import test from 'node:test';
import assert from 'node:assert/strict';
import {takeoffInventory,calculateTakeoff} from '../src/takeoff.js';
import {
  drainage,drainageCells,drainageColumns,drainageDetail,drainageGroup,
  drainageName,diameters,diameterKey,selectInView
} from '../src/takeoffDrainage.js';

const annotation={kind:'TUBO',label:'C1.1',diameterMm:600,lengthMeters:20.32,slope:.0072,
  from:'PV1',to:'CP1',source:'DWG da rede'};
const pair=()=>takeoffInventory({
  mapReference:{coordinateMode:'meters',metersPerUnit:1},
  cadDetails:['a','b'].map((id,i)=>({
    id,name:'C1.1 · Ø 600 mm',points:[[0,i*.6],[20,i*.6]],semantic:'drenagem',
    source:{name:'rede.dwg',fileId:'D',objectId:id,layer:'TUBO',sourceType:'drawing'},
    drainage:{...annotation}
  }))
}).rows;

test('Um par de bordas é uma só manilha no levantamento, sem somar a extensão indicada no projeto',()=>{
  const rows=pair(),row=rows[0];
  assert.equal(rows.length,1);
  assert.equal(row.pair.id,'b');
  assert.equal(drainageName(row),'C1.1 · Ø 600 mm');
  assert.equal(drainageGroup(rows),'Manilhas');
  assert.equal(drainageDetail(row,drainageName(row)),'PV1 → CP1 · Projeto 20,32 m · i = 0,0072 m/m');
  assert.equal(calculateTakeoff(rows).target,20);
  assert.deepEqual(drainageCells(row),['TUBO','C1.1','','600','PV1','CP1','20,32','0,0072','','','','DWG da rede','']);
  assert.equal(drainageCells(row).length,drainageColumns.length);
  assert.match(drainageDetail(row,'Rua renomeada'),/C1.1 · Ø 600 mm/);
});

test('Anotação apenas na segunda borda e conflito entre diâmetros',()=>{
  const [row]=pair();
  delete row.item.drainage;
  assert.equal(drainageName(row),'C1.1 · Ø 600 mm');
  assert.equal(diameterKey(row),'600');
  row.item.drainage={...annotation,diameterMm:800};
  assert.equal(diameterKey(row),'sem');
  assert.match(drainage(row).review,/bordas/);
  assert.equal(drainageCells(row)[3],'');
  assert.equal(drainageName(row),'Manilha a conferir');
});

test('Caixas mantêm as cotas múltiplas e valores zero. Não inventa diâmetro para dispositivos',()=>{
  const box={item:{name:'Caixa de passagem CP1',drainage:{
    kind:'CP',label:'CP1',depths:[2,2.3],ct:2,gis:[0,-.3],size:[2.2,2.2]
  }}};
  assert.equal(drainageGroup([box]),'Caixas de passagem (CP)');
  assert.deepEqual(diameters([box]),[]);
  assert.equal(drainageDetail(box,drainageName(box),true),'Prof. 2 / 2,3 m · CT 2 m · GI 0 / -0,3 m · Em planta 2,2 × 2,2 m');
  assert.deepEqual(drainageCells(box).slice(8,11),['2 / 2,3','2','0 / -0,3']);
  assert.deepEqual(drainageCells({item:{}}),drainageColumns.map(()=>''));
});

test('Identifica bocas de lobo pelo código local, em coluna distinta do código de projeto',()=>{
  const bl={item:{name:'Boca de lobo BL-001',drainage:{kind:'GRELHA',label:'BL-001',
    localLabel:true,review:'Identificação local do Manny. A prancha indica GRELHA-D, sem código individual.'}}};
  const cells=drainageCells(bl);
  assert.match(drainageGroup([bl]),/Bocas de lobo \(BL\)/);
  assert.equal(drainageName(bl),'Boca de lobo BL-001');
  assert.match(drainageDetail(bl,drainageName(bl)),/Código local/);
  assert.equal(cells[drainageColumns.indexOf('Código na prancha')],'');
  assert.equal(cells[drainageColumns.indexOf('Código local')],'BL-001');
  assert.equal(cells[drainageColumns.indexOf('Tipo de drenagem')],'GRELHA');
  const ramal={item:{name:'Ramal',drainage:{kind:'RAMAL',from:'BL-001',to:'CP1'}}};
  assert.match(drainageDetail(ramal),/Diâmetro a confirmar · BL-001 → CP1/);
  assert.equal(drainageCells(ramal)[drainageColumns.indexOf('Diâmetro (mm)')],'');
});

test('Filtrar e marcar um diâmetro preserva objetos dos demais diâmetros',()=>{
  const rows=[1200,600,null,600].map((diameterMm,id)=>({id,item:{drainage:{kind:'TUBO',diameterMm}}}));
  assert.deepEqual(diameters(rows),['600','1200','sem']);
  const shown=rows.filter(r=>diameterKey(r)==='600');
  const selected=new Set([0,1]);
  const marked=selectInView(selected,shown,false);
  assert.deepEqual(marked,[0,1,3]);
  assert.deepEqual(selectInView(marked,shown,true),[0]);
  assert.deepEqual([...selected],[0,1]);
});
