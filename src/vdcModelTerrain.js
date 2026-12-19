import {DOMParser} from '@xmldom/xmldom';
import {children,child,descendants,attr,metricFactor} from './landValues.js';
import {conflictingCRS,resolveCRS} from './geoReference.js';

const xy=([x,y])=>x+':'+y;
const valid=n=>Number.isFinite(n)&&Math.abs(n)<1e9;
const area=([x,y],[a,b],[c,d])=>(a-x)*(d-y)-(b-y)*(c-x);
const bounds=points=>points.reduce(([a,b,c,d],[x,y])=>[Math.min(a,x),Math.min(b,y),Math.max(c,x),Math.max(d,y)],[Infinity,Infinity,-Infinity,-Infinity]);
const refKey=ref=>resolveCRS(ref)?.code||JSON.stringify([ref?.crs||ref?.fieldCrs||'',ref?.minX,ref?.minY,ref?.scale]);
export function checkSurface(s){
  if(!s||typeof s.name!=='string'||!s.name.trim()||s.name.length>180||typeof s.frame!=='string'||s.frame.length>1024||
    !Array.isArray(s.points)||s.points.length<3||s.points.length>12000||!Array.isArray(s.faces)||!s.faces.length||s.faces.length>24000)
    throw Error('Use uma superfície TIN com até 12.000 vértices e 24.000 triângulos.');
  const seen=new Map();
  for(const p of s.points){
    if(!Array.isArray(p)||p.length!==3||!p.every(valid))throw Error('Coordenada ou cota inválida no terreno.');
    const k=xy(p);
    if(seen.has(k)&&seen.get(k)!==p[2])throw Error('Duas cotas de terreno na mesma posição.');
    seen.set(k,p[2]);
  }
  for(const f of s.faces){
    if(!Array.isArray(f)||f.length!==3||!f.every(i=>Number.isInteger(i)&&i>=0&&i<s.points.length)||
      Math.abs(area(...f.map(i=>s.points[i])))<1e-9)throw Error('Triângulo degenerado ou com ponto ausente na superfície.');
  }
  return s;
}

// Surfaces are deliberately separate from the 2D parser. Preserve the original
// triangulation, its holes, and LandXML northing/easting order on import.
export function readSurfaces(text,ref,box){
  if(!ref||ref.coordinateMode!=='meters')throw Error('Abra a planta da obra em metros antes de importar o terreno.');
  if(text.length>5*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Use LandXML sem DTD ou entidades externas de até 5 MB.');
  let root;
  try {root=new DOMParser({onError:()=>{throw Error();}}).parseFromString(text,'application/xml').documentElement;}
  catch{throw Error('O arquivo XML está malformado.');}
  if(root.localName!=='LandXML')throw Error('Exporte a superfície TIN para LandXML.');
  const unit=attr(children(child(root,'Units'))[0],'linearUnit'),factor=metricFactor(unit);
  if(!factor)throw Error('Unidade de terreno ausente ou incompatível.');
  const cs=child(root,'CoordinateSystem');
  const code=attr(cs,'epsgCode')?'EPSG:'+attr(cs,'epsgCode'):attr(cs,'ogcWktCode')||attr(cs,'name');
  if(conflictingCRS(code,ref.crs||ref.fieldCrs))throw Error('O sistema de coordenadas do terreno difere da planta. Confira o arquivo de origem.');
  const result=[],errors=[];
  for(const surface of descendants(root,'Surface')){
    const definition=child(surface,'Definition');
    if(attr(definition,'surfType').toUpperCase()!=='TIN')continue;
    try{
      const ids=new Map(),points=[],faces=[];
      for(const point of children(child(definition,'Pnts'),'P')){
        const id=attr(point,'id'),v=point.textContent.trim().split(/\s+/).map(n=>Number(n)*factor);
        if(!id||ids.has(id)||v.length!==3)throw Error('A TIN precisa de pontos identificados com norte, leste e cota.');
        ids.set(id,points.length);points.push([v[1],v[0],v[2]]);
      }
      for(const face of children(child(definition,'Faces'),'F')){
        if(['1','true'].includes(attr(face,'i').toLowerCase()))continue;
        faces.push(face.textContent.trim().split(/\s+/).map(id=>ids.get(id)));
      }
      const tin=checkSurface({name:(attr(surface,'name')||'Terreno').slice(0,180),frame:refKey(ref),points,faces});
      const [x,y,u,v]=bounds(points);
      if(box&&(x>box[2]||y>box[3]||u<box[0]||v<box[1]))throw Error('Terreno fora da área da planta. Confira a unidade e a origem.');
      result.push(tin);
    }catch(e){errors.push(e.message);}
  }
  if(!result.length)throw Error(errors[0]||'Nenhuma superfície LandXML com definição TIN e faces visíveis.');
  return {surfaces:result,code,errors};
}

// Triangulate surveyed controls for an opt-in study. Local offsets keep
// circumcenters stable on UTM coordinates. No extrapolation beyond the hull.
export function triangulateControls(controls){
  const pts=controls.filter(c=>valid(c.elevation)).map(c=>[c.easting,c.northing,c.elevation]);
  if(pts.length<3)return null;
  const [x,y,u,v]=bounds(pts),span=Math.max(u-x,v-y)||1;
  const n=pts.length,p=pts.map(([a,b])=>[(a-x)/span,(b-y)/span]);
  p.push([-128,-128],[128,-128],[0,128]);
  function circle(i,j,k){
    const [a,b]=p[i],c=p[j][0]-a,d=p[j][1]-b,e=p[k][0]-a,f=p[k][1]-b;
    const det=2*(c*f-d*e);
    if(Math.abs(det)<1e-12)return null;
    const s=c*c+d*d,t=e*e+f*f;
    const dx=(s*f-d*t)/det,dy=(c*t-s*e)/det;
    return {ids:[i,j,k],x:a+dx,y:b+dy,r:dx*dx+dy*dy};
  }
  let tris=[circle(n,n+1,n+2)];
  for(let k=0;k<n;k++){
    const [a,b]=p[k],edges=new Map(),keep=[];
    for(const tri of tris){
      if((tri.x-a)**2+(tri.y-b)**2>tri.r+1e-12){keep.push(tri);continue;}
      for(let t=0;t<3;t++){
        const i=tri.ids[t],j=tri.ids[(t+1)%3],key=i<j?i+':'+j:j+':'+i;
        if(edges.has(key))edges.delete(key);else edges.set(key,[i,j]);
      }
    }
    for(const [i,j] of edges.values()){
      const next=circle(i,j,k);if(next)keep.push(next);
    }
    tris=keep;
  }
  const faces=tris.filter(t=>t.ids.every(i=>i<n)).map(t=>t.ids);
  return faces.length?{name:'Estudo pelos marcos',points:pts,faces}:null;
}

export function terrainFor(data,controls){
  const model=data.vdc?.model;
  if(model?.surface)return model.surface.frame===refKey(data.mapReference)?model.surface:null;
  return model?.useControls?triangulateControls(controls):null;
}

// Barycentric sampling in an AABB tree. A missing sample is not zero.
export function terrainSampler(surface){
  if(!surface)return ()=>null;
  const {points,faces}=surface;
  function index(rows){
    const b=bounds(rows.flatMap(row=>row));
    if(rows.length<12)return {b,rows};
    const axis=b[2]-b[0]>b[3]-b[1]?0:1;
    rows.sort((p,q)=>p[0][axis]-q[0][axis]);
    const m=rows.length>>1;
    return {b,l:index(rows.slice(0,m)),r:index(rows.slice(m))};
  }
  const tree=index(faces.map(f=>f.map(i=>points[i])));
  function find(node,p){
    const [x,y]=p,[a,b,c,d]=node.b;
    if(x<a||y<b||x>c||y>d)return null;
    if(!node.rows)return find(node.l,p)??find(node.r,p);
    for(const [u,v,w] of node.rows){
      const det=area(u,v,w),k=area(p,v,w)/det,l=area(u,p,w)/det,m=1-k-l;
      if(k>=-1e-8&&l>=-1e-8&&m>=-1e-8)return u[2]*k+v[2]*l+w[2]*m;
    }
    return null;
  }
  return p=>find(tree,p);
}
