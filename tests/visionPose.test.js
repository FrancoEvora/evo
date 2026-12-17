import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMatrix,fitCalibration} from '../src/visionCalibration.js';
import {
  manualPose, devicePose, headingOf, gridOffset, gpsMatrix, rotateCalibration
} from '../src/visionPose.js';

const close=(actual,expected,tol=1e-8)=>assert.ok(
  Math.abs(actual-expected)<tol, actual+' ≠ '+expected);
const sameView=(a,b)=>{
  for (const key of ['right','up','forward']) {
    a[key].forEach((v,i)=>close(v,b[key][i]));
  }
};
const camera={width:1200,height:800,fov:90,eyeHeight:2,easting:0,northing:0};
const project=(matrix,e,n)=>{
  const [x,y,w]=[0,3,6].map(i=>matrix[i]*e+matrix[i+1]*n+matrix[i+2]);
  return [x/w,y/w,w];
};
const aim=(heading,pitch=0,roll=0)=>gpsMatrix({...camera,pose:manualPose(heading,pitch,roll)});

test('azimute da câmera traseira começa ao norte e cresce para leste',()=>{
  for (const heading of [0,37,90,182,270,-90,380]) {
    for (const pitch of [-85,0,40]) {
      close(headingOf(manualPose(heading,pitch,23)),(heading+360)%360);
    }
  }
  assert.equal(headingOf(manualPose(180,-90)),null);
  assert.equal(headingOf(null),null);
});

test('os eixos do vídeo mantêm direita e alto ao girar o aparelho 90, 180 e 270 graus',()=>{
  const facingNorth=manualPose(0,0);
  for (const [alpha,beta,gamma,angle] of [[0,90,0,0],[90,0,-90,90],[180,-90,0,180],[270,0,90,270]]) {
    const pose=devicePose({alpha,beta,gamma,absolute:true},angle);
    sameView(pose,facingNorth);
    assert.equal(pose.absolute,true);
  }
  sameView(devicePose({alpha:270,beta:65,gamma:0}),manualPose(90,-25));
  close(headingOf(devicePose({alpha:60,beta:90,gamma:30})),270);
  assert.equal(devicePose({alpha:40,beta:60,gamma:30}).absolute,false);
  assert.equal(devicePose({alpha:null,beta:90,gamma:0}),null);
  assert.equal(devicePose({alpha:45,beta:undefined,gamma:0}),null);
  assert.equal(devicePose(null),null);
});

test('pinhole usa a largura bruta da imagem, o chão e a profundidade assinada',()=>{
  const front=aim(0);
  const [x,y,z]=project(front,2,10);
  close(x,720); close(y,520); close(z,10);
  close(project(front,-2,10)[0],480);
  close(project(front,2,-10)[2],-10);
  close(project(front,1,0)[2],0);
  const down=project(aim(0,-45),0,2);
  close(down[0],600); close(down[1],400); close(down[2],Math.sqrt(8));
  const rolled=project(aim(0,0,90),0,2);
  close(rolled[0],1200); close(rolled[1],400);
  const portrait=gpsMatrix({...camera,width:800,height:1200,pose:manualPose(90,0)});
  const east=project(portrait,8,2);
  close(east[0],300); close(east[1],700); close(east[2],8);
});

test('declinação, convergência de grade e ajuste somam ao azimute sem alterar inclinação ou rolagem',()=>{
  const pose=manualPose(358,-13,22);
  const corrected=gpsMatrix({...camera,pose,headingOffset:19});
  aim(17,-13,22).forEach((v,i)=>close(v,corrected[i]));
  close(headingOf(pose),358);
});

test('o giro por sensores coincide com a projeção direta no mesmo centro óptico UTM',()=>{
  const info={...camera,easting:233328.1801668354,northing:7923683.49467447,fov:63};
  const anchor=manualPose(317,-11,17);
  const matrix=gpsMatrix({...info,pose:anchor}).map(v=>v/20);
  for (const pose of [anchor,manualPose(0,-30,-15),manualPose(180,12),manualPose(230,-90)]) {
    const rotated=rotateCalibration({...info,matrix,anchor,pose});
    const direct=gpsMatrix({...info,pose});
    for (const [dE,dN] of [[0,20],[-3,10],[7,-15],[-11,-9]]) {
      const args=[info.easting+dE,info.northing+dN];
      const [u,v,w]=project(rotated,...args);
      const [x,y,z]=project(direct,...args);
      close(u,x,0.00001); close(v,y,0.00001); close(w,z/20);
    }
  }
});

test('o giro corrige uma homografia calibrada arbitrária e a volta recupera o quadro inicial',()=>{
  const anchor=manualPose(120,-30,12);
  const pose=manualPose(15,-15,-28);
  const matrix=[10,7,203,6,-5,505,0.02,0.03,1];
  const rotated=rotateCalibration({...camera,matrix,anchor,pose});
  const back=rotateCalibration({...camera,matrix:rotated,anchor:pose,pose:anchor});
  back.forEach((v,i)=>close(v,matrix[i]));
  const opposite=rotateCalibration({...camera,matrix,anchor:manualPose(0,0),pose:manualPose(180,0)});
  close(project(opposite,0,0)[2],-1);
});

test('a calibração por quatro controles acompanha o giro no mesmo lugar, inclusive no quinto ponto',()=>{
  const info={width:1920,height:1080,eyeHeight:1.56,fov:72,easting:233328.18,northing:7923683.495};
  const anchor=manualPose(0,-21);
  const original=gpsMatrix({...info,pose:anchor});
  const pairs=[[-1,3],[1,3],[-4,12],[4,12],[0,8]].map(([dx,dy],i)=>{
    const easting=info.easting+dx, northing=info.northing+dy;
    const [x,y]=applyMatrix(original,[easting,northing]);
    return {id:'P'+i,easting,northing,x,y,check:i===4};
  });
  const {matrix,checkMeters}=fitCalibration(pairs,info);
  close(checkMeters,0,1e-6);
  for (const pose of [manualPose(15,-19,5),manualPose(340,-23,-7)]) {
    const projected=rotateCalibration({...info,matrix,anchor,pose});
    const expected=gpsMatrix({...info,pose});
    for (const {easting,northing} of pairs) {
      const point=[easting,northing];
      const [u,v]=applyMatrix(projected,point),[x,y]=applyMatrix(expected,point);
      close(u,x,1e-5); close(v,y,1e-5);
    }
  }
});

test('o norte verdadeiro convertido em azimute de grade coincide com os fatores do PROJ',()=>{
  // -pyproj.Proj(epsg).get_factors(longitude,latitude).meridian_convergence
  for (const [epsg,longitude,latitude,offset] of [
    [31983,-47.5294603,-18.7613563,-0.8140259019655643],
    [31983,-42,-34,1.6786477033939982],
    [31972,-74,4,-0.06976366566558888],
    [32620,-61.35,2.77,-0.07976164749758048],
    [32723,-46.63,-23.55,-0.6514154062693892],
    [31983,-45,0,0],
  ]) {
    const data={mapReference:{crs:'EPSG:'+epsg}};
    close(gridOffset(data,{longitude,latitude}),offset,1e-7);
  }
  const data={mapReference:{crs:'SA-SIR-23S'}};
  close(gridOffset(data,{easting:233328.1801668354,northing:7923683.49467447}),-0.814025902,1e-7);
  assert.throws(()=>gridOffset(data,{latitude:-18,longitude:-45,crs:'EPSG:31982'}));
  assert.throws(()=>gridOffset({},{}));
});

test('rejeita parâmetros inválidos e bases de câmera espelhadas',()=>{
  const pose=manualPose(0,0);
  for (const patch of [{width:0},{height:-1},{fov:0},{fov:180},{fov:NaN},{eyeHeight:-1},
    {northing:Infinity},{pose:null},{pose:{...pose,up:[0,0,-1]}},
    {pose:{...pose,up:[0,1,0]}},{pose:{...pose,right:[1,0,null]}}]) {
    assert.throws(()=>gpsMatrix({...camera,pose,...patch}));
  }
  assert.throws(()=>manualPose(20,120));
  assert.throws(()=>rotateCalibration({...camera,anchor:pose,pose,matrix:[1,2,3]}));
});
