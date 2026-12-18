import { normalizeLayer } from './cadIntelligence.js';
import { cadDisciplines } from './cadDiscipline.js';
import { distinctDisciplines } from './drawingSources.js';
import { canLocateSection, nearbyInfrastructure } from './cadLinks.js';
import {areaRows,baseSelection,moveAreaReferences} from './areaSchema.js';
import { uid, emptyProject, numeric, validateData } from './model.js';

const dist = ([x,y],[u,v]) => Math.hypot(x-u,y-v);
const cross = ([x,y],[u,v],[s,t]) => (u-x)*(t-y)-(v-y)*(s-x);
const epsilon = 1e-7;
const present = value => value != null && value !== '';
const validPoint = p => Array.isArray(p) && p.length===2 && p.every(Number.isFinite);
const pointKey = p => p.map(n=>Math.round(n*1e6)).join(',');
const fileKey = source => source.fileId || source.sha256 || source.name;
const disciplineKey = value => Object.hasOwn(cadDisciplines,value) ? value : '';
const sameScope = (a,b) => a.fileId===b.fileId || !distinctDisciplines(a.cadDiscipline,b.cadDiscipline);
const lengthXY = points => points.reduce((sum,p,i)=>i ? sum+dist(p,points[i-1]) : sum,0);
const layerOf = item => item.source.layer || item.layer || 'Sem camada';
const groupKey = item => JSON.stringify([fileKey(item.source), item.source.revision, layerOf(item)]);

function edges(points) {
  return points.slice(1).map((b,i)=>{
    const a=points[i];
    return {i,a,b,minX:Math.min(a[0],b[0]),maxX:Math.max(a[0],b[0]),minY:Math.min(a[1],b[1]),maxY:Math.max(a[1],b[1])};
  });
}

// A sweep on the X axis avoids a full pair scan on long, sampled polygons.
// Reject contact with non-neighbouring edges and any retraced segment.
function conflicts(segments, closed) {
  segments.sort((a,b)=>a.minX-b.minX);
  for(let i=0;i<segments.length;i++){
    const s=segments[i],{a,b}=s;
    for(let j=i+1;j<segments.length && segments[j].minX<=s.maxX;j++){
      const t=segments[j],{a:c,b:d}=t;
      if(s.held && t.held) continue;
      if(t.minY>s.maxY||t.maxY<s.minY) continue;
      const ac=cross(a,b,c),ad=cross(a,b,d);
      if(Math.abs(ac)<epsilon && Math.abs(ad)<epsilon) {
        if(Math.min(s.maxX,t.maxX)-Math.max(s.minX,t.minX)>epsilon ||
           Math.min(s.maxY,t.maxY)-Math.max(s.minY,t.minY)>epsilon) return true;
      }
      const gap=Math.abs(s.i-t.i);
      if(closed && gap!==1 && gap!==segments.length-1 && ac*ad<=0 && cross(c,d,a)*cross(c,d,b)<=0) return true;
    }
  }
  return false;
}

function areaXY(points) {
  if(points.length<4 || dist(points[0],points.at(-1))>epsilon || conflicts(edges(points),true)) return 0;
  return Math.abs(points.slice(1).reduce((sum,p,i)=>sum+cross(points[0],points[i],p),0))/2;
}

// Touching lot boundaries are admissible. Interior crossings and a ring
// nested in another ring must not turn into two paved surfaces.
function inside(point,ring) {
  let value=false;
  const [x,y]=point;
  for(let i=1;i<ring.length;i++){
    const a=ring[i-1], b=ring[i];
    if(Math.abs(cross(a,b,point))<epsilon &&
       x>=Math.min(a[0],b[0])-epsilon && x<=Math.max(a[0],b[0])+epsilon &&
       y>=Math.min(a[1],b[1])-epsilon && y<=Math.max(a[1],b[1])+epsilon) return false;
    if((a[1]>y)!==(b[1]>y) && x<(b[0]-a[0])*(y-a[1])/(b[1]-a[1])+a[0]) value=!value;
  }
  return value;
}

function overlappingAreas(rows,held) {
  const rectangles=rows.map(({points,id})=>{
    const x=points.map(p=>p[0]), y=points.map(p=>p[1]);
    return {points,id,x0:Math.min(...x),x1:Math.max(...x),y0:Math.min(...y),y1:Math.max(...y)};
  }).sort((a,b)=>a.x0-b.x0);
  for(let i=0;i<rectangles.length;i++){
    const a=rectangles[i];
    for(let j=i+1;j<rectangles.length && rectangles[j].x0<a.x1-epsilon;j++){
      const b=rectangles[j];
      if(a.y1<=b.y0+epsilon || b.y1<=a.y0+epsilon || (held.has(a.id)&&held.has(b.id))) continue;
      const left=edges(a.points),right=edges(b.points);
      const interior=(s,ring)=>inside(s.a,ring)||inside([(s.a[0]+s.b[0])/2,(s.a[1]+s.b[1])/2],ring);
      if(left.some(s=>interior(s,b.points))||right.some(t=>interior(t,a.points))) return [a.id,b.id];
      if(left.some(s=>right.some(t=>cross(s.a,s.b,t.a)*cross(s.a,s.b,t.b)<-epsilon &&
          cross(t.a,t.b,s.a)*cross(t.a,t.b,s.b)<-epsilon))) return [a.id,b.id];
    }
  }
  return false;
}

// CAD coordinates remain in the same local frame on a revision. Use both
// object IDs and a direction-independent shape to catch copied entities.
function geometryId(points) {
  const coords=points.map(pointKey);
  if(coords.length>1 && coords[0]===coords.at(-1)){
    coords.pop();
    const start=coords.reduce((m,x,i)=>x<coords[m]?i:m,0);
    coords.push(...coords.splice(0,start));
    coords.push(coords[0]);
  }
  const forward=coords.join(';'),backward=coords.reverse().join(';');
  // Compact fingerprint for persisted records. Original IDs remain authoritative.
  let a=2166136261,b=5381;
  for(const c of forward<backward?forward:backward){
    a=Math.imul(a^c.charCodeAt(0),16777619);
    b=Math.imul(b,33)^c.charCodeAt(0);
  }
  return (a>>>0).toString(16)+'-'+(b>>>0).toString(16);
}

const graphics=/\b(TEXTO|TEXTOS|TEXT|COTAS?|LABELS?|HACHURAS?|HATCH|PERFIS|PERFIL|OFFSET|ESTACAS?|SIMBOLOS?|CARIMBO|FOLHA|PRANCHA|SELO|LEGENDA|DETALHES?|TOPOGRAFIA|CURVAS? DE NIVEL|SUPORTE|PLACAS?|TACHAO|RAMPAS?)\b/;
const network=/\b(TUBOS?|TUBULACAO|TUBULACOES|PIPES?|RAMAL|RAMAIS|ADUTORA|GALERIAS?|CABOS?|ELETRODUTOS?|REDE|REDES|ALINHAMENTOS?|EIXOS?)\b/;
const networkRoles=new Set(['drenagem','agua','esgoto','energia','rede']);

function classify(item,role,discipline) {
  const {source,semantic,points,properties}=item;
  const layer=normalizeLayer(layerOf(item));
  const native=source.sourceType;
  if(source.classification?.role==='ignore'||source.entityType==='CIRCLE'||graphics.test(layer)) return;
  if(native==='structure' && points.length===1) return ['un',properties?.block?'Bloco · '+properties.block:'Dispositivo'];
  if(points.length<2 || native==='structure') return;
  if(native==='pipe') return ['m',properties?.diameterMeters?'Tubo · Ø '+Math.round(properties.diameterMeters*1000)+' mm':'Tubo'];
  if(/\b(DISPOSITIVOS?|GRELHAS?|PV|BL|BOCAS? DE LOBO|POSTES?)\b/.test(layer)) return;
  if(role==='roads') return ['m','Eixo viário'];
  if(role==='lots') return ['m²','Lote'];
  if(networkRoles.has(semantic)) {
    if(!item.closed && network.test(layer)) return ['m','Traçado de rede 2D'];
    if(!discipline || source.classification?.role!=='reference')return;
  }
  if(/\b(MEIO FIO|MEIOFIO|SARJETAS?|GUIAS?)\b/.test(layer)) return ['m','Borda'];
  if(semantic==='sinalizacao' && /\b(TINTA|PINTURA)\b/.test(layer)) return ['m','Pintura horizontal'];
  if(item.closed && (['pavimentacao','verde','institucional'].includes(semantic) ||
    /\b(PAVIMENTO|PAVIMENTACAO|CALCADAS?|PASSEIOS?|CANTEIROS?|PRACAS?|AREAS?)\b/.test(layer))) return ['m²','Contorno'];
  if(!item.closed && (semantic==='viario' || native==='alignment')) return ['m','Alinhamento'];
  if(!item.closed && /\b(BORDOS?|BORDAS?|MUROS?)\b/.test(layer)) return ['m','Borda'];
  // A confirmed discipline can contain layers with project-specific naming.
  // Offer only their actual geometry. Do not infer a pipe, a diameter or a service.
  if(discipline && source.classification?.role==='reference' && ['drawing','planFeature'].includes(native)) {
    return item.closed ? ['m²','Contorno a conferir'] : ['m','Linha a conferir'];
  }
}

// A DWG may represent a single pipe by two parallel sides. Only pair mutually
// unique straight lines with corresponding ends and equal normal offsets.
// Never infer a diameter, a slope or a material from the drawing.
function pipePairs(rows,scale) {
  const result=[],sides=[];
  for(const row of rows) {
    const {item}=row;
    if(row.kind==='Traçado de rede 2D' && item.points.length===2 &&
       /\b(TUBOS?|TUBULACAO|TUBULACOES|PIPES?)\b/.test(normalizeLayer(row.layer))) {
      const [a,b]=item.points;
      sides.push({row,x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,links:[]});
    } else result.push(row);
  }
  sides.sort((a,b)=>a.x-b.x);
  for(let i=0;i<sides.length;i++){
    const side=sides[i], [a,b]=side.row.points;
    for(let j=i+1;j<sides.length && (sides[j].x-side.x)*scale<=3;j++){
      const other=sides[j];
      if(Math.abs(other.y-side.y)*scale>3 || side.row.group!==other.row.group) continue;
      let [c,d]=other.row.points;
      if(dist(a,c)>dist(a,d)) [c,d]=[d,c];
      const len=dist(a,b);
      const offset=cross(a,b,c)*scale/len;
      // Ends may be trimmed slightly differently at a junction. The two
      // signed perpendicular offsets must still match within one centimetre.
      const trim=Math.min(.25,Math.abs(offset)/2,len*scale*.05);
      const shift=(p,q)=>Math.abs((b[0]-a[0])*(q[0]-p[0])+(b[1]-a[1])*(q[1]-p[1]))*scale/len;
      if(Math.abs(offset)<.05 || Math.abs(offset)>3 || Math.abs(cross(a,b,d)*scale/len-offset)>.01 ||
         shift(a,c)>trim || shift(b,d)>trim) continue;
      const mid=(p,q)=>[(p[0]+q[0])/2,(p[1]+q[1])/2];
      const points=[mid(a,c),mid(b,d)];
      side.links.push({other,points});
      other.links.push({other:side,points});
    }
  }
  let ambiguous=0;
  for(const {row,links} of sides){
    if(!links.length){result.push(row); continue;}
    const {other,points}=links[0];
    if(links.length!==1 || other.links.length!==1){ambiguous++;continue;}
    if(row.id<other.row.id){
      const kind='Eixo estimado entre bordas';
      result.push({...row,points,kind,group:row.group+kind,pair:other.row.item,quantity:lengthXY(points)*scale});
    }
  }
  return {result,ambiguous};
}

export function takeoffInventory(data) {
  const scale=data.mapReference?.metersPerUnit;
  const metric=data.mapReference?.coordinateMode==='meters' && Number.isFinite(scale) && scale>0;
  if(!metric) return {metric:false,rows:[],skipped:0};
  const candidates=[],seen=new Set(),ids=new Set(),objects=new Set();
  const sources=new Map();
  const obsolete=new Set();
  for(const source of [...(data.files||[]).map(f=>f.cadImport&&{...f.cadImport,fileId:f.id}),...(data.cadSources||[])]){
    if(!source?.fileId)continue;
    if(source.supersededBy)obsolete.add(source.fileId);
    else sources.set(source.fileId,source);
  }
  let skipped=0;
  for(const role of ['roads','lots','cadDetails']) for(const item of data[role]||[]){
    const {id,points,source}=item;
    if(!id || ids.has(id) || !source || !fileKey(source) || source.supersededBy || obsolete.has(source.fileId) ||
       !points?.length || !points.every(validPoint) || points.some((p,i)=>i && dist(p,points[i-1])<epsilon)){
      skipped++; continue;
    }
    ids.add(id);
    const drawing=sources.get(source.fileId);
    if((drawing?.sha256&&source.sha256&&drawing.sha256!==source.sha256)||
       (drawing?.revision!=null&&source.revision!=null&&drawing.revision!==source.revision)){
      skipped++;continue;
    }
    const cadDiscipline=disciplineKey(drawing?.discipline||source.discipline);
    const [unit,kind]=classify(item,role,cadDiscipline)||[];
    if(!unit){skipped++; continue;}
    const quantity=unit==='m²'?areaXY(points)*scale**2:unit==='un'?1:lengthXY(points)*scale;
    if(!Number.isFinite(quantity) || quantity<1e-6 || (unit==='m' && conflicts(edges(points),false))){
      skipped++; continue;
    }
    const group=groupKey(item)+kind;
    const key=group+geometryId(points);
    const origin=JSON.stringify([fileKey(source),source.objectId||id]);
    if(seen.has(key) || objects.has(origin)){skipped++; continue;}
    seen.add(key);
    objects.add(origin);
    candidates.push({id,item,points,quantity,kind,unit,group,fileId:fileKey(source),cadDiscipline,file:drawing?.name||source.name||fileKey(source),layer:layerOf(item)});
  }
  const {result,ambiguous}=pipePairs(candidates,scale);
  return {metric:true,rows:result.map(row=>({...row,geometry:geometryId(row.points)})),skipped:skipped+ambiguous};
}

export function byProximity(data,section,rows,radius) {
  if(radius==null) return rows;
  if(!canLocateSection(data,section) || !Number.isFinite(radius) || radius<0) return [];
  // Only the common distance/ambiguity calculation consumes these proxies.
  // The quantities and actual object types stay on the original inventory rows.
  const cadDetails=rows.map(row=>({id:row.id,points:row.points,semantic:'rede',row}));
  return nearbyInfrastructure(data,section,radius,cadDetails)
    .map(({detail,distanceMeters,sharedWith})=>({...detail.row,distanceMeters,sharedWith}));
}

export function takeoffGroups(rows) {
  const groups=new Map();
  for(const row of rows){
    if(!groups.has(row.group)) groups.set(row.group,{key:row.group,file:row.file,fileId:row.fileId,cadDiscipline:row.cadDiscipline,layer:row.layer,kind:row.kind,unit:row.unit,total:0,rows:[]});
    const group=groups.get(row.group);
    group.total+=row.quantity;
    group.rows.push(row);
  }
  return [...groups.values()];
}

function dimensions(value,label) {
  if(!present(value)) return null;
  const number=String(value).trim().replace(',','.');
  if(!/^(?:\d+\.?\d*|\.\d+)$/.test(number)) throw Error('Confira o valor de '+label+'.');
  return numeric(number,label,true);
}

export function calculateTakeoff(rows,input={}) {
  const first=rows[0];
  if(!first) throw Error('Marque os objetos que pertencem ao trecho.');
  if(rows.some(r=>r.group!==first.group || r.unit!==first.unit)) throw Error('Escolha um único arquivo, camada e tipo por levantamento.');
  const width=dimensions(input.width,'largura'), thickness=dimensions(input.thickness,'espessura'), factor=dimensions(input.factor,'fator');
  if(first.unit==='un' && (width || thickness || factor)) throw Error('A contagem de dispositivos não admite conversões.');
  if(width && first.unit!=='m') throw Error('A largura exige uma extensão.');
  if(thickness && first.unit==='m' && !width) throw Error('Informe a largura para calcular o volume.');
  const base=rows.reduce((sum,row)=>sum+row.quantity,0);
  const unit=thickness?'m³':width?'m²':first.unit;
  const target=numeric(Number((base*(width??1)*(thickness??1)*(factor??1)).toFixed(3)),'Quantidade calculada',true);
  return {base,baseUnit:first.unit,target,unit,width,thickness,factor};
}

export function takeoffLock(data,section) {
  if(!section) return 'Escolha um trecho para vincular a quantidade.';
  if(data.entries.some(e=>e.sectionId===section.id && e.state!=='rejected')) return 'Trecho com execução aprovada ou em conferência. A meta está protegida.';
  return '';
}

export function reservations(data,sectionId,rows,scope) {
  const ids=new Map(),shapes=new Map(),held=new Map();
  const active=indexRows(rows);
  const areas=data.workAreas||[];
  const areaId=data.sections.find(s=>s.id===sectionId)?.areaId||sectionId;
  const ownArea=areaId&&areas.find(a=>a.id===areaId);
  function reserve(owner,selection){
    if(!Array.isArray(selection?.items)) return;
    for(const obj of selection.items){
      ids.set(obj.id,owner);
      const origin=active.get(obj.id)||selection;
      if(obj.geometry&&(!scope||sameScope(scope,origin))) {
        const copies=shapes.get(obj.geometry)||[];
        copies.push({owner,origin});
        shapes.set(obj.geometry,copies);
      }
    }
  }
  // Services on the same physical stretch can share geometry. Unassigned
  // services still reserve independently, including in older projects.
  for(const s of data.sections)
    if(s.id!==sectionId && !(ownArea && s.areaId===areaId)) reserve(s,s.takeoff);
  for(const area of areas) if(area!==ownArea) reserve(area,area.selection);
  for(const row of rows){
    // Same location may carry independent networks. Never share an object
    // ID. Keep geometry locks across files of the same or unknown discipline.
    const owner=ids.get(row.id)||ids.get(row.pair?.id)||shapes.get(row.geometry)?.find(s=>sameScope(row,s.origin))?.owner;
    if(owner) held.set(row.id,owner);
  }
  return held;
}

const indexRows=rows=>new Map(rows.flatMap(r=>r.pair?[[r.id,r],[r.pair.id,r]]:[[r.id,r]]));
function selectionChanged(t,active) {
  return !Array.isArray(t.items) || !t.items.length || t.items.some(obj=>{
    const row=active.get(obj.id);
    return !row || (t.fileId&&row.fileId!==t.fileId) || row.geometry!==obj.geometry || row.item.source.revision!==t.revision ||
      row.item.source.sha256!==t.sha256 || row.layer!==t.layer || row.kind!==t.kind;
  });
}

export function takeoffChanged(section,rows) {
  const t=section?.takeoff;
  if(!t) return false;
  return t.unit!==section.unit || t.target!==section.target || selectionChanged(t,indexRows(rows));
}

// Adding layers from the same original can reclassify a selected object or
// turn a single network line into an estimated centreline between two edges.
export function checkAreaSelections(data,fileId) {
  const areas=data.workAreas?.filter(a=>a.selection?.fileId===fileId);
  if(!areas?.length) return;
  const active=indexRows(takeoffInventory(data).rows);
  const changed=areas.find(a=>selectionChanged(a.selection,active));
  if(changed) throw Error('A importação altera a seleção do trecho “'+changed.name+'”. Confira a classificação das camadas.');
}

export function reviewSelection(data,input) {
  if(input.reviewed!==true) throw Error('Confira a origem, os objetos e o cálculo antes de adotar.');
  const rows=takeoffInventory(data).rows;
  const ids=new Set(input.ids);
  const selected=rows.filter(r=>ids.has(r.id));
  if(ids.size!==input.ids?.length || selected.length!==ids.size) throw Error('Seleção duplicada ou desatualizada. Refaça a conferência.');
  const result=calculateTakeoff(selected,input);
  const held=reservations(data,input.sectionId,rows,selected[0]);
  const occupied=selected.find(row=>held.has(row.id));
  if(occupied) throw Error('Objeto já adotado em '+held.get(occupied.id).name+'.');
  if(new Set(selected.map(r=>r.geometry)).size!==selected.length) throw Error('Há geometrias duplicadas na seleção.');
  const inUse=row=>ids.has(row.id)||held.has(row.id)&&sameScope(row,selected[0]);
  if(result.baseUnit==='m'){
    const lines=rows.filter(r=>r.unit==='m' && inUse(r));
    if(conflicts(lines.flatMap(r=>edges(r.points).map(s=>({...s,held:held.has(r.id)}))),false))
      throw Error('Há extensões sobrepostas na seleção ou já usadas em outro trecho.');
  }
  if(result.baseUnit==='m²'){
    const areas=rows.filter(r=>r.unit==='m²' && inUse(r));
    const overlap=overlappingAreas(areas,held);
    if(overlap) {
      const names=overlap.map(id=>areas.find(row=>row.id===id).item.name||id);
      throw Error('Há áreas sobrepostas ou aninhadas. Confira '+names.join(' e ')+'.');
    }
  }
  const {item:{source},file,layer,kind,cadDiscipline}=selected[0];
  return {...result,file,layer,kind,fileId:source.fileId,sha256:source.sha256,revision:source.revision,
    ...(cadDiscipline&&{cadDiscipline}),
    reviewedAt:new Date().toISOString(),count:selected.length,
    items:selected.flatMap(r=>[r.item,r.pair].filter(Boolean).map(obj=>({
      id:obj.id,objectId:obj.source.objectId,geometry:r.geometry,quantity:obj===r.item?r.quantity:0,
      ...(r.pair?{pairedWith:obj===r.item?r.pair.id:r.id}:{})
    })))};
}

export function adoptTakeoff(data,input) {
  const section=data.sections.find(s=>s.id===input.sectionId);
  const reason=takeoffLock(data,section);
  if(reason) throw Error(reason);
  const takeoff=reviewSelection(data,input);
  const plans=(data.schedule||[]).filter(p=>p.sectionId===section.id);
  if(plans.some(p=>p.unit!==takeoff.unit) || plans.reduce((sum,p)=>sum+p.quantity,0)>takeoff.target+epsilon)
    throw Error('A nova meta é incompatível com os compromissos planejados. Confira o planejamento semanal.');
  let updated={...section,target:takeoff.target,unit:takeoff.unit,needsQuantityReview:false,takeoff};
  const area=data.workAreas?.find(a=>a.id===section.areaId);
  // The first confirmed selection replaces the axis as the visible location.
  // Later measurements may use another drawing without changing this outline.
  if(area&&!area.selection){
    data={...data,workAreas:data.workAreas.map(a=>a===area?{...a,selection:baseSelection(takeoff)}:a)};
  }else if(!area&&!data.demo&&section.discipline){
    const row=areaRows(data).find(a=>a.id===section.id);
    if(!row)throw Error('Defina o trecho em Quantitativos antes de medir o serviço.');
    const physical={id:uid(),name:row.name,number:row.number,street:row.street,anchorSectionId:section.id,
      createdAt:new Date().toISOString(),selection:baseSelection(section.takeoff||takeoff)};
    updated={...updated,areaId:physical.id,service:section.service||'',street:physical.street,customName:true};
    data={...moveAreaReferences(data,row.id,physical.id),workAreas:[...(data.workAreas||[]),physical]};
  }
  return validateData({...data,sections:data.sections.map(s=>s===section?updated:s)});
}

// Standalone training model. It has its own sections and local coordinate frame,
// never any reference to the user's active work, entries or uploaded files.
export function exampleTakeoffProject() {
  const d=emptyProject('Exemplo fictício de levantamento');
  d.demo=true;
  d.mapReference={coordinateMode:'meters',metersPerUnit:1,scale:1,ratio:1,minX:0,minY:0};
  d.cadDetails=[];
  function shape(id,name,points,layer,extra={}) {
    const {sourceType='drawing',...other}=extra;
    const file=other.semantic==='drenagem'?'Exemplo de drenagem':'Exemplo urbanístico';
    return {id,name,points,layer,source:{name:file,fileId:file,layer,objectId:id,sourceType,revision:1},...other};
  }
  const box=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
  for(const [index,street,y] of [[1,'Rua A',45],[2,'Rua B',115]]){
    const axis=[[0,y],[120,y]];
    d.roads.push(shape('E'+index,street,axis,'EIXOS'));
    d.cadDetails.push(shape('P'+index,'Pista da '+street,box(0,y-3.5,120,7),'PAVIMENTO',{closed:true,semantic:'pavimentacao'}));
    for(let j=0;j<10;j++) {
      const id='L'+index+'-'+(j+1);
      d.lots.push(shape(id,'Lote '+id,box(12*j,y+5,12,30),'LOTES',{closed:true}));
      d.lots.push(shape(id+'N','Lote '+id+'N',box(12*j,y-35,12,30),'LOTES',{closed:true}));
    }
    for(let i=0;i<=4;i++){
      const id='PV-'+index+'0'+(i+1);
      d.cadDetails.push(shape(id,'Poço de visita '+id,[[i*30,y+1]],'POÇOS DE VISITA',{sourceType:'structure',semantic:'drenagem'}));
      if(i<4) d.cadDetails.push(shape('T'+index+'-'+(i+1),'Conduto '+(i+1)+' · '+street,[[i*30,y+1],[(i+1)*30,y+1]],'GALERIA PLUVIAL',
        {sourceType:'pipe',semantic:'drenagem',properties:{diameterMeters:.6}}));
    }
    for(const discipline of ['Drenagem','Pavimentação']){
      d.sections.push({id:discipline+index,name:street+' · 0 a 120 m',street,discipline,points:axis,target:1,unit:'un',needsQuantityReview:true});
    }
  }
  return d;
}
