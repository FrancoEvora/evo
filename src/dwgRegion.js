import {arc,dist,join,line} from './cadGeometry.js';

// Restricted SAB decoder for flat REGION boundaries. A record is addressed by
// its index, not by its position in a byte search. Reject other layouts as a
// whole, especially multiple loops, transformations and unsupported curves.
// Fields are r=record reference, i=integer, d=double, s=string, b=boolean,
// p=point and v=vector. A layout change must not shift the addresses we read.
const layouts={
 asmheader:'ris',body:'rirrrr',lump:'rirrrr',shell:'rirrrrrr',face:'rirrrrrrbbb',
 loop:'rirrrr','plane-surface':'rirpvvbbbbb',coedge:'rirrrrrbrir',
 edge:'rirrdrdrrbs',vertex:'rirrir',point:'rirp',
 'straight-curve':'rirpvbdbd','ellipse-curve':'rirpvvdbdbd'
};
const check=(ok,reason='Estrutura binária da REGION não suportada.')=>{if(!ok)throw Error(reason);};
function records(data){
 check(data instanceof Uint8Array&&data.length>31&&data.length<=2_000_000);
 const view=new DataView(data.buffer,data.byteOffset,data.byteLength),decoder=new TextDecoder('ascii');
 let i=0;
 function string(size){
  check(i+size<=data.length);
  const start=i;i+=size;
  return decoder.decode(data.subarray(start,i));
 }
 function real(){
  check(i+8<=data.length);
  const value=view.getFloat64(i,true);i+=8;
  check(Number.isFinite(value));
  return value;
 }
 const signature=string(15);
 check(signature==='ASM BinaryFile4'||signature==='ACIS BinaryFile');
 // Four little-endian header integers, three strings and three doubles.
 // Vertices already use the host drawing's coordinates and INSUNITS.
 i+=16;
 for(let j=0;j<3;j++){check(data[i++]===7);string(data[i++]);}
 for(let j=0;j<3;j++){check(data[i++]===6);real();}
 const result=[];
 while(i<data.length){
  const names=[];
  while(data[i]===14){check(names.length<8);i++;names.push(string(data[i++]));}
  check(data[i++]===13);names.push(string(data[i++]));
  const type=names.join('-');
  if(type==='End-of-ASM-data'||type==='End-of-ACIS-data'){
   check(i===data.length);
   return result;
  }
  check(result.length<40000);
  const fields=[];
  let layout='';
  while(data[i]!==17){
   check(fields.length<64);
   const tag=data[i++];
   if(tag===4||tag===12){
    check(i+4<=data.length);layout+=tag===4?'i':'r';
    fields.push(view.getInt32(i,true));i+=4;
   }else if(tag===10||tag===11){layout+='b';fields.push(tag===10);}
   else if(tag===6){layout+='d';fields.push(real());}
   else if(tag===7){layout+='s';fields.push(string(data[i++]));}
   else if(tag===19||tag===20){layout+=tag===19?'p':'v';fields.push([real(),real(),real()]);}
   else check(false);
  }
  i++;
  check(type.endsWith('-attrib')||Object.hasOwn(layouts,type)&&layout===layouts[type]);
  result.push({type,fields});
 }
 check(false);
}

const horizontal=([x,y,z])=>Math.hypot(x,y)<1e-9&&Math.abs(Math.abs(z)-1)<1e-9;

export function readRegion(data,xy,parity){
 const rows=records(data);
 const topology='REGION sem contorno único, fechado e contínuo.';
 const invalidCurve='A curva da REGION não confere com os vértices.';
 function get(index,type){
  check(rows[index]?.type===type,topology);
  return rows[index].fields;
 }
 function only(type){
  const index=rows.findIndex(r=>r.type===type);
  check(index>=0&&rows.findLastIndex(r=>r.type===type)===index,topology);
  return index;
 }
 const body=only('body'),lump=only('lump'),shell=only('shell'),face=only('face'),loop=only('loop'),surface=only('plane-surface');
 // Require reciprocal links from the body to one loop and no body transform.
 const b=get(body,'body'),l=get(lump,'lump'),s=get(shell,'shell'),f=get(face,'face'),ring=get(loop,'loop');
 check(b[3]===lump&&b[4]===-1&&b[5]===-1&&l[3]===-1&&l[4]===shell&&l[5]===body,topology);
 check(s[3]===-1&&s[4]===-1&&s[5]===face&&s[6]===-1&&s[7]===lump,topology);
 check(f[3]===-1&&f[4]===loop&&f[5]===shell&&f[7]===surface&&ring[3]===-1&&ring[5]===face,topology);
 const plane=get(surface,'plane-surface');
 check(horizontal(plane[4]),'REGION fora do plano horizontal.');
 function project([x,y,z]){
  check(Math.abs(z-plane[3][2])<1e-6,'REGION fora do plano horizontal.');
  return xy({x,y});
 }
 const vertex=index=>project(get(get(index,'vertex')[5],'point')[3]);
 // Coedges give traversal order and sense. Independently verify vertex
 // coordinates against the edge's own curve parameters before using them.
 const parts=[],visited=new Set();
 let current=ring[4],first,last,count=1;
 do{
  check(!visited.has(current),topology);
  visited.add(current);
  const [, , ,next,prev,partner,edge,reverse,owner]=get(current,'coedge');
  check(owner===loop&&partner===-1&&get(next,'coedge')[4]===current&&get(prev,'coedge')[3]===current,topology);
  const [, , ,a,t0,end,t1,coedge,curve,flipped]=get(edge,'edge');
  check(coedge===current&&!flipped&&t1>t0,invalidCurve);
  const startVertex=reverse?end:a,endVertex=reverse?a:end;
  if(first===undefined)first=startVertex;
  else check(last===startVertex,topology);
  last=endVertex;
  const p=vertex(a),q=vertex(end);
  const [start,finish]=reverse?[q,p]:[p,q];
  let part;
  if(rows[curve]?.type==='straight-curve'){
   const [, , ,origin,direction]=get(curve,'straight-curve');
   const at=t=>project(origin.map((v,i)=>v+t*direction[i]));
   check(dist(at(t0),p)<.001&&dist(at(t1),q)<.001,invalidCurve);
   part=line(start,finish);
  }else{
   const [, , ,center,normal,major,ratio]=get(curve,'ellipse-curve');
   check(horizontal(normal)&&ratio===1&&Math.abs(major[2])<1e-9&&t1-t0<=Math.PI*2+1e-9,'REGION com arco não circular ou inclinado.');
   const [x,y,z]=center,[u,v]=major,n=normal[2];
   const at=t=>project([x+u*Math.cos(t)-n*v*Math.sin(t),y+v*Math.cos(t)+n*u*Math.sin(t),z]);
   check(dist(at(t0),p)<.001&&dist(at(t1),q)<.001,invalidCurve);
   const origin=project(center);
   part=arc(start,finish,origin,n*parity*(reverse?-1:1)<0,a===end);
   check(Math.abs(part.length-(t1-t0)*dist(p,origin))<.002,invalidCurve);
  }
  count+=part.points.length-1;
  check(count<=5000,'REGION acima de 5.000 pontos.');
  parts.push(part);
  current=next;
 }while(current!==ring[4]);
 check(last===first&&count>=4&&['edge','coedge'].every(type=>rows.filter(r=>r.type===type).length===visited.size),topology);
 return {...join(parts,{closed:true}),closed:true};
}
