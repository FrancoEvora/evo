import {DOMParser} from '@xmldom/xmldom';
import {line,arc,join,clothoid,dist} from './cadGeometry.js';
const children=(n,name)=>Array.from(n?.childNodes||[]).filter(c=>c.nodeType===1&&(!name||c.localName===name));
const child=(n,name)=>children(n,name)[0];
const descendants=(n,name)=>Array.from(n.getElementsByTagName('*')).filter(c=>c.localName===name);
const attr=(n,name)=>n?.getAttribute(name)||'';
const number=(v,label)=>{if(!String(v).trim()||!Number.isFinite(Number(v)))throw Error(`${label} inválido.`);return Number(v);};
export function parseLandXML(text){
 if(text.length>10*1024*1024)throw Error('Limite de 10 MB por arquivo.');
 if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('Declarações DTD e entidades externas não são aceitas.');
 let doc;try{doc=new DOMParser({onError:(level,message)=>{throw Error(message);}}).parseFromString(text,'application/xml');}catch{throw Error('XML malformado. Exporte novamente pelo Civil 3D.');}
 const root=doc.documentElement;if(root.localName!=='LandXML')throw Error('Este XML não é LandXML. Use Exportar para LandXML no Civil 3D.');
 const units=children(child(root,'Units'))[0],unit=attr(units,'linearUnit');
 const factors={meter:1,millimeter:.001,centimeter:.01,kilometer:1000,foot:.3048,USSurveyFoot:1200/3937,inch:.0254};
 const factor=factors[unit];if(!factor)throw Error(`Unidade linear LandXML ausente ou não suportada: ${unit||'não informada'}. Exporte em metros.`);
 const refs=new Map();for(const c of descendants(root,'CgPoint')){const name=attr(c,'name');if(name){if(refs.has(name))throw Error(`Ponto COGO duplicado: ${name}`);refs.set(name,c);}}
 function pt(n,seen=new Set()){
  if(!n)throw Error('Ponto geométrico ausente.');const ref=attr(n,'pntRef');
  if(ref){if(seen.has(ref)||!refs.has(ref))throw Error(`Referência COGO não resolvida: ${ref}`);return pt(refs.get(ref),new Set([...seen,ref]));}
  const values=(n.textContent||'').trim().split(/\s+/).map(v=>number(v,'Coordenada'));
  if(values.length<2||values.length>3)throw Error('Coordenada LandXML deve conter Norte, Este e cota opcional.');
  return [values[1]*factor,values[0]*factor];
 }
 function geom(owner,closed=false){
  const cg=child(owner,'CoordGeom');if(!cg)throw Error('CoordGeom não encontrado.');
  const parts=children(cg).map(g=>{
   const a=pt(child(g,'Start')),b=pt(child(g,'End'));let part;
   if(g.localName==='Line')part=line(a,b);
   else if(g.localName==='Curve'){
    const rot=attr(g,'rot');if(!['cw','ccw'].includes(rot))throw Error('Sentido da curva ausente.');
    part=arc(a,b,pt(child(g,'Center')),rot==='cw',dist(a,b)<1e-7);
    if(attr(g,'radius')&&Math.abs(number(attr(g,'radius'),'Raio')*factor-dist(a,pt(child(g,'Center'))))>.02)throw Error('Raio declarado não confere com a curva.');
   }else if(g.localName==='Spiral'){
    if(attr(g,'spiType').toLowerCase()!=='clothoid')throw Error(`Espiral ${attr(g,'spiType')||'sem tipo'} não suportada; alinhamento inteiro excluído.`);
    const radius=name=>/^inf(inity)?$/i.test(attr(g,name))?Infinity:number(attr(g,name),'Raio')*factor;
    const rot=attr(g,'rot');if(!['cw','ccw'].includes(rot))throw Error('Sentido da espiral ausente.');
    part=clothoid(a,b,number(attr(g,'length'),'Comprimento')*factor,radius('radiusStart'),radius('radiusEnd'),rot==='cw');
   }else throw Error(`Elemento ${g.localName} não suportado; geometria inteira excluída.`);
   if(attr(g,'length')&&Math.abs(number(attr(g,'length'),'Comprimento')*factor-part.length)>Math.max(.02,part.length*1e-5))throw Error('Comprimento declarado não confere com a geometria.');
   return part;
  });return join(parts,{closed});
 }
 const features=[],warnings=[];let skipped=0,totalVertices=0;
 for(const [tag,kind] of [['Alignment','alignment'],['Parcel','parcel']]){
  const elements=descendants(root,tag);if(elements.length>3000)throw Error('Exporte até 3.000 elementos por arquivo.');
  elements.forEach((node,index)=>{const name=attr(node,'name')||`${tag} ${index+1}`;
   try{const shape=geom(node,kind==='parcel');
    if(attr(node,'length')&&kind==='alignment'&&Math.abs(number(attr(node,'length'),'Comprimento')*factor-shape.length)>Math.max(.02,shape.length*1e-5))throw Error('Comprimento total do alinhamento não confere.');
    const station=attr(node,'staStart')?number(attr(node,'staStart'),'Estaca inicial')*factor:null;
    const equations=children(node,'StaEquation').map(e=>Object.fromEntries(Array.from(e.attributes).map(a=>[a.name,a.value])));
    if(equations.length)warnings.push(`${name}: equações de estaqueamento preservadas na origem; os intervalos exibidos usam distância desde o início do eixo.`);
    totalVertices+=shape.points.length;if(totalVertices>50000)throw Error('LIMIT');
    features.push({id:`${tag}:${index}:${name}`,name,kind,layer:tag,closed:kind==='parcel',...shape,stationStart:station,stationEquations:equations});
   }catch(e){if(e.message==='LIMIT')throw Error('Limite de 50.000 vértices. Exporte uma área menor.');skipped++;warnings.push(`${name}: ${e.message}`);}
  });
 }
 const omitted=['Surface','PipeNetwork','Profile','PlanFeature'].map(tag=>[tag,descendants(root,tag).length]).filter(([,n])=>n);
 if(omitted.length)warnings.push(`Não representados nesta versão: ${omitted.map(([tag,n])=>`${n} ${tag}`).join(', ')}. O arquivo original será preservado.`);
 if(!features.length)throw Error('Nenhum alinhamento ou lote compatível encontrado. '+warnings.slice(0,3).join(' '));
 const cs=child(root,'CoordinateSystem');const crs=attr(cs,'epsgCode')?`EPSG:${attr(cs,'epsgCode')}`:attr(cs,'ogcWktCode')||attr(cs,'name')||'';
 return {format:'landxml',features,warnings,skipped,unit,unitFactor:1,sourceUnit:unit,crs};
}
