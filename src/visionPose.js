import {projectGPS, resolveCRS, unprojectGPS} from './geoReference.js';

// Eixos no espaço leste/norte/cima. A câmera traseira olha contra o eixo
// Z do aparelho. No vídeo, a origem é superior esquerda e Y cresce para baixo.
const rad = Math.PI / 180;
const dot = (a,b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const rotateRight = (v,c,s) => [c*v[0]+s*v[1], c*v[1]-s*v[0], v[2]];

// Rolagem positiva inclina a borda direita para baixo, vista pelo operador.
function rollAxes(right,up,forward,angle,absolute) {
  const c=Math.cos(angle*rad), s=Math.sin(angle*rad);
  return {
    right:right.map((r,i)=>c*r-s*up[i]),
    up:up.map((u,i)=>c*u+s*right[i]),
    forward,absolute,accuracy:0,headingAccuracy:null
  };
}

export function manualPose(heading,pitch,roll=0) {
  if (![heading,pitch,roll].every(Number.isFinite)||Math.abs(pitch)>90)
    throw Error('Confira o azimute, a inclinação e a rolagem da câmera.');
  const c=Math.cos(heading*rad), s=Math.sin(heading*rad);
  const cp=Math.cos(pitch*rad), sp=Math.sin(pitch*rad);
  return rollAxes([c,-s,0],[-s*sp,-c*sp,cp],[s*cp,c*cp,sp],roll,true);
}

// DeviceOrientationEvent usa rotações intrínsecas Z-X-Y. A tela girada
// em 90° usa -Y para a direita e +X para cima, sem mudar a linha de visada.
// https://www.w3.org/TR/orientation-event/#worked-example
export function devicePose(event,screenAngle=0) {
  if (!event||![event.alpha,event.beta,event.gamma,screenAngle].every(Number.isFinite)) return null;
  const a=event.alpha*rad,b=event.beta*rad,g=event.gamma*rad;
  const ca=Math.cos(a), sa=Math.sin(a), cb=Math.cos(b), sb=Math.sin(b);
  const cg=Math.cos(g), sg=Math.sin(g);
  const right=[ca*cg-sa*sb*sg,sa*cg+ca*sb*sg,-cb*sg];
  const up=[-sa*cb,ca*cb,sb];
  const forward=[-ca*sg-sa*sb*cg,ca*sb*cg-sa*sg,-cb*cg];
  return rollAxes(right,up,forward,screenAngle,event.absolute===true);
}

export function headingOf(pose) {
  const [east,north]=pose?.forward||[];
  if (![east,north].every(Number.isFinite)||Math.hypot(east,north)<1e-7) return null;
  return (Math.atan2(east,north)/rad+360)%360;
}

// Azimute do norte verdadeiro na grade UTM local. Somar esta correção
// depois da declinação magnética. Usar o mesmo fuso nos dois lados da derivada.
export function gridOffset(data,geo) {
  const ref=data?.mapReference;
  const crs=resolveCRS(ref);
  if (!crs||!geo||(geo.crs&&resolveCRS(geo.crs)?.code!==crs.code))
    throw Error('Confira a referência UTM da planta e da posição.');
  const {latitude,longitude}=[geo.latitude,geo.longitude].every(Number.isFinite)
    ? geo : unprojectGPS(ref,[geo.easting,geo.northing]);
  const south=crs.hemisphere==='S';
  const from=Math.max(south?-80:0,latitude-0.00001);
  const to=Math.min(south?0:84,latitude+0.00001);
  const [x0,y0]=projectGPS(ref,{latitude:from,longitude});
  const [x1,y1]=projectGPS(ref,{latitude:to,longitude});
  if (from>latitude||to<latitude) throw Error('Latitude fora do hemisfério da planta.');
  return Math.atan2(x1-x0,y1-y0)/rad;
}

function intrinsics(width,height,fov) {
  if (![width,height,fov].every(Number.isFinite)||width<=0||height<=0||fov<=0||fov>=180)
    throw Error('Confira as dimensões e o campo de visão horizontal do vídeo.');
  const cx=width/2,cy=height/2,f=cx/Math.tan(fov*rad/2);
  return {cx,cy,f};
}

// R tem uma linha por eixo da câmera: direita, baixo, frente. Seu inverso
// é a transposta. Rejeitar eixos ausentes, não ortogonais ou espelhados.
function viewAxes(pose) {
  const {right,up,forward}=pose||{};
  const axes=[right,up,forward];
  if (!axes.every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)&&
      Math.abs(dot(v,v)-1)<0.001) || Math.abs(dot(right,up))>0.001 ||
      Math.abs(dot(right,forward))>0.001 || Math.abs(dot(up,forward))>0.001 ||
      dot(cross(right,up),forward)>-0.999)
    throw Error('A orientação da câmera está indisponível ou inconsistente.');
  return [right,up.map(n=>-n),forward];
}

function cameraRows(axes,{cx,cy,f}) {
  const [right,down,forward]=axes;
  return [right.map((v,i)=>f*v+cx*forward[i]),down.map((v,i)=>f*v+cy*forward[i]),forward];
}

// Lente ideal, pixels quadrados, plano horizontal na cota local do terreno.
// H [E, N, 1] = [u*w, v*w, w]. A profundidade w é positiva à frente.
export function gpsMatrix({width,height,fov,eyeHeight,easting,northing,pose,headingOffset=0}) {
  if (![eyeHeight,easting,northing,headingOffset].every(Number.isFinite)||eyeHeight<=0)
    throw Error('Confira a posição e a altura da câmera sobre o terreno.');
  const c=Math.cos(headingOffset*rad), s=Math.sin(headingOffset*rad);
  const axes=viewAxes(pose).map(v=>rotateRight(v,c,s));
  const center=[easting,northing,eyeHeight];
  return cameraRows(axes,intrinsics(width,height,fov)).flatMap(row=>[row[0],row[1],-dot(row,center)]);
}

// K R atual (R inicial)ᵀ K⁻¹ H. Apenas para giro no mesmo centro óptico,
// sem mudança de lente ou zoom. A matriz original já incorpora os marcos.
export function rotateCalibration({matrix,width,height,fov,anchor,pose}) {
  if (!Array.isArray(matrix)||matrix.length!==9||!matrix.every(Number.isFinite))
    throw Error('Calibração da câmera inválida.');
  const camera=intrinsics(width,height,fov);
  const {cx,cy,f}=camera;
  const base=viewAxes(anchor);
  const relative=viewAxes(pose).map(row=>base.map(axis=>dot(row,axis)));
  return cameraRows(relative,camera).flatMap(([a,b,c])=>{
    const x=a/f, y=b/f, z=c-cx*x-cy*y;
    return [0,1,2].map(j=>x*matrix[j]+y*matrix[3+j]+z*matrix[6+j]);
  });
}
