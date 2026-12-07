// Geometry in metres, Easting/X first. Curves are sampled for the plan, while
// cumulative distances retain their analytical (or integrated spiral) length.
export const CAD_TOLERANCE = 0.01;
export const dist = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export function point(p){if(!Array.isArray(p)||p.length<2||p.some(n=>!Number.isFinite(n))||p.some(n=>Math.abs(n)>1e9))throw Error('Coordenada inválida.');return p.slice(0,2);}
export function line(a,b){a=point(a);b=point(b);const length=dist(a,b);if(length<1e-7)throw Error('Segmento sem comprimento.');return {points:[a,b],distances:[0,length],length};}
export function arc(a,b,center,clockwise=false,fullCircle=false){
 a=point(a);b=point(b);center=point(center);const r=dist(a,center);
 if(r<1e-6||Math.abs(dist(b,center)-r)>Math.max(.005,r*1e-6))throw Error('Raio da curva incompatível com os pontos.');
 const start=Math.atan2(a[1]-center[1],a[0]-center[0]),end=Math.atan2(b[1]-center[1],b[0]-center[0]),tau=2*Math.PI;
 let angle=clockwise?-((start-end+tau)%tau):(end-start+tau)%tau;
 if(fullCircle)angle=clockwise?-tau:tau;
 if(Math.abs(angle)<1e-9)throw Error('Curva sem desenvolvimento.');
 const step=Math.min(Math.PI/18,2*Math.acos(Math.max(-1,1-CAD_TOLERANCE/r)));
 const n=Math.ceil(Math.abs(angle)/step);if(!Number.isFinite(n)||n>5000)throw Error('Curva excede o limite de discretização.');
 const length=Math.abs(angle)*r,points=[],distances=[];
 for(let i=0;i<=n;i++){const t=start+angle*i/n;points.push(i===0?a:i===n?b:[center[0]+r*Math.cos(t),center[1]+r*Math.sin(t)]);distances.push(length*i/n);}
 return {points,distances,length};
}
export function bulgeArc(a,b,bulge){
 if(!bulge)return line(a,b);if(!Number.isFinite(bulge))throw Error('Curvatura inválida.');
 const chord=dist(a,b);if(chord<1e-7)throw Error('Curva degenerada.');
 const offset=chord*(1-bulge*bulge)/(4*bulge),mid=[(a[0]+b[0])/2,(a[1]+b[1])/2];
 const center=[mid[0]-(b[1]-a[1])*offset/chord,mid[1]+(b[0]-a[0])*offset/chord];
 return arc(a,b,center,bulge<0);
}
export function join(parts,{closed=false}={}){
 const points=[],distances=[];let length=0;
 for(const part of parts){if(points.length&&dist(points.at(-1),part.points[0])>.005)throw Error('Geometria descontínua: confira os encontros no Civil 3D.');
  const first=points.length?1:0;points.push(...part.points.slice(first));distances.push(...part.distances.slice(first).map(d=>d+length));length+=part.length;
 }
 if(points.length<2||points.length>5000)throw Error('Geometria vazia ou acima de 5.000 pontos.');
 if(closed){if(dist(points[0],points.at(-1))>.005)throw Error('Contorno do lote não está fechado.');points[points.length-1]=[...points[0]];}
 return {points,distances,length};
}
export function clothoid(a,b,length,rStart,rEnd,clockwise){
 a=point(a);b=point(b);if(!(length>0)||!(rStart>0)||!(rEnd>0))throw Error('Parâmetros da espiral inválidos.');
 const sign=clockwise?-1:1,k0=sign/rStart,k1=sign/rEnd;
 if(Math.abs((k0+k1)*length/2)>Math.PI)throw Error('Espiral com giro superior a 180° não suportada.');
 const n=Math.max(4,Math.ceil(length/2),Math.ceil(length*Math.max(Math.abs(k0),Math.abs(k1))/.02));
 if(n>5000)throw Error('Espiral excede o limite de discretização.');
 const angle=s=>k0*s+(k1-k0)*s*s/(2*length),points=[[0,0]],distances=[0],h=length/n;
 for(let i=1;i<=n;i++){const t=(i-1)*h,u=i*h,m=(t+u)/2,p=points.at(-1);points.push([p[0]+h/6*(Math.cos(angle(t))+4*Math.cos(angle(m))+Math.cos(angle(u))),p[1]+h/6*(Math.sin(angle(t))+4*Math.sin(angle(m))+Math.sin(angle(u)))]);distances.push(u);}
 const end=points.at(-1),chord=dist(a,b);
 if(Math.abs(Math.hypot(...end)-chord)>.02)throw Error('Espiral inconsistente: comprimento, raios e extremos não conferem (tolerância 2 cm).');
 const rotation=Math.atan2(b[1]-a[1],b[0]-a[0])-Math.atan2(end[1],end[0]);
 const result=points.map(p=>[a[0]+p[0]*Math.cos(rotation)-p[1]*Math.sin(rotation),a[1]+p[0]*Math.sin(rotation)+p[1]*Math.cos(rotation)]);result[0]=a;result[result.length-1]=b;
 return {points:result,distances,length};
}
