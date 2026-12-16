import DxfParser from 'dxf-parser';
import {line,arc,bulgeArc,join,dist} from './cadGeometry.js';
export const DXF_UNITS={meters:{label:'Metros',factor:1},millimeters:{label:'Milímetros',factor:.001},centimeters:{label:'Centímetros',factor:.01},feet:{label:'Pés internacionais',factor:.3048},surveyFeet:{label:'Pés de levantamento EUA',factor:1200/3937},inches:{label:'Polegadas',factor:.0254},kilometers:{label:'Quilômetros',factor:1000}};
export const INSUNITS={1:'inches',2:'feet',4:'millimeters',5:'centimeters',6:'meters',7:'kilometers',21:'surveyFeet'};
export function parseDXF(text,unitOverride=''){
 if(text.length>10*1024*1024)throw Error('Limite de 10 MB por arquivo.');
 if(text.includes('\0')||text.startsWith('AutoCAD Binary DXF'))throw Error('DXF binário não suportado. Exporte DXF ASCII (texto).');
 const lines=text.replace(/^\uFEFF/,'').trimEnd().split(/\r\n|\r|\n/);
 if(lines.length%2||lines.at(-2)?.trim()!=='0'||lines.at(-1)?.trim()!=='EOF')throw Error('DXF incompleto: falta o encerramento EOF. Exporte novamente.');
 if(lines.length>800000)throw Error('DXF excede o limite desta versão. Exporte somente a área de interesse.');
 let dxf;try{dxf=new DxfParser().parseSync(text.replace(/^\uFEFF/,''));}catch{throw Error('DXF inválido ou não suportado. Use exportação ASCII com entidades básicas.');}
 const headerUnit=INSUNITS[dxf.header?.$INSUNITS]||'',unit=unitOverride||headerUnit;
 if(!unit)return {format:'dxf',features:[],warnings:['O DXF não informa uma unidade reconhecida. Selecione a unidade usada no desenho.'],requiresUnit:true,unit:'',crs:''};
 if(!DXF_UNITS[unit])throw Error('Unidade DXF inválida.');const factor=DXF_UNITS[unit].factor;
 const features=[],warnings=[],omitted={};let count=0,vertices=0;
 const omit=(type,detail='')=>{omitted[type]=(omitted[type]||0)+1;if(detail&&warnings.length<100)warnings.push(detail);};
 const p=v=>[v.x*factor,v.y*factor];
 const identity=p=>p;
 function read(entities,transform=identity,multiplier=1,parentLayer='',path='',stack=[]){
  for(let index=0;index<entities.length;index++){
   if(++count>20000)throw Error('Limite de 20.000 entidades DXF.');const e=entities[index];
   if(e.inPaperSpace||e.paperSpace){omit('PaperSpace');continue;}
   const layer=e.layer&&e.layer!=='0'?e.layer:(parentLayer||'0'),id=`${path}${e.handle||index}`,name=`${layer} · ${e.handle||index+1}`;
   try{
    const ex=e.extrusionDirection||{x:e.extrusionDirectionX||0,y:e.extrusionDirectionY||0,z:e.extrusionDirectionZ??1};
    if(Math.abs(ex.x||0)>1e-9||Math.abs(ex.y||0)>1e-9||Math.abs((ex.z??1)-1)>1e-9)throw Error('Plano de extrusão diferente de XY não suportado.');
    if(e.type==='INSERT'){
     const block=dxf.blocks?.[e.name];if(!block||block.xrefPath)throw Error('Bloco ou referência externa ausente.');
     if(stack.includes(e.name)||stack.length>=8)throw Error('Referência de bloco cíclica ou muito profunda.');
     const sx=e.xScale??1,sy=e.yScale??1;if(!Number.isFinite(sx)||!Number.isFinite(sy)||!sx||Math.abs(sx-sy)>1e-9)throw Error('Bloco com escala não uniforme/espelhamento não suportado.');
     if((e.rowCount||1)!==1||(e.columnCount||1)!==1)throw Error('Matriz de blocos não suportada; exporte entidades básicas.');
     const angle=(e.rotation||0)*Math.PI/180,base=p(block.position||{x:0,y:0}),position=p(e.position);
     const next=q=>{const x=(q[0]-base[0])*sx,y=(q[1]-base[1])*sy;return transform([position[0]+x*Math.cos(angle)-y*Math.sin(angle),position[1]+x*Math.sin(angle)+y*Math.cos(angle)]);};
     read(block.entities||[],next,multiplier*Math.abs(sx),layer,id+'/',[...stack,e.name]);continue;
    }
    let shape,closed=false;
    if(e.type==='LINE')shape=line(p(e.vertices[0]),p(e.vertices[1]));
    else if(['LWPOLYLINE','POLYLINE'].includes(e.type)){
     if(e.is3dPolygonMesh||e.isPolyfaceMesh||e.includesCurveFitVertices||e.includesSplineFitVertices)throw Error('Malha ou polilinha ajustada não suportada.');
     const vs=[...(e.vertices||[])];if(vs.length<2||vs.length>5000)throw Error('Número de vértices inválido.');closed=!!e.shape;if(dist(p(vs[0]),p(vs.at(-1)))<1e-7){closed=true;vs.pop();}if(vs.length<2)throw Error('Polilinha degenerada.');
     const parts=[];for(let i=0;i<vs.length-(closed?0:1);i++)parts.push(bulgeArc(p(vs[i]),p(vs[(i+1)%vs.length]),vs[i].bulge||0));shape=join(parts,{closed});
     if(e.is3dPolyline)omit('Cotas de polilinha 3D (usada apenas a projeção XY)');
    }else if(e.type==='ARC'||e.type==='CIRCLE'){
     if(!(e.radius>0))throw Error('Raio inválido.');const center=p(e.center),r=e.radius*factor,start=e.startAngle||0,end=e.endAngle??2*Math.PI;
     const a=[center[0]+r*Math.cos(start),center[1]+r*Math.sin(start)],b=[center[0]+r*Math.cos(end),center[1]+r*Math.sin(end)];closed=e.type==='CIRCLE';shape=arc(a,closed?a:b,center,false,closed);
    }else{omit(e.type||'Entidade desconhecida');continue;}
    const points=shape.points.map(transform);vertices+=points.length;if(vertices>50000)throw Error('LIMIT');
    features.push({id,name,layer,kind:'drawing',closed,points,distances:shape.distances.map(n=>n*multiplier),length:shape.length*multiplier,entityType:e.type});
   }catch(error){if(error.message==='LIMIT')throw Error('Limite de 50.000 vértices. Exporte uma área menor.');omit(e.type,`${name}: ${error.message}`);}
  }
 }
 read(dxf.entities||[]);
 // The parser omits unknown entity classes: count those directly from ENTITIES.
 let section='',inEntities=false;const supported=new Set(['LINE','LWPOLYLINE','POLYLINE','VERTEX','SEQEND','ARC','CIRCLE','INSERT','ENDSEC']);
 const rawUnsupported={};for(let i=0;i<lines.length;i+=2){const code=lines[i].trim(),value=lines[i+1].trim();if(code==='2'&&section==='SECTION'){inEntities=value==='ENTITIES';section='';}if(code==='0'&&value==='SECTION')section='SECTION';if(code==='0'&&value==='ENDSEC')inEntities=false;if(inEntities&&code==='0'&&!supported.has(value))rawUnsupported[value]=(rawUnsupported[value]||0)+1;}
 for(const [type,n] of Object.entries(rawUnsupported))omitted[type]=Math.max(omitted[type]||0,n);
 if(Object.keys(omitted).length)warnings.unshift('Não representados / ressalvas: '+Object.entries(omitted).map(([t,n])=>`${n} ${t}`).join(', ')+'.');
 if(headerUnit&&unitOverride&&headerUnit!==unitOverride)warnings.unshift(`Unidade do cabeçalho (${DXF_UNITS[headerUnit].label}) substituída por ${DXF_UNITS[unitOverride].label}. Confira a escala.`);
 if(!features.length)throw Error('Nenhuma linha, polilinha ou curva compatível. '+warnings.slice(0,3).join(' '));
 return {format:'dxf',features,warnings,skipped:Object.values(omitted).reduce((a,b)=>a+b,0),unit,unitFactor:1,sourceUnit:unit,crs:''};
}
