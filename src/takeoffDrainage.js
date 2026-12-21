import {isPipe,drainSize} from './drainage.js';

// Read the annotation once per takeoff row, even when two CAD edges form one pipe.
// These fields describe the design and never replace the quantity measured in XY.
const labels={CP:'Caixas de passagem (CP)',PV:'Poços de visita (PV)',GRELHA:'Bocas de lobo (BL) · Grelhas',TUBO:'Manilhas',RAMAL:'Ramais',BOLSAO:'Bolsões'};
const decimal=n=>Number.isFinite(n)?n.toLocaleString('pt-BR',{maximumFractionDigits:7,useGrouping:false}):'';
const values=(list,single)=>Array.isArray(list)&&list.length?list.map(decimal).filter(Boolean).join(' / '):decimal(single);
const text=s=>typeof s==='string'?s.trim():'';
const dimension=d=>Number.isFinite(d?.diameterMm)&&d.diameterMm>0?d.diameterMm:null;
export function drainage(row) {
  const a=row?.item?.drainage,b=row?.pair?.drainage;
  if(!a&&!b)return null;
  if(a&&b&&['kind','pairId','label','diameterMm','from','to','lengthMeters','slope'].some(key=>a[key]!=null&&b[key]!=null&&a[key]!==b[key])){
    return {kind:'TUBO',review:'As duas bordas apresentam anotações diferentes. Confira a prancha.'};
  }
  return a||b;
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
  if(row.item.drainage&&row.item.drainage!==d)return 'Manilha a conferir';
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
