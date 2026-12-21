import {num} from './model.js';
import {cadDisciplines} from './cadDiscipline.js';
// Only the view changes. CAD coordinates, layer assignments and quantities stay intact.
const styles = {
  verde:          {label:'Áreas verdes', color:'#47784a', fill:'#aecf98'},
  quadra:         {label:'Quadras', color:'#807249', fill:'#e4dfc3'},
  urbanismo:      {label:'Urbanismo', color:'#6b7250'},
  viario:         {label:'Eixos a conferir', color:'#8b6342', dash:'6 4'},
  sinalizacao:    {label:"Sinalização",color:"#bd7019"},
  institucional:  {label:'Áreas institucionais', color:'#9c693f',fill:'#dfbf9c'},
  terraplanagem:  {label:'Terraplenagem', color:'#995b36'},
  outros:         {label:'Outras referências', color:'#6b7c78'},
  lots:           {label:'Lotes', color:'#618247', fill:'#d6dfba'},
  pavimentacao:   {label:'Pavimentação', color:'#6c6574'},
  roads:          {label:'Eixos viários', color:'#364f49', width:1.8},
  rede:           {label:'Redes', color:'#4f6795', width:2},
  energia:        {label:'Energia', color:'#ad6904', width:2},
  esgoto:         {label:'Esgoto', color:'#944d76', width:2},
  agua:           {label:'Água', color:'#087e8d', width:2},
  drenagem:       {label:'Drenagem', color:'#1764af', width:1.5}
};

export function planCatalog(roads=[], lots=[], details=[]) {
  const groups=new Map(),sources=new Map();
  const entries=[];
  function add(item,role) {
    const {semantic,source}=item;
    const attribute=semantic==='terraplenagem'?'terraplanagem':semantic;
    // A support boundary in the drainage file is not a drainage line.
    const fallback=source?.classification?.role==='reference'&&['drenagem','agua','energia','esgoto'].includes(source?.discipline)?'outros':source?.discipline;
    const kind=role || [attribute,fallback].find(key=>Object.hasOwn(styles,key)&&!['roads','lots'].includes(key)) || 'outros';
    if(!groups.has(kind))groups.set(kind,{kind,...styles[kind],layers:new Map(),count:0});
    const group=groups.get(kind);
    const layer=item.layer||source?.layer||'Sem camada';
    const filename=source?.name||'Origem não informada';
    const key=JSON.stringify([kind,layer,filename]);
    if(!sources.has(filename))sources.set(filename,new Set());
    sources.get(filename).add(key);
    if(!group.layers.has(key))group.layers.set(key,{key,label:layer,filename,count:0});
    group.layers.get(key).count++;
    group.count++;
    entries.push({item,key,kind,layer,style:styles[kind],label:kind==='lots'?lotLabel(item):null});
  }
  for(const item of roads)add(item,'roads');
  for(const item of lots)add(item,'lots');
  for(const item of details)if(!item.drainage?.duplicateOf)add(item);
  const kinds=Object.keys(styles);
  const order=({item,kind})=>item.points.length===1?kinds.length:kinds.indexOf(kind);
  entries.sort((a,b)=>order(a)-order(b));
  return {entries,sources,groups:[...groups.values()].map(g=>({...g,layers:[...g.layers.values()]}))};
}

export function visibleBounds(items) {
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const item of items)for(const [x,y] of item.points) {
    minX=Math.min(minX,x); minY=Math.min(minY,y);
    maxX=Math.max(maxX,x); maxY=Math.max(maxY,y);
  }
  return Number.isFinite(minX)?[minX,minY,maxX,maxY]:null;
}

export function fitPlan(bounds) {
  if(!bounds)return {zoom:1,pan:{x:0,y:0}};
  const [minX,minY,maxX,maxY]=bounds;
  const zoom=Math.min(1080/(maxX-minX||1),680/(maxY-minY||1),4);
  return {zoom,pan:{x:600-(minX+maxX)*zoom/2,y:400-(minY+maxY)*zoom/2}};
}

export function zoomAtCenter(zoom,pan,next) {
  return {x:600-(600-pan.x)*next/zoom,y:400-(400-pan.y)*next/zoom};
}

const propertyNames={
  blockName:'Quadra sugerida',blockHandle:'Contorno da quadra',blockLabelHandle:'Texto da quadra',
  block:'Bloco',landUse:'Uso indicado',labelHandle:'Texto de origem',elevationMeters:'Cota do ponto',
  oID:'Identificador',curved:'Curvo',thicknessMeters:'Espessura',structureLengthMeters:'Comprimento da estrutura',alignmentRef:'Alinhamento de referência',
  diameterValue:'Diâmetro de origem',widthValue:'Largura de origem',heightValue:'Altura de origem',
  network:'Rede',networkType:'Tipo de rede',shape:'Seção',diameterMeters:'Diâmetro',
  widthMeters:'Largura',heightMeters:'Altura',material:'Material',state:'Estado',desc:'Descrição',
  declaredLengthMeters:'Extensão declarada',refStart:'Início',refEnd:'Fim',rimElevationMeters:'Cota da tampa',
  sumpElevationMeters:'Cota do fundo',slopeRaw:'Declividade no arquivo',inverts:'Conexões'
};
const networkTypes={storm:'Pluvial',sanitary:'Esgoto sanitário',water:'Água',other:'Outra'};
const meters=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:4})+' m';
export function cadInspection({item,layer,kind}) {
  const s=item.source||{};
  const info=[['Camada',layer],['Origem',s.name],['Revisão',s.revision],['Disciplina',Object.hasOwn(cadDisciplines,s.discipline)?cadDisciplines[s.discipline]:null],['Entidade',s.entityType],['Objeto',s.objectId]];
  if(s.classification?.review)info.push(['Conferir',s.classification.reason]);
  if(kind==='lots'&&item.area>0)info.push([item.areaApproximate?'Área aproximada em planta':'Área informada',num(item.area)+' m²']);
  if(s.sourceLengthMeters>0)info.push([item.closed||kind==='lots'?'Perímetro em planta':'Extensão em planta',meters(s.sourceLengthMeters)]);
  for(const [key,value] of Object.entries(item.properties||{})) {
    if(/^(width|height|diameter)Unit$/.test(key))continue;
    let display=value;
    if(/^(width|height|diameter)Value$/.test(key)){
      const dim=key.slice(0,-5);
      if(Number.isFinite(item.properties[dim+'Meters']))continue;
      display=num(value)+' '+(item.properties[dim+'Unit']||'(unidade não informada)');
    }
    if(typeof value==='boolean')display=value?'Sim':'Não';
    if(key==='landUse')display=value==='area_verde'?'Área verde':value==='institucional'?'Institucional':value;
    if(key==='networkType'&&Object.hasOwn(networkTypes,value))display=networkTypes[value];
    if(key.endsWith('Meters')&&Number.isFinite(value))display=meters(value);
    if(key==='inverts'&&Array.isArray(value))display=value.map(v=>[v?.refPipe,Number.isFinite(v?.elevationMeters)?meters(v.elevationMeters):'',v?.flowDir].filter(Boolean).join(' · ')).join(', ');
    if(typeof display==='object')continue;
    info.push([Object.hasOwn(propertyNames,key)?propertyNames[key]:key,display]);
  }
  return info.filter(([,v])=>v!=null&&v!==''&&typeof v!=='object').map(([k,v])=>[k,String(v)]);
}

// Thin strokes and isolated points remain selectable on touch screens without
// overlays that would mask a closer pipe, boundary or road.
export function nearbyCad(entries,[x,y],tolerance) {
  let nearest=null,best=tolerance*tolerance;
  for(const entry of entries) {
    const pts=entry.item.points;
    for(let i=pts.length===1?0:1;i<pts.length;i++) {
      const [a,b]=pts[i-1]||pts[i];
      const dx=pts[i][0]-a,dy=pts[i][1]-b,den=dx*dx+dy*dy;
      const t=den?Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/den)):0;
      const d=(x-a-t*dx)**2+(y-b-t*dy)**2;
      if(d<=best){best=d;nearest=entry;}
    }
  }
  return nearest;
}

// Keep only short identifiers that fit inside the polygon. Dense areas become
// legible on zoom, without placing an identifier inside a neighbouring lot.
function lotLabel({label,name,points}) {
  const text=String(label||name||'').replace(/^Quadra [A-Z0-9]{1,5} · /i,'').match(/^(?:lote\s*)?([0-9]{1,5}[a-z]?)$/i)?.[1];
  if(!text||points.length<3)return null;
  let cx=0,cy=0,total=0;
  for(let i=0;i<points.length;i++) {
    const [x,y]=points[i],[a,b]=points[(i+1)%points.length],cross=x*b-y*a;
    total+=cross; cx+=(x+a)*cross; cy+=(y+b)*cross;
  }
  if(!total)return null;
  cx/=3*total;cy/=3*total;
  let inside=false,radius=Infinity;
  for(let i=0;i<points.length;i++) {
    const [x,y]=points[i],[a,b]=points[(i+1)%points.length];
    if((y>cy)!==(b>cy)&&cx<x+(a-x)*(cy-y)/(b-y))inside=!inside;
    const dx=a-x,dy=b-y;
    const t=Math.max(0,Math.min(1,((cx-x)*dx+(cy-y)*dy)/(dx*dx+dy*dy||1)));
    radius=Math.min(radius,Math.hypot(x+t*dx-cx,y+t*dy-cy));
  }
  return inside?{text,cx,cy,size:radius/(.5+text.length*.34)}:null;
}
