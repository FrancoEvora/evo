import {areaRows} from './areaSchema.js';
import {clashCatalog} from './projectClashes.js';
import {availableControls} from './visionControls.js';
import {planToMeters} from './geoReference.js';
import {metricPlan} from './geoRecords.js';
import {cadDisciplines} from './cadDiscipline.js';
import {checkSurface,terrainFor,terrainSampler} from './vdcModelTerrain.js';

const valid=(v,min,max)=>Number.isFinite(v)&&v>=min&&v<=max;
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const network=new Set(['agua','drenagem','esgoto','rede','energia']);
const sizes={agua:.2,drenagem:.6,esgoto:.3,rede:.3,energia:.12};
const code=key=>Object.hasOwn(cadDisciplines,key)||key==='rede'?key:'outros';
const discipline=value=>Object.keys(cadDisciplines).find(k=>cadDisciplines[k]===value)||'outros';
const solidTypes=['pipe','strip','shell','marker'];
const fmt=(n,places=3)=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:places}):'—';
export const meters=n=>Number.isFinite(n)?fmt(n)+' m':'—';
export const labels={pipe:'Tubo',strip:'Faixa',shell:'Contorno',marker:'Dispositivo',survey:'Levantamento'};
export const colors={agua:'#109fb2',drenagem:'#217ace',esgoto:'#bc6baf',energia:'#e18813',rede:'#597ec8',pavimentacao:'#637789',viario:'#8396a4',urbanismo:'#a7c1a1',paisagismo:'#5ba576',terraplanagem:'#d3a270',sinalizacao:'#e6b329',outros:'#94aea4',survey:'#a45cde'};

export function validateModel(value){
  if(value===undefined)return;
  if(!object(value)||Object.keys(value).some(k=>!['surface','useControls','edits'].includes(k))||
    ('useControls' in value&&typeof value.useControls!=='boolean')||value.useControls&&value.surface)
    throw Error('Modelo 3D inválido.');
  if('surface' in value)checkSurface(value.surface);
  if('edits' in value){
    if(!object(value.edits)||Object.keys(value.edits).length>18000)throw Error('Confira o limite de 18.000 ajustes do modelo.');
    for(const [k,edit] of Object.entries(value.edits)){
      if(!k.startsWith('[')||k.length>2048||!object(edit)||!Object.keys(edit).length||
        Object.keys(edit).some(p=>!['width','height','start','end','shape'].includes(p))||
        ('shape' in edit&&!solidTypes.includes(edit.shape))||
        ['width','height'].some(p=>p in edit&&!valid(edit[p],.001,1000))||
        ['start','end'].some(p=>p in edit&&!valid(edit[p],-10000,100000))||
        ('end' in edit&&!('start' in edit)))throw Error('Confira o modelo. Dimensões de 0,001 a 1.000 m e cotas de −10.000 a 100.000 m.');
    }
  }
  return value;
}
export function dimensionDraft(model,key,draft){
  const edits={...model?.edits};
  if(!draft)delete edits[key];
  else{
    const values={shape:draft.shape};
    for(const field of ['start','end','width','height']){
      const raw=String(draft[field]??'').trim();
      if(!raw)continue;
      if(!/^[+-]?(?:\d+(?:[,.]\d*)?|[,.]\d+)$/.test(raw))throw Error('Use números em metros com ponto ou vírgula.');
      values[field]=Number(raw.replace(',','.'));
    }
    if('end' in values&&!('start' in values))throw Error('Informe também a cota inicial.');
    edits[key]=values;
  }
  return validateModel({...model,edits});
}

function collect(data){
  const catalog=clashCatalog(data),all=[],drawn=new Set();
  const raw=new Map();
  for(const group of ['roads','lots','cadDetails','sections'])for(const obj of data[group]||[]){
    if(obj.source?.fileId)raw.set(JSON.stringify([obj.source.fileId,obj.id]),obj);
    else if(group!=='sections'&&obj.points?.length){
      const k=group==='lots'?'urbanismo':group==='roads'?'viario':code(obj.semantic);
      all.push({raw:obj,kind:k,id:obj.id,name:obj.name||obj.label||obj.id,points:obj.points,closed:group==='lots'||obj.closed,areas:[],layer:cadDisciplines[k]});
    }
  }
  for(const src of catalog.sources)for(const i of src.items){
    const entry=raw.get(JSON.stringify([i.fileId,i.id]));
    const kind=code(entry?.semantic&&entry.semantic!=='outros'?entry.semantic:src.discipline);
    all.push({...i,kind,raw:entry,source:src});
    for(const area of i.areas)drawn.add(area.id);
  }
  for(const a of areaRows(data)){
    const anchor=a.services.find(s=>s.id===a.anchorSectionId)||a.services[0];
    if(!anchor?.points.length||anchor.source?.fileId||a.selection||anchor.takeoff||drawn.has(a.id))continue;
    all.push({raw:anchor,id:a.id,name:a.name,points:anchor.points,kind:discipline(anchor.discipline),areas:[a],layer:'Trecho',manual:true});
  }
  return all;
}
function describe(item,key,edit,pts,level,datum){
  const props=item.raw?.properties||{},kind=item.kind,networkItem=network.has(kind);
  const single=pts.length===1,closed=!single&&item.closed;
  const shape=single?'marker':closed?'shell':edit?.shape==='pipe'||edit?.shape==='strip'?edit.shape:
    item.raw?.source?.sourceType==='pipe'||networkItem?'pipe':'strip';
  const diameter=props.diameterMeters;
  const shapeWidth=diameter>0?diameter+2*Math.max(0,props.thicknessMeters||0):props.widthMeters;
  const fixedStart=item.profile?item.profile.start+item.profile.diameter/2:single?props.rimElevationMeters??props.elevationMeters:undefined;
  const fixedEnd=item.profile?item.profile.end+item.profile.diameter/2:undefined;
  const width=edit?.width??(shapeWidth>0?shapeWidth:single?1.2:shape==='pipe'?sizes[kind]||.3:kind==='pavimentacao'||kind==='viario'?7:1);
  const dz=single&&Number.isFinite(fixedStart)&&Number.isFinite(props.sumpElevationMeters)?fixedStart-props.sumpElevationMeters:0;
  const height=edit?.height??(shape==='pipe'?width:dz>0?dz:props.heightMeters>0?props.heightMeters:single?1.7:kind==='pavimentacao'?.25:.16);
  const z0=edit?.start??fixedStart,z1=edit?.end??(edit?.start!=null?z0:fixedEnd??z0);
  const cumulative=[0];
  for(let i=1;i<pts.length;i++)cumulative.push(cumulative.at(-1)+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
  let inside=0;
  const offset=shape==='pipe'?-1.2:single ? .1 : kind==='pavimentacao'?.18:.04;
  const points=pts.map(([x,y],i)=>{
    const base=level([x,y]);if(base!=null)inside++;
    const z=Number.isFinite(z0)?z0+(z1-z0)*cumulative[i]/(cumulative.at(-1)||1):(base??datum)+offset;
    return [x,y,z];
  });
  const zLabel=edit?.start!=null?'Cota informada':item.profile?'Eixo calculado pelo LandXML':fixedStart!=null?'Cota do projeto':
    inside===pts.length?'Estimativa sobre o terreno':inside?'Cobertura parcial · estimativa':'Cota ilustrativa';
  return {key,kind,name:item.name,source:item.source,fileId:item.fileId,layer:item.layer,
    shape,width,height,points,areas:item.areas,edit,length:cumulative.at(-1),zLabel,
    estimated:!Number.isFinite(z0),nominal:!((closed||edit?.width||shapeWidth>0)&&(shape==='pipe'||edit?.height||dz>0||props.heightMeters>0)),
    start:points[0][2],end:points.at(-1)[2],from:item.profile};
}

// Work in east/north metres. The renderer alone converts to local coordinates,
// keeping sub-metre distances precise far from the UTM origin.
export function modelGeometry(data,surveys=[]){
  const metric=metricPlan(data);
  if(!metric)return {items:[],metric,controls:[]};
  const controls=availableControls(data).filter(p=>Number.isFinite(p.elevation));
  const surface=terrainFor(data,controls),level=terrainSampler(surface);
  const raw=collect(data);
  const heights=raw.flatMap(i=>i.profile?[i.profile.start+i.profile.diameter]:[]);
  const values=(surface?surface.points.map(p=>p[2]):heights).sort((a,b)=>a-b);
  const datum=(values[Math.floor(values.length/2)]||0)+(surface||!values.length?0:1.5);
  const bounds=[Infinity,Infinity,-Infinity,-Infinity];
  function include([x,y]){
    bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
    bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);
  }
  const items=[];
  for(const item of raw){
    const key=JSON.stringify([item.manual?'area':'obj',item.fileId||'',item.source?.revision||0,item.id]);
    const pts=[];
    for(const pt of item.points){
      const [x,y]=planToMeters(data.mapReference,pt),q=pts.at(-1);
      if(!q||Math.hypot(x-q[0],y-q[1])>1e-6)pts.push([x,y]);
    }
    if(!pts.length)continue;
    if(item.closed&&pts.length>2&&(pts.at(-1)[0]!==pts[0][0]||pts.at(-1)[1]!==pts[0][1]))pts.push(pts[0]);
    pts.forEach(include);
    items.push(describe(item,key,data.vdc?.model?.edits?.[key],pts,level,datum));
  }
  const planBounds=bounds.slice();
  for(const p of surface?.points||[])include(p);
  for(const record of surveys){
    if(record.status==='rejected'||!record.measured)continue;
    const points=[record.planned,record.measured].filter(Boolean).map(p=>[p.easting,p.northing,p.elevation??level([p.easting,p.northing])??datum]);
    points.forEach(include);
    items.push({key:JSON.stringify(['survey',record.id]),name:record.title,kind:'survey',shape:'survey',layer:'Como executado',points,record,
      start:points[0][2],end:points.at(-1)[2],zLabel:record.measured.elevation==null?'Sem cota medida':'Cota medida',areas:[]});
  }
  const span=Math.max(5,bounds[2]-bounds[0],bounds[3]-bounds[1]);
  return {items,bounds,planBounds,metric,span,datum,surface,controls};
}

export function assignPlan(items,rows=[]){
  const group=new Map(),byService=new Map();
  for(const row of rows){
    if(row.sectionId)byService.set(row.sectionId,row);
    if(!group.has(row.areaId))group.set(row.areaId,[]);
    group.get(row.areaId).push(row);
  }
  return new Map(items.map(i=>{
    const linked=i.areas.flatMap(a=>a.services.length?a.services.map(s=>byService.get(s.id)).filter(Boolean):group.get(a.id)||[]);
    return [i.key,[...new Set(linked)]];
  }));
}
export function stage(rows,date){
  if(!rows.length)return 'context';
  if(rows.every(r=>r.end&&r.end<=date))return 'done';
  if(rows.some(r=>r.start&&r.start<=date))return 'active';
  return rows.some(r=>r.start)?'future':'context';
}

export function demoModel(data){
  if(!data?.demo||!data.coordinationSample)return {};
  const points=[],faces=[];
  for(let j=0;j<=8;j++)for(let i=0;i<=12;i++){
    const x=i*25,y=20+j*25;
    points.push([x,y,Number((102.9-.004*x+.002*y+.14*Math.cos(y/70)).toFixed(3))]);
    if(i&&j){const k=points.length-1;faces.push([k-14,k-13,k],[k-14,k,k-1]);}
  }
  return {surface:{name:'Topografia fictícia · Jardins de Évora',frame:JSON.stringify(['',0,0,3]),points,faces}};
}
