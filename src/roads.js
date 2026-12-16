const EPS = 1e-7;
export const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
export function cleanLine(points){
 if(!Array.isArray(points)||points.length>5000||points.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!Number.isFinite(n))))throw Error('Traçado inválido. Use coordenadas finitas e até 5.000 pontos.');
 const line=[];for(const p of points)if(!line.length||distance(p,line.at(-1))>EPS)line.push([...p]);
 if(line.length<2)throw Error('Marque pelo menos dois pontos distintos.');return line;
}
export const lineLength = points => points.slice(1).reduce((sum,p,i)=>sum+distance(p,points[i]),0);
export function geometryKey(points){
 const p=cleanLine(points);let simple=[p[0]];
 for(let i=1;i<p.length-1;i++){const a=simple.at(-1),b=p[i],c=p[i+1];const cross=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]);const dot=(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1]);if(Math.abs(cross)>EPS||dot<0)simple.push(b);}
 simple.push(p.at(-1));const encode=q=>q.map(v=>v.map(n=>n.toFixed(5)).join(',')).join(';');return [encode(simple),encode(simple.slice().reverse())].sort()[0];
}
export const demoRoads = () => [
 ['via-ipes','Alameda dos Ipês',[[145,220],[900,220]]],
 ['via-acacias','Rua das Acácias',[[900,220],[900,600]]],
 ['via-jacarandas','Rua dos Jacarandás',[[145,600],[900,600]]],
 ['via-oeste','Alameda Oeste',[[145,220],[145,700]]],
 ['via-central','Alameda Central',[[500,220],[500,600]]],
 ['via-travessa','Travessa do Bosque',[[145,410],[500,410]]]
].map(([id,name,points])=>({id,name,points,level:0}));
export const projectRoads = d => d.roads?.length?d.roads:(d.demo?demoRoads():[]);

export function updateSectionGeometry(data,id,points){
 const line=cleanLine(points),section=data.sections.find(s=>s.id===id);if(!section)throw Error('Trecho não encontrado.');
 const mpu=data.mapReference?.metersPerUnit;
 return {...data,sections:data.sections.map(s=>s.id===id?{...s,points:line,lengthMeters:mpu>0?lineLength(line)*mpu:null,geometryEdited:true}:s)};
}
