import test from 'node:test';
import assert from 'node:assert/strict';
import {planCatalog,visibleBounds,fitPlan,zoomAtCenter,cadInspection,nearbyCad} from '../src/planCad.js';

test('a função viária é independente do nome da camada e da disciplina de origem',()=>{
  const road={points:[[2,3],[3,4]],source:{layer:'Vias',discipline:'urbanismo'}};
  const lot={...road,semantic:'quadra'};
  const point={semantic:'drenagem',layer:'PV',points:[[0,2]]};
  const line={...road,source:{discipline:'energia',layer:'__proto__'}};
  const {entries,groups}=planCatalog([road],[lot],[point,line,{...line,semantic:'drenagem'},point]);
  assert.deepEqual(groups.map(g=>[g.kind,g.count]),[['roads',1],['lots',1],['drenagem',3],['energia',1]]);
  assert.deepEqual(groups[2].layers.map(l=>l.count),[2,1]);
  assert.notEqual(groups[2].layers[1].key,groups[3].layers[0].key);
  assert.equal(entries.at(-1).item,point);
});
test('uma sobreposição pode ultrapassar o quadro inicial, sem mover a geometria',()=>{
  const items=[{points:[[20,40],[1180,740]]},{points:[[-4200,8750]]}];
  const bounds=visibleBounds(items);
  assert.deepEqual(bounds,[-4200,40,1180,8750]);
  const {zoom,pan}=fitPlan(bounds);
  for(const item of items)for(const [x,y] of item.points) {
    assert.ok(zoom*x+pan.x>=59.99&&zoom*x+pan.x<=1140.01);
    assert.ok(zoom*y+pan.y>=59.99&&zoom*y+pan.y<=740.01);
  }
  const next=zoom*1.25;
  const moved=zoomAtCenter(zoom,pan,next);
  assert.ok(Math.abs((600-moved.x)/next-(600-pan.x)/zoom)<1e-8);
  assert.ok(Math.abs((400-moved.y)/next-(400-pan.y)/zoom)<1e-8);
  assert.deepEqual(items[1].points,[[-4200,8750]]);
});
test('uma estrutura isolada fica no centro e uma base vazia mantém o enquadramento normal',()=>{
  const {zoom,pan}=fitPlan(visibleBounds([{points:[[1750,-5]]}]));
  assert.equal(1750*zoom+pan.x,600);
  assert.equal(-5*zoom+pan.y,400);
  assert.deepEqual(fitPlan(visibleBounds([])),{zoom:1,pan:{x:0,y:0}});
});
test('inspeção distingue comprimento geométrico e declarado, preserva inclinação e cotas zero',()=>{
  const item={source:{sourceLengthMeters:10.5,name:'pluvial.xml'},properties:{slopeRaw:'0.4',declaredLengthMeters:12,networkType:'storm',inverts:[{elevationMeters:0,refPipe:'P1'}]}};
  const info=Object.fromEntries(cadInspection({item,layer:'Drenagem'}));
  assert.equal(info['Origem'],'pluvial.xml');
  assert.equal(info['Extensão em planta'],'10,5 m');
  assert.equal(info['Extensão declarada'],'12 m');
  assert.equal(info['Declividade no arquivo'],'0.4');
  assert.equal(info['Conexões'],'P1 · 0 m');
});
test('toque perto de tubulações vizinhas seleciona a mais próxima e prioriza dispositivo no mesmo ponto',()=>{
  const entries=planCatalog([],[],[{points:[[0,0],[10,0]]},{points:[[0,3],[10,3]]},{points:[[2,3]]}]).entries;
  assert.equal(nearbyCad(entries,[2,3],2),entries[2]);
  assert.equal(nearbyCad(entries,[6,1],4),entries[0]);
  assert.equal(nearbyCad(entries,[6,2.9],4),entries[1]);
  assert.equal(nearbyCad(entries,[0,30],4),null);
});

test('área do contorno é identificada como aproximada e medidas duplicadas são omitidas',()=>{
  const item={area:435.928,areaApproximate:true,properties:{diameterValue:300,diameterUnit:'millimeter',diameterMeters:0.3,curved:false}};
  const info=Object.fromEntries(cadInspection({item,kind:'lots'}));
  assert.equal(info['Área aproximada em planta'],'435,93 m²');
  assert.equal(info['Diâmetro'],'0,3 m');
  assert.equal(info['Curvo'],'Não');
  assert.ok(!('Diâmetro de origem' in info));
});

test('a divisa desenhada na rede permanece separada da tubulação e pode ser ocultada pelo arquivo',()=>{
  const layer='DIVISA MATRICULAS';
  const entries=['base.dwg','rede.dwg'].map(name=>({layer,points:[[0,0],[10,10]],source:{name,discipline:'drenagem',classification:{role:'reference'}}}));
  const {sources,groups}=planCatalog([],[],entries);
  assert.equal(sources.size,2);
  assert.equal(groups[0].kind,'outros');
  assert.equal(groups[0].layers.length,2);
});
test('rótulos cabem no lote e não ocupam o vazio de um contorno côncavo',()=>{
  const {entries}=planCatalog([],[
    {label:'Lote 05',points:[[0,0],[10,0],[10,10],[0,10],[0,0]]},
    {label:'Lote 04',points:[[0,0],[10,0],[10,1],[1,1],[1,10],[0,10],[0,0]]}
  ]);
  assert.equal(entries[0].label.text,'05');
  assert.equal(entries[0].label.cy,5);
  assert.equal(entries[1].label,null);
});
