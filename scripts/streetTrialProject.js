import {prepareCadImport} from '../src/cadImport.js';
import {projectGPS} from '../src/geoReference.js';
import {emptyProject,validateData} from '../src/model.js';
import {cleanLine,distance} from '../src/roads.js';

const roadId='trial-road',width=7,diameterMm=600;
const code=(prefix,i,digits=2)=>prefix+String(i+1).padStart(digits,'0');
const offset=([x,y],[nx,ny],amount)=>[x+nx*amount,y+ny*amount];
const link=(from,to)=>({from,to,fromObjectId:from,toObjectId:to});

// Work in projected metres. Every bend is a junction, even on a short span.
function stations(axis){
  const points=[axis[0]];
  for(let i=1;i<axis.length;i++){
    const a=axis[i-1],b=axis[i],parts=Math.ceil(distance(a,b)/28);
    // Three devices/branches per station and two edges per span.
    if((points.length+parts)*5-2>12000)throw Error('O traçado excede o limite de elementos da planta.');
    for(let j=1;j<parts;j++)points.push(a.map((v,k)=>v+(b[k]-v)*j/parts));
    points.push(b);
  }
  return points;
}

function normal(a,b){
  const length=distance(a,b);
  return [(a[1]-b[1])/length,(b[0]-a[0])/length];
}

function drainageFeatures(axis){
  const points=stations(axis),features=[];
  function add(id,coords,annotation){
    features.push({id,name:annotation.label,layer:annotation.kind,points:coords,
      kind:coords.length===1?'structure':'drawing',semantic:'drenagem',
      drainage:{...annotation,source:'Simulação'}});
  }
  for(const [i,p] of points.entries()){
    const pv=code('PV',i),bl=code('BL-',i,3),ramal=code('R',i);
    const next=points[i+1],previous=points[i-1];
    // Use the local tangent at a bend to put the grate on alternating sides.
    const across=normal(previous||p,next||p);
    const grate=offset(p,across,(i%2?-1:1)*width/2);
    add(pv,[p],{kind:'PV',label:pv});
    add(bl,[grate],{kind:'GRELHA',label:bl,localLabel:true});
    add(ramal,[grate,p],{kind:'RAMAL',label:ramal,...link(bl,pv),lengthMeters:width/2});
    if(!next)continue;

    const pairId=code('T',i),objectIds=[pairId+'-A',pairId+'-B'];
    const pipe={kind:'TUBO',label:pairId,pairId,objectIds,diameterMm,
      ...link(pv,code('PV',i+1)),lengthMeters:Number(distance(p,next).toFixed(6))};
    const side=normal(p,next);
    for(const [j,id] of objectIds.entries()){
      add(id,[p,next].map(q=>offset(q,side,(j?-1:1)*diameterMm/2000)),pipe);
    }
  }
  return features;
}

// Only the road comes from the caller. The virtual drainage has no file,
// measurements, work sections or construction records behind it.
export function createStreetTrial({name,location,street,coordinates,sourceUrl,crs}){
  const project=emptyProject(name);
  const axis=cleanLine(coordinates).map(([longitude,latitude])=>projectGPS(crs,{longitude,latitude}));
  const road={id:roadId,name:street,kind:'alignment',layer:'EIXO',points:axis};
  const network=drainageFeatures(axis);
  const {roads,details,mapReference,sourceExtent,skipped}=prepareCadImport(project,
    {crs,features:[road,...network]},{layers:{EIXO:'roads'}});
  if(skipped)throw Error('O traçado gerou elementos sobrepostos. Confira o eixo da rua.');

  // Source IDs group the objects for the drawing filters and pipe links.
  roads[0].id=roadId;
  Object.assign(roads[0].source,{fileId:'trial-urban',name:'Eixo de referência',discipline:'urbanismo',revision:1});
  const annotations=new Map(network.map(item=>[item.id,item.drainage]));
  for(const item of details){
    item.id='trial-'+item.source.objectId;
    Object.assign(item.source,{fileId:'trial-drainage',name:'Drenagem fictícia',discipline:'drenagem',revision:1});
    item.drainage=annotations.get(item.source.objectId);
  }
  return validateData({...project,location,roads,cadDetails:details,mapReference,sourceExtent,
    visionTrial:{version:1,roadId,street,sourceUrl,width}});
}
