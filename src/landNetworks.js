import {line,arc,join,point} from './cadGeometry.js';
import {children,child,descendants,attr,metricFactor} from './landValues.js';

// In a LandXML Pipe (unlike CoordGeom/Curve), Center is a point ON the arc.
// Solve in local coordinates to keep precision when parsing projected coordinates.
function throughPoint(a,mid,b){
 const x=mid[0]-a[0],y=mid[1]-a[1],u=b[0]-a[0],v=b[1]-a[1];
 const det=x*v-y*u, d1=x*x+y*y, d2=u*u+v*v;
 if(Math.abs(det)<=1e-10*Math.sqrt(d1*d2))throw Error('Três pontos não definem a curva do tubo.');
 const center=[a[0]+(v*d1-y*d2)/(2*det),a[1]+(x*d2-u*d1)/(2*det)];
 return join([arc(a,mid,center,det<0),arc(mid,b,center,det<0)]);
}

function readUnits(group,globalUnits){
 const local=children(child(group,'Units'))[0];
 const unit=key=>attr(local,key)||attr(globalUnits,key);
 const linear=metricFactor(unit('linearUnit'));
 if(!linear)throw Error('Unidade linear da rede ausente ou desconhecida. Confira o LandXML.');
 return {linear,unit};
}

const shapes=new Set(['CircStruct','RectStruct','InletStruct','OutletStruct','Connection','CircPipe','ElliPipe','EggPipe','RectPipe','Channel']);
function readProperties(node,{linear,unit},warnings,unitIssues){
 const shape=children(node).find(e=>shapes.has(e.localName));
 const props={};
 if(shape)props.shape=shape.localName;
 for(const key of ['oID','desc','state','material']){
  const value=attr(node,key)||attr(shape,key);
  if(value)props[key]=value;
 }
 const warn=msg=>warnings.push(`${attr(node,'name')}: ${msg}`);
 function convert(dest,key,value,factor,positive=false){
  if(!value)return;
  const n=Number(value)*factor;
  if(!Number.isFinite(n)||(positive&&n<=0)||(key==='thicknessMeters'&&n<0)){warn(`Valor inválido de ${key} ignorado.`);return;}
  dest[key]=n;
 }
 // Civil 3D permits separate units for diameters, widths and heights. With
 // no dimension unit we can show the original value but cannot infer metres.
 for(const dim of ['diameter','width','height']){
  const raw=attr(shape,dim);if(!raw)continue;
  const label=unit(dim+'Unit'),multiplier=metricFactor(label);
  props[dim+'Unit']=label;
  convert(props,dim+'Value',raw,1,true);
  if(multiplier&&props[dim+'Value']!=null)convert(props,dim+'Meters',raw,multiplier,true);
  if(!multiplier)unitIssues.add(dim+'Unit');
 }
 convert(props,'thicknessMeters',attr(shape,'thickness'),linear);
 if(node.localName==='Struct'){
  convert(props,'structureLengthMeters',attr(shape,'length'),linear,true);
  convert(props,'rimElevationMeters',attr(node,'elevRim'),linear);
  convert(props,'sumpElevationMeters',attr(node,'elevSump'),linear);
  const inverts=children(node,'Invert').map(inv=>{
   const entry={refPipe:attr(inv,'refPipe'),flowDir:attr(inv,'flowDir')};
   convert(entry,'elevationMeters',attr(inv,'elev'),linear);
   return entry;
  });
  if(inverts.length)props.inverts=inverts;
 }else{
  convert(props,'declaredLengthMeters',attr(node,'length'),linear,true);
  // Keep the source value without assuming ratio versus percentage.
  convert(props,'slopeRaw',attr(node,'slope'),1);
 }
 return props;
}

function collect(group,tag){
 const nodes=children(group,tag),names=new Set(),duplicates=new Set();
 for(const node of nodes){
  const name=attr(node,'name');
  if(names.has(name))duplicates.add(name);
  names.add(name);
 }
 return {nodes,duplicates};
}

export function readPipeNetworks(root,{units,pt,add,omit,warnings}){
 const networks=descendants(root,'PipeNetwork');
 const semantics=new Map([['storm','drenagem'],['sanitary','esgoto'],['water','agua']]);
 const unitIssues=new Set();
 let count=0,pipeCount=0;
 for(const [index,net] of networks.entries()){
  const network=attr(net,'name')||`Rede ${index+1}`,networkType=attr(net,'pipeNetType');
  const semantic=semantics.get(networkType.toLowerCase())||'rede';
  const locations=new Map();
  const structs=child(net,'Structs'),pipes=child(net,'Pipes');
  if(!child(structs,'Struct')&&!child(pipes,'Pipe')){omit(network,'Rede sem tubos ou estruturas legíveis.');continue;}
  for(const [group,tag,kind] of [[structs,'Struct','structure'],[pipes,'Pipe','pipe']]){
   if(!group)continue;
   const dimensions=readUnits(group,units);
   const {nodes,duplicates}=collect(group,tag);
   for(const [i,node] of nodes.entries()){
    if(++count>5000)throw Error('Exporte até 5.000 tubos e estruturas por arquivo.');
    const name=attr(node,'name');
    let feature;
    try{
     if(!name||duplicates.has(name))throw Error('Nome ausente ou duplicado na mesma rede.');
     const props={network,networkType,...readProperties(node,dimensions,warnings,unitIssues)};
     if(attr(net,'alignmentRef'))props.alignmentRef=attr(net,'alignmentRef');
     let geometry;
     if(kind==='structure'){
      const xy=point(pt(child(node,'Center'),dimensions.linear));
      geometry={points:[xy],distances:[0],length:0};
      locations.set(name,xy);
     }else{
      const refStart=attr(node,'refStart'),refEnd=attr(node,'refEnd');
      const a=locations.get(refStart),b=locations.get(refEnd);
      if(!a||!b)throw Error(`Estrutura de origem ou destino não resolvida (${refStart||'?'} → ${refEnd||'?'}).`);
      if(child(node,'CoordGeom'))throw Error('CoordGeom em Pipe não suportado. Confira o traçado.');
      const center=child(node,'Center');
      geometry=center?throughPoint(a,pt(center,dimensions.linear),b):line(a,b);
      Object.assign(props,{refStart,refEnd,curved:!!center});
      pipeCount++;
     }
     feature={id:`PipeNetwork:${index}:${tag}:${i}:${name}`,name,kind,layer:network,semantic,closed:false,...geometry,properties:props};
    }catch(error){omit(`${network} · ${name||tag}`,error.message);continue;}
    add(feature);
   }
  }
 }
 if(unitIssues.size)warnings.push(`Unidade ausente ou desconhecida em ${[...unitIssues].join(', ')}. Medidas afetadas mantidas sem conversão.`);
 if(pipeCount)warnings.push('O traçado dos tubos usa os centros das estruturas em planta. O comprimento declarado no LandXML é mantido separadamente quando informado. Confira as medidas antes de orçar.');
}
