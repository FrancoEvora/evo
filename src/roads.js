import {nearbyEdgePairs} from './roadSpatialIndex.js';
import {uid, disciplines} from './model.js';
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
function cross(a,b){return a[0]*b[1]-a[1]*b[0];}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]];
const lerp=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
function hits(a,b,c,d){
 const r=sub(b,a),s=sub(d,c),v=sub(c,a),den=cross(r,s);
 if(Math.abs(den)>EPS){const t=cross(v,s)/den,u=cross(v,r)/den;return t>=-EPS&&t<=1+EPS&&u>=-EPS&&u<=1+EPS?[[Math.max(0,Math.min(1,t)),Math.max(0,Math.min(1,u))]]:[];}
 if(Math.abs(cross(v,r))>EPS)return [];
 const rr=r[0]**2+r[1]**2,ss=s[0]**2+s[1]**2;
 const t0=(v[0]*r[0]+v[1]*r[1])/rr,t1=t0+(s[0]*r[0]+s[1]*r[1])/rr;
 if(Math.min(1,Math.max(t0,t1))-Math.max(0,Math.min(t0,t1))>EPS)throw Error('Há eixos parcialmente sobrepostos. Corrija as linhas duplicadas no sistema viário antes de gerar os trechos.');
 const result=[];for(const t of [0,1]){const p=lerp(a,b,t),u=((p[0]-c[0])*s[0]+(p[1]-c[1])*s[1])/ss;if(u>=-EPS&&u<=1+EPS&&distance(p,lerp(c,d,u))<EPS)result.push([t,Math.max(0,Math.min(1,u))]);}return result;
}
function pointAt(road,at){for(let i=0;i<road.lengths.length-1;i++)if(at<=road.lengths[i+1]+EPS)return lerp(road.points[i],road.points[i+1],Math.max(0,Math.min(1,(at-road.lengths[i])/(road.lengths[i+1]-road.lengths[i]))));return road.points.at(-1);}
function sliceLine(road,start,end){return cleanLine([pointAt(road,start),...road.points.filter((_,i)=>road.lengths[i]>start+EPS&&road.lengths[i]<end-EPS),pointAt(road,end)]);}
export function generateSections(data,{discipline='Drenagem',maxLength=0}={}){
 if(!disciplines.includes(discipline))throw Error('Selecione uma disciplina válida.');
 const mpu=data.mapReference?.metersPerUnit;
 if(!Number.isFinite(maxLength)||maxLength<0)throw Error('Comprimento máximo inválido.');
 if(maxLength>0&&!(mpu>0))throw Error('Importe eixos com unidade em metros ou coordenadas geográficas para dividir por comprimento.');
 if(maxLength>0&&maxLength<1)throw Error('Use comprimento máximo de pelo menos 1 metro.');
 const seen=new Set();let duplicates=0;
 const roads=projectRoads(data).map(r=>({...r,points:cleanLine(r.points)})).filter(r=>{const k=`${r.level||0}|${geometryKey(r.points)}`;if(seen.has(k)){duplicates++;return false;}seen.add(k);return true;}).map(r=>{let lengths=[0];if(r.chainageMeters&&mpu>0){if(r.chainageMeters.length!==r.points.length||r.chainageMeters[0]!==0||r.chainageMeters.some((v,i)=>!Number.isFinite(v)||(i>0&&v<=r.chainageMeters[i-1])))throw Error('Distâncias do eixo inválidas. Reimporte a base.');lengths=r.chainageMeters.map(d=>d/mpu);}else for(let i=1;i<r.points.length;i++)lengths.push(lengths.at(-1)+distance(r.points[i-1],r.points[i]));return {...r,lengths,cuts:[0,lengths.at(-1)]};});
 if(!roads.length)throw Error('Não há eixos viários disponíveis para gerar trechos.');
 const edges=roads.flatMap((r,ri)=>r.points.slice(1).map((b,i)=>({ri,i,a:r.points[i],b})));
 if(edges.length>100000)throw Error('Esta base excede 100.000 segmentos. Separe a obra em projetos por setor.');
 let comparisons=0;
 for(const [i,j] of nearbyEdgePairs(edges)){
  if(++comparisons>2000000)throw Error('Há muitos segmentos concentrados ou sobrepostos. Confira se somente as camadas de eixos viários foram selecionadas.');
  const a=edges[i],b=edges[j];if((roads[a.ri].level||0)!==(roads[b.ri].level||0))continue;
  if(a.ri===b.ri&&(Math.abs(a.i-b.i)===1||(a.i===0&&b.i===roads[a.ri].points.length-2&&distance(a.a,b.b)<EPS)))continue;
  if(Math.max(a.a[0],a.b[0])+EPS<Math.min(b.a[0],b.b[0])||Math.max(b.a[0],b.b[0])+EPS<Math.min(a.a[0],a.b[0])||Math.max(a.a[1],a.b[1])+EPS<Math.min(b.a[1],b.b[1])||Math.max(b.a[1],b.b[1])+EPS<Math.min(a.a[1],a.b[1]))continue;
  for(const [t,u] of hits(a.a,a.b,b.a,b.b)){roads[a.ri].cuts.push(roads[a.ri].lengths[a.i]+t*(roads[a.ri].lengths[a.i+1]-roads[a.ri].lengths[a.i]));roads[b.ri].cuts.push(roads[b.ri].lengths[b.i]+u*(roads[b.ri].lengths[b.i+1]-roads[b.ri].lengths[b.i]));}
 }
 const existing=new Set(data.sections.filter(s=>s.discipline===discipline).flatMap(s=>[s.generationKey,s.points?.length>1?`${s.level||0}|${geometryKey(s.points)}`:null]).filter(Boolean));
 let candidates=[],skipped=0,count=0;
 for(const road of roads){const cuts=road.cuts.sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>EPS);let seq=0;
  for(let k=1;k<cuts.length;k++){const start=cuts[k-1],end=cuts[k];const parts=maxLength>0?Math.ceil((end-start)*mpu/maxLength-1e-9):1;
   if(parts>1000||count+parts>1000)throw Error('A geração excede 1.000 trechos. Aumente o comprimento máximo ou reduza a área importada.');
   for(let p=0;p<parts;p++){count++;seq++;const points=sliceLine(road,start+(end-start)*p/parts,start+(end-start)*(p+1)/parts),key=`${road.level||0}|${geometryKey(points)}`;
    const interval=[start+(end-start)*p/parts,start+(end-start)*(p+1)/parts];
    const overlap=data.sections.some(s=>s.discipline===discipline&&s.roadId===road.id&&s.generationInterval&&Math.min(interval[1],s.generationInterval[1])-Math.max(interval[0],s.generationInterval[0])>EPS);
    if(existing.has(key)||overlap){skipped++;continue;}existing.add(key);
    candidates.push({key,generationInterval:interval,roadId:road.id,street:road.name,name:`${road.name} • trecho ${String(seq).padStart(2,'0')}`,discipline,points,level:road.level||0,lengthMeters:mpu>0?(interval[1]-interval[0])*mpu:null,source:road.source,chainageStartMeters:mpu>0?interval[0]*mpu:null,chainageEndMeters:mpu>0?interval[1]*mpu:null});
   }
  }
 }
 return {candidates,skipped,duplicates};
}
export function applyGenerated(data,candidates){
 if(!candidates.length)throw Error('Selecione ao menos um trecho.');
 const keys=new Set(data.sections.map(s=>`${s.discipline}|${s.generationKey|| (s.points.length>1?`${s.level||0}|${geometryKey(s.points)}`:'')}`));
 const sections=candidates.filter(c=>!keys.has(`${c.discipline}|${c.key}`)).map(c=>({id:uid(),name:c.name,street:c.street,discipline:c.discipline,points:c.points,roadId:c.roadId,level:c.level,generationKey:c.key,generationInterval:c.generationInterval,origin:'automatic',lengthMeters:c.lengthMeters,source:c.source,chainageStartMeters:c.chainageStartMeters,chainageEndMeters:c.chainageEndMeters,target:1,unit:'un',needsQuantityReview:true,responsible:'A definir',deadline:'',blocked:false,notes:'Gerado a partir do sistema viário. Conferir traçado e quantitativo do serviço antes de registrar execução.'}));
 if(!sections.length)throw Error('Esses trechos já foram criados.');
 if(data.sections.length+sections.length>1000)throw Error('Limite de 1.000 trechos por projeto.');
 return {...data,roads:projectRoads(data),sections:[...data.sections,...sections]};
}
export function updateSectionGeometry(data,id,points){
 const line=cleanLine(points),section=data.sections.find(s=>s.id===id);if(!section)throw Error('Trecho não encontrado.');
 const mpu=data.mapReference?.metersPerUnit;
 return {...data,sections:data.sections.map(s=>s.id===id?{...s,points:line,lengthMeters:mpu>0?lineLength(line)*mpu:null,geometryEdited:true}:s)};
}
