import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMatrix,fitCalibration} from '../src/visionCalibration.js';

const view={width:1280,height:720};
const E=233328.18,N=7923683.495;
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} difere de ${b}`);
const nearPair=([a,b],[x,y],eps)=>{near(a,x,eps);near(b,y,eps);};
const at=(point,change)=>({...point,...change});
const replace=(points,i,change)=>points.map((p,j)=>i===j?at(p,change):p);

// Analytic pinhole camera 1.65 m above ground, facing north with a 12° pitch.
const pitch=12*Math.PI/180,cos=Math.cos(pitch),sin=Math.sin(pitch),height=1.65;
function sight(e,n,id,check=false) {
  const depth=n*cos+height*sin;
  return {
    id,easting:E+e,northing:N+n,
    x:640+900*e/depth,y:360+900*(height*cos-n*sin)/depth,check
  };
}
const corners=[sight(-2,4,'A'),sight(2,4,'B'),sight(4,20,'C'),sight(-5,20,'D')];
const rectangle=[[0,0,100,600],[30,0,700,600],[30,20,700,200],[0,20,100,200]]
  .map(([easting,northing,x,y],id)=>({id,easting,northing,x,y}));

test('quatro marcos UTM projetam o terreno por perspectiva com inversa métrica estável',()=>{
  const c=fitCalibration(corners,view);
  assert.ok(c.rmsPx<1e-5&&c.rmsMeters<1e-6&&c.maxPx<1e-5);
  assert.equal(c.checkMeters,null);
  assert.ok(c.warnings.some(w=>w.includes('Quatro')));
  assert.ok(c.warnings.some(w=>w.includes('independente')));
  assert.deepEqual(c.hull,[corners[3],...corners.slice(0,3)].map(p=>[p.easting,p.northing]));
  const [g,h,i]=c.matrix.slice(6);
  const depths=corners.map(p=>g*p.easting+h*p.northing+i);
  near(depths.reduce((s,z)=>s+z,0)/4,1);
  assert.ok(depths.every(d=>d>0));
  for(const [e,n] of [[0,5],[1.5,7],[-3,18],[6,50],[-0.3,3]]) {
    const {easting,northing,x,y}=sight(e,n);
    nearPair(applyMatrix(c.matrix,[easting,northing]),[x,y]);
    nearPair(applyMatrix(c.inverse,[x,y]),[easting,northing]);
  }
  assert.equal(applyMatrix(c.matrix,[E,N-10]),null);
  assert.equal(applyMatrix(c.inverse,[640,0]),null);
});

test('girar a imagem para retrato mantém orientação, alinhamento e o id do marco',()=>{
  const rotated=[...corners,sight(0,7,'Centro')].reverse().map(p=>at(p,{x:view.height-p.y,y:p.x}));
  const result=fitCalibration(rotated,{width:view.height,height:view.width});
  assert.deepEqual(result.residuals.map(r=>r.id),rotated.map(r=>r.id));
  const hold=sight(-1,8);
  nearPair(applyMatrix(result.matrix,[hold.easting,hold.northing]),[view.height-hold.y,hold.x]);
  assert.equal(result.hull.length,4);
});

test('os resíduos independentes não alteram a homografia, nem o erro dos controles',()=>{
  const original=fitCalibration(rectangle,view);
  const p={id:'Confere',easting:5,northing:8,x:212,y:456,check:true};
  const q={id:'Confere 2',easting:10,northing:10,x:300,y:400,check:true};
  const c=fitCalibration([p,...rectangle,q],view);
  assert.deepEqual(c.matrix,original.matrix);
  assert.deepEqual(c.inverse,original.inverse);
  assert.deepEqual(c.hull,original.hull);
  assert.ok(c.maxPx<1e-6&&c.rmsMeters<1e-6);
  assert.equal(c.residuals[0].check,true);
  near(c.residuals[0].px,20);
  near(c.residuals[0].meters,1);
  near(c.checkMeters,Math.sqrt(0.5));
  assert.ok(c.warnings.some(s=>s.includes('divergência')));
});

test('mais de quatro pontos ajustam toques imperfeitos e medem erros nos dois espaços',()=>{
  const fields=[...corners,sight(-1,8,'E'),sight(1,11,'F'),sight(0,6,'G'),sight(0,18,'H')];
  const observations=fields.map((p,i)=>({...p,x:p.x+Math.sin(i),y:p.y+0.5*Math.cos(i)}));
  const check=sight(0.25,9,'I',true);
  const c=fitCalibration([...observations,check],view);
  assert.ok(c.rmsPx>0.01&&c.rmsPx<1.1);
  assert.ok(c.rmsMeters>0&&c.rmsMeters<0.2);
  assert.ok(c.maxPx>=c.rmsPx);
  assert.ok(c.checkMeters<0.2);
  assert.equal(c.residuals.filter(r=>!r.check).length,fields.length);
  assert.ok(!c.warnings.some(w=>w.includes('Quatro')));
  assert.ok(!c.warnings.some(w=>w.includes('Reserve')));
});

test('a escala em metros não depende da origem e o ajuste não altera os controles',()=>{
  const local=rectangle.map(p=>Object.freeze({...p,easting:p.easting-100,northing:p.northing-80}));
  const shifted=local.map(p=>({...p,easting:p.easting+E,northing:p.northing+N}));
  const a=fitCalibration(Object.freeze(local),view);
  const b=fitCalibration(shifted,view);
  nearPair(applyMatrix(a.matrix,[-88,-66]),applyMatrix(b.matrix,[E-88,N-66]));
  nearPair(applyMatrix(a.inverse,[340,320]),[-88,-66]);
  assert.deepEqual(a.hull,local.map(p=>[p.easting,p.northing]));
});

test('controles de verificação não contam para o mínimo de quatro controles úteis',()=>{
  assert.throws(()=>fitCalibration(replace(corners,2,{check:true}),view),/quatro controles/i);
  assert.throws(()=>fitCalibration([],view));
  assert.throws(()=>fitCalibration(null,view));
  assert.throws(()=>fitCalibration(Array(1001).fill(corners[1]),view));
  assert.throws(()=>fitCalibration(corners,{width:0,height:720}));
  assert.throws(()=>fitCalibration(corners));
});

test('rejeita espelhamento, troca de posição, profundidade negativa e discrepância grosseira',()=>{
  assert.throws(()=>fitCalibration(corners.map(p=>({...p,x:view.width-p.x})),view),/espelhada/);
  const swapped=replace(replace(corners,0,{x:corners[1].x}),1,{x:corners[0].x});
  assert.throws(()=>fitCalibration(swapped,view));
  assert.throws(()=>fitCalibration([...corners,at(sight(0,7,'X'),{x:100,y:690})],view));
  assert.throws(()=>fitCalibration([...corners,at(sight(0,7,'X',true),{y:2})],view));
  assert.throws(()=>fitCalibration([...corners,at(sight(0,7,'X',true),{northing:N-2})],view));
});

test('rejeita três controles alinhados de quatro e distribuições mal condicionadas',()=>{
  const line=replace(rectangle,2,{easting:60,northing:0,x:1100,y:600});
  assert.throws(()=>fitCalibration(line,view));
  assert.throws(()=>fitCalibration(rectangle.map(p=>at(p,{northing:0})),view));
  assert.throws(()=>fitCalibration(rectangle.map(p=>at(p,{y:400})),view));
  assert.throws(()=>fitCalibration(rectangle.map(p=>at(p,{northing:p.northing/200})),view));
  assert.throws(()=>fitCalibration(rectangle.map(p=>at(p,{x:p.x/100,y:p.y/100})),view));
  assert.throws(()=>fitCalibration(rectangle.map(p=>at(p,{easting:p.easting/1000,northing:p.northing/1000})),view));
  const small=rectangle.map(p=>at(p,{x:p.x/5,y:p.y/5}));
  assert.ok(fitCalibration(small,view).warnings.some(w=>w.includes('pequena')));
});

test('rejeita duplicatas, posições inválidas e valores não finitos sem coerção',()=>{
  for (const change of [{id:1},{id:' '},{easting:30,northing:0},{x:700,y:600},
    {easting:NaN},{northing:Infinity},{x:NaN},{y:-1},{x:1281},{easting:'2'},{check:'false'}]) {
    assert.throws(()=>fitCalibration(replace(rectangle,0,change),view));
  }
  assert.throws(()=>fitCalibration([...rectangle,at(rectangle[0],{id:'Verificação',check:true})],view));
  assert.equal(applyMatrix([1,0,0,0,1,0,1,0,-2],[2,20]),null);
  assert.equal(applyMatrix([1,0,0,0,1,0,1,0,-2],[1,20]),null);
  assert.equal(applyMatrix([1,0,0,0,1,0,0,0,1],[NaN,20]),null);
  assert.equal(applyMatrix(null,[1,20]),null);
});
