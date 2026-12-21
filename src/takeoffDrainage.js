import {isPipe,drainSize,combineDrainage} from './drainage.js';
import {estimateManilha,otherPipeMaterial} from './manilhas.js';

// Read the annotation once per takeoff row, even when two CAD edges form one pipe.
// These fields describe the design and never replace the quantity measured in XY.
const labels={CP:'Caixas de passagem (CP)',PV:'Poços de visita (PV)',GRELHA:'Bocas de lobo (BL) · Grelhas',TUBO:'Manilhas',RAMAL:'Ramais',BOLSAO:'Bolsões'};
const decimal=n=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:7,useGrouping:false}):'';
const values=(list,single)=>Array.isArray(list)&&list.length?list.map(decimal).filter(Boolean).join(' / '):decimal(single);
const text=s=>typeof s==='string'?s.trim():'';
const dimension=d=>Number.isFinite(d?.diameterMm)&&d.diameterMm>0?d.diameterMm:null;
export function drainage(row) {
  const a=row?.item?.drainage,b=row?.pair?.drainage;
  if(a||b)return combineDrainage(a,b);
  // LandXML stores a pipe's declared length separately from the XY trace.
  // A layer name alone says nothing about the object or its cross section.
  const item=row?.item,p=item?.properties;
  if(item?.source?.sourceType!=='pipe'||item.semantic!=='drenagem'||!p||
    (p.networkType&&String(p.networkType).toLowerCase()!=='storm')||
    (p.shape?p.shape!=='CircPipe':!(p.diameterMeters>0))||otherPipeMaterial(null,item))return null;
  return {kind:'TUBO',label:item.name,from:p.refStart,to:p.refEnd,lengthMeters:p.declaredLengthMeters,
    diameterMm:Number.isFinite(p.diameterMeters)?Number((p.diameterMeters*1000).toFixed(6)):null,
    source:'Tubo circular de drenagem'};
}
export function drainageGroup(rows) {
  const kinds=new Set();
  for(const row of rows){
    const kind=drainage(row)?.kind;
    if(!Object.hasOwn(labels,kind))return '';
    kinds.add(kind);
  }
  return [...kinds].map(k=>labels[k]).join(' · ');
}
export function drainageName(row){
  const d=drainage(row);
  if(!d)return '';
  if(d.conflict)return 'Manilha a conferir';
  return text((row.item.drainage?row.item:row.pair)?.name)||text(d.label);
}
export function drainageDetail(row,name='',full=false){
  const d=drainage(row);
  if(!d)return '';
  const parts=[];
  if(text(d.label)&&!name.includes(text(d.label)))parts.push(text(d.label));
  if(d.localLabel)parts.push('Código local');
  if(isPipe(d)){
    const mm=dimension(d);
    if(!name.includes(mm?decimal(mm)+' mm':drainSize(d)))parts.push(drainSize(d));
    const ends=[text(d.from),text(d.to)].filter(Boolean).join(' → ');
    if(ends&&!name.includes(ends))parts.push(ends);
  }
  if(Number.isFinite(d.lengthMeters))parts.push('Projeto '+decimal(d.lengthMeters)+' m');
  if(Number.isFinite(d.slope))parts.push('i = '+decimal(d.slope)+' m/m');
  const depth=values(d.depths,d.depth),gi=values(d.gis,d.gi);
  if(depth)parts.push('Prof. '+depth+' m');
  if(full&&Number.isFinite(d.ct))parts.push('CT '+decimal(d.ct)+' m');
  if(full&&gi)parts.push('GI '+gi+' m');
  if(full&&d.kind==='CP'&&Array.isArray(d.size)&&d.size.length===2&&d.size.every(Number.isFinite))parts.push('Em planta '+d.size.map(decimal).join(' × ')+' m');
  if(full&&d.typical?.diameterMm>0&&Number.isFinite(d.typical.slope))parts.push('Detalhe típico de BLD · Ø '+decimal(d.typical.diameterMm)+' mm · '+decimal(d.typical.slope*100)+'% · sem confirmação individual');
  if(!full&&text(d.review))parts.push('Conferir');
  return parts.join(' · ');
}
const unspecified='sem';
export function diameterKey(row){
  const d=drainage(row);
  return d&&isPipe(d)?String(dimension(d)??unspecified):'';
}
export function diameterLabel(key){
  return drainSize({diameterMm:key===unspecified?null:key});
}
export function diameters(rows){
  return [...new Set(rows.map(diameterKey).filter(Boolean))].sort((a,b)=>a===unspecified?1:b===unspecified?-1:Number(a)-Number(b));
}
export function selectInView(selected,rows,clear){
  const next=new Set(selected);
  for(const {id} of rows)if(clear)next.delete(id);else next.add(id);
  return [...next];
}
export const drainageColumns=['Tipo de drenagem','Código na prancha','Código local','Diâmetro (mm)','De','Até','Comprimento de projeto (m)','Declividade (m/m)','Profundidade (m)','CT (m)','GI (m)','Fonte da anotação','Conferência'];
export function drainageCells(row){
  const d=drainage(row);
  if(!d)return drainageColumns.map(()=>'');
  return [text(d.kind),d.localLabel?'':text(d.label),d.localLabel?text(d.label):'',decimal(dimension(d)),text(d.from),text(d.to),decimal(d.lengthMeters),
    decimal(d.slope),values(d.depths,d.depth),decimal(d.ct),values(d.gis,d.gi),text(d.source),text(d.review)];
}

// Most inventory rows already group both CAD edges. If an explicit pair
// survived as separate rows, show its quantity only once, including in CSV.
export function manilhaRows(rows,settings){
  const lines=new Map(),pairs=new Map();
  for(const row of rows){
    const d=drainage(row);
    if(d?.kind!=='TUBO'||d.duplicateOf||otherPipeMaterial(row.pair?.drainage,row.pair))continue;
    const pair=d.pairId||(Array.isArray(d.objectIds)&&d.objectIds.length===2?[...d.objectIds].sort():null);
    const key=pair&&JSON.stringify([row.fileId||row.item.source?.fileId,row.item.source?.revision,pair]);
    if(key&&pairs.has(key)){
      const first=pairs.get(key);
      const merged=combineDrainage(drainage(first),d);
      const line=estimateManilha(merged,settings,undefined,first.item);
      if(!line){lines.delete(first.id);continue;}
      lines.set(first.id,line);
      lines.set(row.id,{duplicate:true,warning:'Outra borda da mesma ligação. Contada uma vez.'});
      continue;
    }
    const xy=row.unit==='m'&&(!pair||row.pair)?row.quantity:undefined;
    const line=estimateManilha(d,settings,xy,row.item);
    if(!line)continue;
    if(key)pairs.set(key,row);
    lines.set(row.id,line);
  }
  return lines;
}
export const manilhaColumns=['Manilhas estimadas (un)','Comprimento útil por peça (m)','Extensão para manilhas (m)','Origem da extensão','Critério das manilhas'];
export function manilhaCells(line){
  if(!line?.count)return ['','','','',line?.warning||''];
  return [decimal(line.count),decimal(line.usefulMeters),decimal(line.lengthMeters),line.basis,
    (line.simulated?'Simulação':'Configuração da obra')+' · arredondamento para cima por ligação, sem perdas adicionais'];
}
