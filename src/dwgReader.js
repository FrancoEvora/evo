/*! @node-projects/acad-ts — MIT License

Copyright (c) 2026 Jochen Kühner
Copyright (c) 2021 Albert Domenech

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import {DwgReader} from '@node-projects/acad-ts';
import {validateDwgHeader} from './autodesk.js';
import {DXF_UNITS,INSUNITS} from './dxf.js';
import {point,line,arc,bulgeArc,join,dist} from './cadGeometry.js';
import {collectLabel,matchLabels,linkBlocks} from './dwgLabels.js';
import {readRegion} from './dwgRegion.js';

const normalized=value=>String(value).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const presentation=/^(PERFIL VIARIO|LAYOUT DETALHES|VIEWPORT|SECOES TRANSVERSAIS|DET PAV ASF SECOES|TREES|[0-9]+ COTA|C PGRAFICO|C PTERRENO|C PGREIDE)$/;
const drainage=/\b(DRENAGEM|DREN|PLUVIAL|SDU|H2 DISPOSITIVOS?|BOCAS? DE LOBO|BLS?|GRELHAS?)\b/;

// The arbitrary-axis convention for a negative Z normal reverses local X.
// LINE and 3D polylines already carry world coordinates.
function orientation(e){
 if(e.objectName==='LINE'||(e.objectName==='POLYLINE'&&(e.flags&8)))return 1;
 const n=e.normal;
 if(!n)return 1;
 if(!(Math.abs(n.x)<1e-9&&Math.abs(n.y)<1e-9&&Math.abs(Math.abs(n.z)-1)<1e-9))throw Error('Plano inclinado não suportado.');
 return n.z<0?-1:1;
}

function readPolyline(e,xy,sign){
 if(e.objectName==='POLYLINE'&&(e.flags&(2|4|16|64)))throw Error('Malha ou curva ajustada não suportada.');
 const vertices=[];
 for(const v of e.vertices){
  if(vertices.length>=5000)throw Error('Mais de 5.000 vértices no contorno.');
  const p=xy(v.location);
  if(vertices.length&&dist(p,vertices.at(-1).p)<1e-7){
   // A repeated point may carry the outgoing arc's bulge. Discard only the null span.
   if(Math.abs(vertices.at(-1).bulge)>1)throw Error('Arco com extremos coincidentes.');
   vertices.pop();
  }
  vertices.push({p,bulge:(v.bulge??0)*sign});
 }
 let closed=e.isClosed;
 if(vertices.length>2&&dist(vertices[0].p,vertices.at(-1).p)<1e-7){closed=true;vertices.pop();}
 if(vertices.length<2||(closed&&vertices.length===2&&!vertices.some(v=>v.bulge)))throw Error('Polilinha degenerada.');
 const parts=[];
 let count=1;
 for(let i=0;i<vertices.length-(closed?0:1);i++){
  const {p,bulge}=vertices[i];
  const next=vertices[(i+1)%vertices.length].p;
  // Treat a sagitta below 0.1 micrometre as a line. The circle centre would lose precision.
  const part=bulgeArc(p,next,Math.abs(bulge)*dist(p,next)/2<1e-7?0:bulge);
  count+=part.points.length-1;
  if(count>5000)throw Error('Contorno acima de 5.000 pontos.');
  parts.push(part);
 }
 return {...join(parts,{closed}),closed};
}

function readCurve(e,xy,sign){
 const full=e.objectName==='CIRCLE';
 if(!(e.radius>0))throw Error('Raio inválido.');
 const at=angle=>xy({x:e.center.x+e.radius*Math.cos(angle),y:e.center.y+e.radius*Math.sin(angle)});
 const start=at(full?0:e.startAngle);
 return {...arc(start,full?start:at(e.endAngle),xy(e.center),sign<0,full),closed:full};
}

function blockTransform(e,xy){
 const sx=e.xScale,sy=e.yScale,angle=e.rotation;
 if(![sx,sy,angle].every(Number.isFinite)||!sx||Math.abs(Math.abs(sx)-Math.abs(sy))>1e-9)
  throw Error('Escala não uniforme de bloco.');
 const base=e.block.blockEntity.basePoint;
 const cos=Math.cos(angle),sin=Math.sin(angle);
 return p=>{
  const x=(p.x-base.x)*sx,y=(p.y-base.y)*sy;
  return xy({x:e.insertPoint.x+x*cos-y*sin,y:e.insertPoint.y+x*sin+y*cos});
 };
}

// Use only the projected CRS explicitly attached to model space. A datum or an
// ellipsoid's EPSG alias is not a projected CRS. Do not transform the drawing.
export function drawingReference(doc){
 const model=doc.modelSpace;
 for(const geo of doc.getCadObjects()){
  if(geo.objectName!=='GEODATA'||geo.hostBlock!==model)continue;
  const definition=String(geo.coordinateSystemDefinition||'').trim();
  const xml=definition.match(/<ProjectedCoordinateSystem\s+id=["']([^'"]{1,160})["']/i);
  const wkt=definition.match(/^(?:PROJCS|PROJCRS)\s*\[\s*"([^"]{1,160})"/i);
  return {crs:xml?.[1]||wkt?.[1]||'',horizontalUnit:INSUNITS[geo.horizontalUnits]||''};
 }
 return {crs:'',horizontalUnit:''};
}

class ReadLimit extends Error {}
export function parseDWG(buffer,unitOverride=''){
 const bytes=ArrayBuffer.isView(buffer)?new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength):new Uint8Array(buffer);
 const {header}=validateDwgHeader(bytes,bytes.length);
 const omitted=new Map(),problems=new Map(),warnings=[],labels=[],features=[];
 let scanned=0,vertices=0,errors=0,projected=0;
 const unreadTypes=new Set();
 function omit(type,reason,example){
  omitted.set(type,(omitted.get(type)||0)+1);
  if(reason){
   if(!problems.has(reason))problems.set(reason,{count:0,example});
   problems.get(reason).count++;
  }
 }
 let doc;
 try{
  const source=bytes.byteOffset===0&&bytes.byteLength===bytes.buffer.byteLength?bytes.buffer:bytes.slice().buffer;
  doc=DwgReader.readFromStream(source,(_sender,event)=>{
   const unsupported=event.message.match(/DXF name ([A-Z0-9_]+) .*UnknownEntity/i);
   if(unsupported)omit(unsupported[1]);
   else if(event.notificationType===3){
    errors++;
    const type=event.message.match(/(?:could not read|exception while reading)\s+([A-Z0-9_]+)/i)?.[1];
    if(type)unreadTypes.add(type);
   }
  });
 }catch{throw Error('Não foi possível decodificar o DWG. Confira a versão, integridade e proteção do arquivo.');}
 if(!doc.modelSpace?.entities)throw Error('O DWG não possui espaço de modelo legível.');
 const headerUnit=INSUNITS[doc.header?.insUnits]||'',unit=unitOverride||headerUnit;
 const {crs,horizontalUnit}=drawingReference(doc);
 const result={format:'dwg',header,unit,unitFactor:1,sourceUnit:unit,crs,features,warnings};
 if(crs)warnings.push('Referência declarada no DWG — '+crs+'. Sem reprojeção automática.');
 if(horizontalUnit&&(!headerUnit||horizontalUnit!==unit))warnings.push('GEODATA indica '+DXF_UNITS[horizontalUnit].label+'. Confira a unidade do desenho.');
 if(!unit)return {...result,requiresUnit:true,warnings:['INSUNITS não informa uma unidade reconhecida. Selecione a unidade de desenho.',...warnings]};
 if(!Object.hasOwn(DXF_UNITS,unit))throw Error('Unidade DWG inválida.');
 const factor=DXF_UNITS[unit].factor;

 function emit(feature){
  vertices+=feature.points.length;
  if(vertices>100000||features.length>=20000)throw new ReadLimit('Limite de 20.000 elementos ou 100.000 pontos DWG. Separe o projeto por setor.');
  features.push(feature);
 }
 function read(entities,transform,parentLayer='0',path='',stack=[],parity=1){
  for(const e of entities){
   if(++scanned>100000)throw new ReadLimit('Limite de 100.000 entidades DWG. Confira os blocos ou separe a área de interesse.');
   const layer=e.layer?.name&&e.layer.name!=='0'?e.layer.name:parentLayer;
   const key=normalized(layer);
   const type=e.objectName;
   if(presentation.test(key)){omit('apresentação ('+key+')');continue;}
   if(e.isInvisible){omit('invisíveis');continue;}
   const id=path+e.handle.toString(16).toUpperCase(),name=layer+' · '+id;
   try{
    const orientationX=orientation(e),sign=orientationX*parity;
    const xy=p=>point(transform({x:p.x*orientationX,y:p.y}));
    if(type==='INSERT'){
     const b=e.block;
     if(!b||b.isUnloaded||b.blockEntity.xRefPath||(b.blockFlags&12))throw Error('Referência externa ou bloco ausente. Vincule as referências no desenho de origem.');
     if(b.name.toUpperCase()==='VDDIM_NONE'){omit('VDDIM_NONE');continue;}
     if(stack.includes(b)||stack.length>=8)throw Error('Bloco recursivo ou acima de oito níveis.');
     if(e.rowCount>1||e.columnCount>1)throw Error('Matriz de blocos não suportada.');
     if((drainage.test(key)||/\b(PVS?|POCOS? DE VISITA)\b/.test(key))&&!(/\b(LABEL|LEGENDA|TEXTO|COTA|ANOTACAO)\b/.test(key))){
      // The symbol is one insertion; do not count its decorative primitives.
      const properties={block:b.name};
      if(!path&&Number.isFinite(e.insertPoint.z))properties.elevationMeters=e.insertPoint.z*orientationX*factor;
      const semantic=drainage.test(key)?'drenagem':/\b(ESGOTOS?|SES)\b/.test(key)?'esgoto':'rede';
      emit({id,name:b.name+' · '+id,layer,kind:'structure',semantic,entityType:type,properties,closed:false,
       points:[xy(e.insertPoint)],length:0,distances:[0]});
      continue;
     }
     read(b.entities,blockTransform(e,xy),layer,id+'/',[...stack,b],sign*Math.sign(e.xScale*e.yScale));
     continue;
    }
    if(type==='TEXT'||type==='MTEXT'||type==='MULTILEADER'){
     collectLabel(labels,e,id,key,xy);
     omit(type);
     continue;
    }
    let shape;
    if(type==='LINE')shape=line(xy(e.startPoint),xy(e.endPoint));
    else if(type==='ARC'||type==='CIRCLE')shape=readCurve(e,xy,sign);
    else if(type==='REGION')shape=readRegion(e.acisData,xy,sign);
    else if(type==='LWPOLYLINE'||type==='POLYLINE'){
     shape=readPolyline(e,xy,sign);
     if(type==='POLYLINE'&&(e.flags&8))projected++;
    }else{omit(type);continue;}
    emit({id,name,layer,kind:'drawing',entityType:type,closed:false,...shape});
   }catch(error){
    if(error instanceof ReadLimit)throw error;
    omit(type,error.message,name);
   }
  }
 }
 // Traverse only model-space ownership. Layout legends can repeat the same engineering layers.
 read(doc.modelSpace.entities,p=>[p.x*factor,p.y*factor]);
 if(!features.length)throw Error('Nenhuma geometria DWG compatível no espaço de modelo. Confira referências externas, objetos Civil 3D e a exportação LandXML/DXF.');
 const regions=features.filter(f=>f.entityType==='REGION').length;
 if(regions)warnings.push('Contornos planos lidos em REGION (retas e arcos circulares) — '+regions+'.');
 const count=matchLabels(features,labels);
 if(count)warnings.push(count+' nomes sugeridos por textos do desenho. Confira os vínculos na planta.');
 const {linked,limited}=linkBlocks(features);
 if(linked)warnings.push('Vínculos de quadra sugeridos por contenção em planta — '+linked+' (tolerância de 1 cm). Confira os nomes e o uso indicado.');
 if(limited)warnings.push('Limite de análise espacial atingido. Parte dos contornos ficou sem sugestão de quadra.');
 if(omitted.size)warnings.unshift('Fora da geometria importada — '+[...omitted].slice(0,40).map(([k,v])=>v+' '+k).join(', ')+'.');
 for(const [reason,{count,example}] of [...problems].slice(0,12))warnings.push(reason+' ('+count+' ×, exemplo '+example+').');
 if(errors)warnings.unshift(errors+' falhas de leitura'+(unreadTypes.size?' ('+[...unreadTypes].slice(0,8).join(', ')+')':'')+'. O desenho pode estar incompleto.');
 if(projected)warnings.push(projected+' polilinhas 3D projetadas no plano XY. Comprimentos horizontais.');
 if(headerUnit&&unitOverride&&headerUnit!==unitOverride)warnings.unshift('Unidade DWG alterada de '+DXF_UNITS[headerUnit].label+' para '+DXF_UNITS[unit].label+'. Confira a escala.');
 warnings.push('Leitura local do espaço de modelo em XY. Pranchas, referências externas, proxies e objetos próprios do Civil 3D podem faltar. Confira a origem e a projeção.');
 const special=[...omitted].filter(([type])=>/^(AECC_|REGION$|ACAD_PROXY_ENTITY$)/.test(type));
 const caution=special.length?'Sem geometria direta para '+special.map(([type,n])=>n+' '+type).join(', ')+'. As contagens são parciais. Confira o desenho no Civil 3D e complemente as parcelas com LandXML.':null;
 return {...result,caution,skipped:[...omitted.values()].reduce((a,b)=>a+b,errors)};
}
