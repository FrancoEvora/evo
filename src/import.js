import {uid} from './model.js';
import {cleanLine} from './roads.js';
export function importGeoJSON(raw,{coordinateMode='unscaled',reference=null}={}){
 if(raw?.type!=='FeatureCollection'||!Array.isArray(raw.features)||raw.features.length>3000)throw Error('Envie um GeoJSON FeatureCollection com até 3.000 elementos.');
 if(!['unscaled','meters','geographic'].includes(coordinateMode))throw Error('Referência espacial inválida.');
 let all=[],features=[],ignored=0;
 for(const f of raw.features){
  if(!f.geometry){ignored++;continue;}const {type,coordinates}=f.geometry;
  if(!['LineString','MultiLineString','Polygon'].includes(type)){ignored++;continue;}
  if(type==='Polygon'&&(!Array.isArray(coordinates)||coordinates.length!==1))throw Error('Polígonos com anéis internos devem ser preparados separadamente.');
  const parts=type==='MultiLineString'?coordinates:type==='Polygon'?[coordinates?.[0]]:[coordinates];
  if(!Array.isArray(parts))throw Error('O arquivo contém coordenadas inválidas.');
  for(const pts of parts){
   if(!Array.isArray(pts)||pts.length<(type==='Polygon'?4:2)||pts.some(p=>!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||!Number.isFinite(p[1])))throw Error('O arquivo contém coordenadas inválidas.');
   if(type==='Polygon'&&(pts[0][0]!==pts.at(-1)[0]||pts[0][1]!==pts.at(-1)[1]))throw Error('O polígono precisa estar fechado.');
   if(all.length+pts.length>50000)throw Error('Simplifique a geometria para até 50.000 vértices.');
   all.push(...pts);features.push({type:type==='Polygon'?'Polygon':'LineString',pts:pts.map(p=>p.slice(0,2)),props:f.properties||{}});
  }
 }
 if(!all.length)throw Error('Não há polígonos ou linhas compatíveis neste arquivo.');
 const xs=all.map(p=>p[0]),ys=all.map(p=>p[1]),minX=Math.min(...xs),minY=Math.min(...ys),maxX=Math.max(...xs),maxY=Math.max(...ys);
 if(coordinateMode==='geographic'&&(minX< -180||maxX>180||minY< -85||maxY>85||maxX-minX>1||maxY-minY>1))throw Error('Use longitude/latitude de uma área local (até 1 grau e latitude até 85°), ou exporte coordenadas projetadas em metros.');
 if(reference&&reference.coordinateMode!==coordinateMode)throw Error('Use a mesma referência espacial da base já importada.');
 const ratio=coordinateMode==='geographic'?Math.cos(((minY+maxY)/2)*Math.PI/180):1;
 const scale=Math.min(1080/((maxX-minX)*ratio||1),680/(maxY-minY||1));
 const mapReference=reference||{coordinateMode,minX,minY,ratio,scale,metersPerUnit:coordinateMode==='meters'?1/scale:coordinateMode==='geographic'?111195.08/scale:null};
 const transform=p=>[60+(p[0]-mapReference.minX)*mapReference.ratio*mapReference.scale,740-(p[1]-mapReference.minY)*mapReference.scale];
 const lots=[],sections=[],roads=[];
 for(const f of features){const p=f.props,points=f.pts.map(transform);
  if(points.some(p=>Math.abs(p[0])>1e5||Math.abs(p[1])>1e5))throw Error('Geometria distante da base atual. Confira o sistema de coordenadas e a zona de projeção.');
  if(f.type==='Polygon')lots.push({id:uid(),label:String(p.name||p.nome||p.lote||lots.length+1),area:Number(p.area)>0?Number(p.area):null,points});
  else{const line=cleanLine(points),name=String(p.rua||p.name||p.nome||`Via ${roads.length+1}`),level=Number(p.nivel??p.layer??0);
   if(!Number.isInteger(level)||Math.abs(level)>20)throw Error('O nível da via deve ser um inteiro entre -20 e 20.');
   roads.push({id:uid(),name,points:line,level});
   sections.push({id:uid(),name:String(p.name||p.nome||`Trecho ${sections.length+1}`),street:String(p.rua||'A classificar'),discipline:['Drenagem','Pavimentação','Energia','Terraplenagem','Paisagismo'].includes(p.disciplina)?p.disciplina:'Drenagem',target:Number(p.quantidade)>0?Number(p.quantidade):1,unit:p.unidade||'un',points:line,responsible:'A definir',deadline:'',blocked:false,notes:'Geometria importada. Conferir disciplina, quantidade, unidade e referência espacial.'});
  }
 }
 return {lots,sections,roads,mapReference,ignored,extent:[minX,minY,maxX,maxY],note:'Confira os quantitativos e a referência espacial antes de utilizar o projeto para medições.'};
}
