import test from 'node:test';
import assert from 'node:assert/strict';
import {drainRecords} from '../src/drainage.js';
import {drainPoints,validDrainPoint} from '../src/drainPoints.js';
import {projectGPS} from '../src/geoReference.js';

const base={coordinateMode:'meters',minX:330000,minY:7900000,scale:2,metersPerUnit:.5,crs:'SA-SIR-23S'};
const source={fileId:'rede',name:'coletor.dwg',sha256:'sig',revision:1};
function item(id,points,kind,label,fields={}){
 return {id,points,source:{...source,objectId:id},drainage:{kind,label,...fields}};
}
function sample(){
 const pipe={objectIds:['A','B'],pairId:'A+B',from:'PV1',to:'CP1',fromObjectId:'P',toObjectId:'C',diameterMm:800};
 return {mapReference:{...base},cadSources:[{...source}],cadDetails:[
  item('P',[[60,740]],'PV','PV1'),item('C',[[100,740]],'CP','CP1'),
  item('A',[[98,739],[62,739]],'TUBO','C1.1',pipe),
  item('B',[[62,741],[98,741]],'TUBO','C1.1',pipe),
  item('G',[[108,740]],'GRELHA','BL-001',{graphicCenter:{center:[330024,7900000.5],insertion:[330024,7900000],handle:'G',sha256:'sig'}}),
  item('R',[[101,740],[107,740]],'RAMAL',null,{from:'BL-001',to:'CP1',fromObjectId:'G',toObjectId:'C'})]};
}
function points(data,code){
 return drainPoints(data,drainRecords(data.cadDetails.map(item=>({item}))).find(r=>r.d.label===code));
}
test('Inserção e centro são referências separadas. O centro é lido do desenho e preserva a orientação',()=>{
 const data=sample(),[original,center]=points(data,'BL-001');
 assert.equal(original.slot,'insert');assert.equal(center.slot,'center');
 assert.deepEqual(original.xy,[330024,7900000]);assert.deepEqual(center.xy,[330024,7900000.5]);
 assert.deepEqual(center.plan,[108,739]);
 for(const p of [original,center]){
  assert.ok(validDrainPoint(data,p));
  const [e,n]=projectGPS(base,p);
  assert(Math.hypot(e-p.xy[0],n-p.xy[1])<.00001);
 }
 assert(!validDrainPoint(data,{...center,xy:original.xy}));
 assert(!validDrainPoint(data,{...center,latitude:original.latitude}));
});
test('Grelhas sem vínculo de origem, deslocadas ou com centro de outra revisão oferecem apenas a inserção',()=>{
 for(const override of [{sha256:'old'},{handle:'Q'},{insertion:[330021,7900000]},{center:null}]){
  const data=sample();
  Object.assign(data.cadDetails[4].drainage.graphicCenter,override);
  assert.deepEqual(points(data,'BL-001').map(p=>p.slot),['insert']);
 }
 const data=sample();delete data.cadDetails[4].drainage.graphicCenter;
 assert.equal(points(data,'BL-001').length,1);
});
test('Use as pontas do eixo e do ramal em direção aos dispositivos, sem substituir pela posição de uma caixa',()=>{
 const data=sample(),[start,end]=points(data,'C1.1'),[a,b]=points(data,null);
 assert.deepEqual([start.title,end.title],['Lado PV1','Lado CP1']);
 assert.deepEqual([start.plan,end.plan],[[62,740],[98,740]]);
 assert.deepEqual(points(data,'CP1')[0].plan,[100,740]);
 assert.deepEqual([a.plan,b.plan],[[107,740],[101,740]]);
 assert.equal(a.label,'Ramal BL-001');
 for(const p of [a,b,start,end])assert.ok(validDrainPoint(data,p));
 data.cadDetails.splice(3,1);assert.deepEqual(points(data,'C1.1'),[]);assert(!validDrainPoint(data,start));
});
test('Desenho em sistema local não produz GPS e conflitos de referência invalidam o destino',()=>{
 const data=sample(),p=points(data,'CP1')[0];
 delete data.mapReference.crs;
 const [local]=points(data,'CP1');
 assert.equal(local.latitude,null);assert.equal(local.longitude,null);
 assert.equal(local.crsCode,null);assert(!validDrainPoint(data,p));
 data.mapReference.crs=base.crs;data.cadSources[0].crs='EPSG:32722';
 assert.deepEqual(points(data,'CP1'),[]);
 data.cadSources=[];data.files=[{id:'rede',cadImport:{supersededBy:'rede2'}}];
 assert(!validDrainPoint(data,p));
 data.files=[];data.mapReference.coordinateMode='unscaled';
 assert.deepEqual(points(data,'CP1'),[]);
});
test('Os códigos locais repetidos em dois arquivos não compartilham o destino',()=>{
 const data=sample(),p=points(data,'BL-001')[1];
 data.cadDetails[4].source.fileId='outra';
 assert(!validDrainPoint(data,p));
 assert.notEqual(points(data,'BL-001')[1].key,p.key);
});

test('Ocultar as camadas de dispositivos não inverte o destino da manilha',()=>{
 const data=sample(),[line]=drainRecords(data.cadDetails.filter(item=>item.drainage.kind==='TUBO').map(item=>({item})));
 assert.equal(line.links.length,0);
 const pts=drainPoints(data,line);
 assert.equal(pts[0].title,'Lado PV1');
 assert.deepEqual(pts[0].plan,[62,740]);
 assert(pts.every(pt=>validDrainPoint(data,pt)));
});
