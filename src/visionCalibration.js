// Planar ground coordinates (E,N in metres) ↔ raw camera pixels, origin at
// top left. Matrices are row-major and act on column vectors. The camera
// centre must stay fixed. Cropping and display rotation belong to the viewer.
const invalid = 'A geometria dos controles é instável. Distribua os pontos nos dois lados da via e a diferentes distâncias.';
const incompatible = 'Os controles não correspondem a um mesmo plano visível. Confira as marcações, a ordem dos pontos e o desnível.';

export function applyMatrix(matrix, point) {
  if (matrix?.length!==9 || !Number.isFinite(point?.[0]) || !Number.isFinite(point?.[1])) return null;
  const [x,y]=point;
  const w=matrix[6]*x+matrix[7]*y+matrix[8];
  if (!Number.isFinite(w) || w<=1e-8) return null;
  const u=(matrix[0]*x+matrix[1]*y+matrix[2])/w;
  const v=(matrix[3]*x+matrix[4]*y+matrix[5])/w;
  return Number.isFinite(u)&&Number.isFinite(v)?[u,v]:null;
}

function multiply(a,b) {
  const product=[];
  for (let i=0;i<9;i+=3) {
    for (let j=0;j<3;j++) product.push(a[i]*b[j]+a[i+1]*b[j+3]+a[i+2]*b[j+6]);
  }
  return product;
}

function invertGroundMap([a,b,c,d,e,f,g,h,i]) {
  const adj=[e*i-f*h,c*h-b*i,b*f-c*e, f*g-d*i,a*i-c*g,c*d-a*f, d*h-e*g,b*g-a*h,a*e-b*d];
  const det=a*adj[0]+b*adj[3]+c*adj[6];
  if (!Number.isFinite(det) || Math.abs(det)<1e-7) throw Error(invalid);
  // An unmirrored rear camera above the ground reverses EN winding because
  // pixel Y grows down. With positive depth, the local sign is sign(det H).
  if (det>0) throw Error('A imagem está espelhada ou os controles estão trocados. Confira a câmera traseira e as coordenadas.');
  return adj.map(n=>n/det);
}

const cross=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
function footprint(points) {
  const sorted=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  function chain(list) {
    const edge=[];
    for (const p of list) {
      while (edge.length>1 && cross(edge[edge.length-2],edge[edge.length-1],p)<=0) edge.pop();
      edge.push(p);
    }
    edge.pop();
    return edge;
  }
  const hull=[...chain(sorted),...chain(sorted.reverse())];
  // Area relative to a local origin avoids cancellation at UTM magnitudes.
  let area=0;
  for (let i=2;i<hull.length;i++) area+=cross(hull[0],hull[i-1],hull[i])/2;
  const span=Math.max(...[0,1].map(k=>Math.max(...points.map(p=>p[k]))-Math.min(...points.map(p=>p[k]))));
  if (area<0.005*span*span || !span) throw Error(invalid);
  return {hull,area,span};
}

// Hartley normalization on each plane keeps both the solution and inversion
// local, including when northings are many millions of metres.
function normalized(points) {
  const [cx,cy]=[0,1].map(k=>points.reduce((sum,p)=>sum+p[k],0)/points.length);
  const scale=Math.SQRT2*points.length/points.reduce((sum,[x,y])=>sum+Math.hypot(x-cx,y-cy),0);
  return {
    points:points.map(([x,y])=>[(x-cx)*scale,(y-cy)*scale]),
    to:[scale,0,-cx*scale,0,scale,-cy*scale,0,0,1],
    from:[1/scale,0,cx,0,1/scale,cy,0,0,1]
  };
}

// Householder QR on the 2n × 8 augmented system. Avoid squaring the condition
// number by using rotations of the rows instead of forming normal equations.
function solve(rows) {
  for (let j=0;j<8;j++) {
    let sum=0;
    for (let i=j;i<rows.length;i++) sum+=rows[i][j]**2;
    if (!Number.isFinite(sum) || sum<rows.length*1e-10) throw Error(invalid);
    const alpha=(rows[j][j]>=0?-1:1)*Math.sqrt(sum);
    rows[j][j]-=alpha;
    const divisor=-alpha*rows[j][j];
    for (let k=j+1;k<=8;k++) {
      let dot=0;
      for (let i=j;i<rows.length;i++) dot+=rows[i][j]*rows[i][k];
      for (let i=j;i<rows.length;i++) rows[i][k]-=rows[i][j]*(dot/divisor);
    }
    rows[j][j]=alpha;
  }
  const x=[];
  for (let i=7;i>=0;i--) {
    let value=rows[i][8];
    for (let k=i+1;k<8;k++) value-=rows[i][k]*x[k];
    x[i]=value/rows[i][i];
  }
  return x;
}

// At the ground centroid set depth to 1, i.e. mean control depth is 1.
// For redundant points refine the linear estimate by minimizing image-plane
// reprojection error. Check points are excluded from all fitting steps.
function fit(ground,image) {
  const rows=[];
  ground.forEach(([x,y],idx)=>{
    const [u,v]=image[idx];
    rows.push([x,y,1,0,0,0,-u*x,-u*y,u],[0,0,0,x,y,1,-v*x,-v*y,v]);
  });
  let h=[...solve(rows),1];
  function evaluate(matrix,jacobian) {
    let loss=0;
    for (let i=0;i<ground.length;i++) {
      const [x,y]=ground[i];
      const w=matrix[6]*x+matrix[7]*y+1;
      if (w<1e-4) return Infinity;
      const point=applyMatrix(matrix,ground[i]);
      if (!point) return Infinity;
      const [u,v]=point,dx=image[i][0]-u,dy=image[i][1]-v;
      loss+=dx*dx+dy*dy;
      if (jacobian) jacobian.push(
        [x/w,y/w,1/w,0,0,0,-u*x/w,-u*y/w,dx],
        [0,0,0,x/w,y/w,1/w,-v*x/w,-v*y/w,dy]);
    }
    return loss;
  }
  for (let step=0;step<10;step++) {
    const jacobian=[],loss=evaluate(h,jacobian);
    if (!Number.isFinite(loss)) throw Error(incompatible);
    if (loss<1e-20) break;
    const delta=solve(jacobian);
    let improved=false;
    for (let rate=1;rate>=1/32;rate/=2) {
      const next=[...delta.map((dx,i)=>h[i]+rate*dx),1];
      if (evaluate(next)<loss*(1-1e-10)) {
        h=next;
        improved=true;
        break;
      }
    }
    if (!improved) break;
  }
  return h;
}

function validate(pairs,width,height) {
  if (![width,height].every(n=>Number.isInteger(n)&&n>0&&n<=65536)) throw Error('Confira as dimensões da imagem da câmera.');
  if (!Array.isArray(pairs)||pairs.length>1000) throw Error('Use até 1.000 pontos por calibração.');
  const ids=new Set();
  for (const p of pairs) {
    const id=typeof p?.id==='string'?p.id.trim():Number.isFinite(p?.id)?String(p.id):'';
    if (!id || ids.has(id)) throw Error('Identifique cada marco uma única vez.');
    if (![p.easting,p.northing].every(n=>Number.isFinite(n)&&Math.abs(n)<1e9)
      || ![p.x,p.y].every(Number.isFinite) || p.x<0 || p.y<0 || p.x>width || p.y>height
      || (p.check!==undefined&&typeof p.check!=='boolean')) throw Error('Confira as coordenadas dos marcos e marque cada ponto dentro da imagem.');
    for (let j=0;j<ids.size;j++) {
      const q=pairs[j];
      if (Math.hypot(p.easting-q.easting,p.northing-q.northing)<0.001 || Math.hypot(p.x-q.x,p.y-q.y)<1)
        throw Error('Há pontos coincidentes ou muito próximos. Use marcos distintos e reveja os toques na imagem.');
    }
    ids.add(id);
  }
}

/**
 * Fit one local ground plane. Each pair is {id,easting,northing,x,y,check?}.
 * Residuals are Euclidean forward (raw pixels) and inverse (metres) errors.
 * RMS and max refer to fitted controls only. checkMeters is the separate
 * RMS of independent checks and is null when there are none.
 */
export function fitCalibration(pairs,{width,height}={}) {
  validate(pairs,width,height);
  const controls=pairs.filter(p=>!p.check);
  if (controls.length<4) throw Error('Marque pelo menos quatro controles de ajuste, além dos pontos de verificação.');
  const ground=controls.map(p=>[p.easting,p.northing]),image=controls.map(p=>[p.x,p.y]);
  const {hull,span}=footprint(ground),screen=footprint(image);
  const diagonal=Math.hypot(width,height);
  if (span<0.1 || span>1e5 || screen.span/span<0.01 || screen.span/span>10000)
    throw Error('Escala incompatível com a imagem. Confira se as coordenadas estão em metros.');
  if (screen.span<Math.max(8,diagonal*0.01)) throw Error('Os controles ocupam uma parte muito pequena da imagem. Aproxime-se e distribua os pontos.');
  const source=normalized(ground),target=normalized(image);
  const h=fit(source.points,target.points);
  const matrix=multiply(multiply(target.from,h),source.to);
  const inverse=multiply(multiply(source.from,invertGroundMap(h)),target.to);
  const residuals=pairs.map(({id,easting,northing,x,y,check=false})=>{
    const uv=applyMatrix(matrix,[easting,northing]),en=applyMatrix(inverse,[x,y]);
    if (!uv||!en) throw Error(incompatible);
    return {id,check,px:Math.hypot(uv[0]-x,uv[1]-y),meters:Math.hypot(en[0]-easting,en[1]-northing)};
  });
  const used=residuals.filter(r=>!r.check),checks=residuals.filter(r=>r.check);
  const rms=(list,key)=>Math.sqrt(list.reduce((s,r)=>s+r[key]**2,0)/list.length);
  const rmsPx=rms(used,'px'),rmsMeters=rms(used,'meters'),maxPx=Math.max(...used.map(r=>r.px));
  const checkMeters=checks.length?rms(checks,'meters'):null;
  if (maxPx>Math.min(diagonal*0.05,screen.span*0.12)||rmsPx>diagonal*0.025||rmsMeters>span*0.15)
    throw Error(incompatible);
  const warnings=[];
  if (used.length===4) warnings.push('Quatro controles podem produzir ajuste exato mesmo com erros de marcação.');
  if (checkMeters===null) warnings.push('Reserve um marco independente para verificar o alinhamento.');
  if (screen.area<width*height*0.04) warnings.push('Área de controle pequena. Evite extrapolar a projeção além dos marcos.');
  if (rmsPx>0.003*diagonal||rmsMeters>0.25) warnings.push('Os resíduos do ajuste são elevados. Revise os marcos e o plano do terreno.');
  if (checks.some(r=>r.px>0.005*diagonal||r.meters>0.25))
    warnings.push('A verificação independente indica divergência. Confira a posição da câmera e refaça as marcações.');
  return {matrix,inverse,hull,rmsPx,rmsMeters,maxPx,checkMeters,residuals,warnings};
}
