import React, {useEffect, useMemo, useRef, useState} from 'react';
import {Calculator, Check, ChevronLeft, ChevronRight, Crosshair, Download, FileUp, Layers, MapPin, Maximize2, Pencil, ScanLine, CalendarDays, ArrowRight, Shapes, LocateFixed, Plus, X} from 'lucide-react';
import {csvCell,disciplines,download,num,sectionMetrics} from './model.js';
import {cadDisciplines} from './cadDiscipline.js';
import {drawingSources,serviceDiscipline} from './drawingSources.js';
import {canLocateSection} from './cadLinks.js';
import {normalizeLayer} from './cadIntelligence.js';
import {adoptTakeoff,byProximity,calculateTakeoff,exampleTakeoffProject,reservations,takeoffChanged,takeoffGroups,takeoffInventory,takeoffLock} from './takeoff.js';
import {drainage,drainageGroup,drainageName,drainageDetail,diameterKey,diameterLabel,diameters,selectInView,drainageColumns,drainageCells,manilhaRows,manilhaCells,manilhaColumns} from './takeoffDrainage.js';
import {ManilhaLine,ManilhaSummary,ManilhaEditor,SavedManilhas} from './Manilhas.jsx';
import {manilhaTotals} from './manilhas.js';
import {areaRows,createWorkArea} from './workAreas.js';
import {serviceLabel} from './serviceLabel.js';
import {mapLabels} from './sectionMap.js';
import OrderButtons from './OrderButtons.jsx';
import './takeoff.css';

const decimal=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
const objectRef=row=>[row.item,row.pair].filter(Boolean).map(item=>item.source.objectId||item.id).join(' + ');
const originalTitle=row=>drainageName(row)||(row.pair?'Par '+objectRef(row):row.item.label||row.item.name||objectRef(row));
const alias=(row,data)=>{
  const name=data.cadAliases?.[row.id]?.name;
  return typeof name==='string'?name.trim():'';
};
const title=(row,data)=>alias(row,data)||originalTitle(row);
const measurement=row=>decimal(row.quantity)+' '+row.unit+(Number.isFinite(drainage(row)?.lengthMeters)?' em planta':'');
const path=points=>'M'+points.map(([x,y])=>x.toFixed(4)+','+y.toFixed(4)).join('L')+(points.length===1?'h0':'');
const pageSize=15;
const isStreetArea=g=>g.unit==='m²' && /\b(?:RUAS?|VIAS?|SISTEMA VIARIO|LOGRADOUROS?)\b/.test(normalizeLayer(g.layer));
const groupPriority=g=>{
  if(['drenagem','agua','esgoto','energia'].includes(g.cadDiscipline)){
    if(g.rows[0].item.source.sourceType==='pipe'||g.kind==='Traçado de rede 2D'||g.rows[0].pair)return 3;
    if(g.unit==='un')return 2;
    return 0;
  }
  return isStreetArea(g)?4:0;
};
const sourceName=key=>cadDisciplines[key]||'Sem disciplina';
const blankDraft=group=>({
  name:'',street:'',service:'',discipline:serviceDiscipline(group.cadDiscipline),
  withService:!!serviceDiscipline(group.cadDiscipline)&&!['urbanismo','viario'].includes(group.cadDiscipline)
});
const destinationName=(s,labels)=>s.areaId?serviceLabel(s):[labels.get(s.id).name,s.discipline].filter(Boolean).join(' · ');


function exportReview(rows,held,selected,section,data) {
  const includeDrainage=rows.some(drainage);
  const pieces=manilhaRows(rows,data.manilhas);
  const records=[['Arquivo','Disciplina do projeto','Revisão','Camada','Tipo','Identificador CAD','Objeto','Grandeza XY','Unidade','Distância em metros','Outro trecho próximo','Reservado por','Marcado','Trecho em conferência',...(includeDrainage?drainageColumns:[]),...(pieces.size?manilhaColumns:[])]];
  for(const row of rows) records.push([row.file,sourceName(row.cadDiscipline),row.item.source.revision,row.layer,row.kind,objectRef(row),title(row,data),
    decimal(row.quantity),row.unit,row.distanceMeters==null?'':decimal(row.distanceMeters),row.sharedWith,
    held.get(row.id)?.name,selected.has(row.id)?'Sim':'Não',section?.name,...(includeDrainage?drainageCells(row):[]),...(pieces.size?manilhaCells(pieces.get(row.id)):[])]);
  download('levantamento-em-conferencia.csv','\uFEFF'+records.map(row=>row.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
}

function DrainageInfo({row,data,full=false,line}) {
  const annotation=drainage(row);
  if(!annotation)return null;
  const detail=drainageDetail(row,title(row,data),full);
  return <>
    {detail&&<small className="qty-hydro-note">{detail}</small>}
    <ManilhaLine line={line}/>
    {full&&typeof annotation.review==='string'&&annotation.review&&<small className="qty-hydro-check">{annotation.review}</small>}
    {full&&typeof annotation.source==='string'&&annotation.source&&<small>{annotation.source}</small>}
  </>;
}

function DrainageSelection({rows,data,pieces}){
  if(!rows.some(drainage))return null;
  if(rows.length===1)return <div className="qty-hydro-pick">
    <strong>{title(rows[0],data)}</strong>
    <DrainageInfo row={rows[0]} data={data} full line={pieces.get(rows[0].id)}/>
    {pieces.size>0&&<small>Arredondamento para cima, sem perdas adicionais.</small>}
  </div>;
  return <>
   <ManilhaSummary lines={[...pieces.values()]}/>
   <details className="qty-trace qty-hydro-pick">
    <summary>Dados de projeto · {rows.length} objetos</summary>
    {rows.map(row=><div key={row.id}><strong>{title(row,data)}</strong><DrainageInfo row={row} data={data} full line={pieces.get(row.id)}/></div>)}
   </details>
  </>;
}

function viewBox(objects,scale) {
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const object of objects) for(const [x,y] of object.points){
    x0=Math.min(x0,x); x1=Math.max(x1,x);
    y0=Math.min(y0,y); y1=Math.max(y1,y);
  }
  const pad=Math.max(6/scale,Math.max(x1-x0,y1-y0)*.09);
  return [x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad].join(' ');
}

function Drawing({data,group,section,selected,active,onHighlight,onToggle,held,busy,example,visible,baseIds,viewing,zoomBase,setZoomBase,pieces}) {
  const [framed,frame]=useState(false);
  const context=useMemo(()=>[...(data.lots||[]),...(data.roads||[])].map(o=>path(o.points)).join(''),[data]);
  const current=group.rows.find(r=>r.id===active);
  const marked=group.rows.filter(r=>selected.has(r.id));
  const zoomed=framed && marked.length>0 && !current;
  const base=group.rows.filter(r=>baseIds.has(r.id));
  const focused=zoomBase&&base.length>0;
  const box=viewBox(current?[current]:focused?base:zoomed?marked:group.rows,data.mapReference.metersPerUnit);
  const d=rows=>rows.map(r=>path(r.points)).join('');
  const width=group.unit==='un'?8:2;
  const paged=group.rows.length>300;
  const interactive=paged?visible:group.rows;
  const taken=group.rows.filter(r=>held.has(r.id)&&!selected.has(r.id)&&!baseIds.has(r.id));
  useEffect(()=>{if(!selected.size||active)frame(false);},[selected.size,active]);
  const linked=new Set((section?.takeoff?.items||[]).map(ref=>ref.id));
  const adopted=group.rows.filter(row=>linked.has(row.id)&&!selected.has(row.id));
  const pipes=group.rows.filter(r=>r.item.source.sourceType==='pipe');
  function objectTitle(r){
    const line=pieces.get(r.id);
    return [title(r,data),'ID '+objectRef(r),decimal(r.quantity)+' '+r.unit,
      line?.count&&(line.count+(line.count===1?' manilha':' manilhas')+(line.simulated?' (simulação)':' (estimativa)'))].filter(Boolean).join(' · ');
  }
  return <div className="qty-drawing">
    <svg viewBox={box} role="img" aria-label={'Planta da camada '+group.layer}>
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path vectorEffect="non-scaling-stroke" d={context} stroke="#bbc9cf" strokeWidth="1"/>
        {section?.points.length>1 && <path vectorEffect="non-scaling-stroke" d={path(section.points)} stroke="#ca6b12" strokeWidth="5.5" strokeDasharray="7 4"/>}
        <path vectorEffect="non-scaling-stroke" d={d(group.rows)} stroke="#3d658b" strokeWidth={width}/>
        {base.length>0&&<path className="qty-physical" vectorEffect="non-scaling-stroke" d={d(base)} stroke="#7253b7" strokeWidth={width+3} fill={group.unit==='m²'?'#7253b72e':'none'}/>}
        {adopted.length>0&&<path vectorEffect="non-scaling-stroke" d={d(adopted)} stroke="#ba6012" strokeWidth={width+1} strokeDasharray="6 3" fill={group.unit==='m²'?'#f6ab3733':'none'}/>}
        {taken.length>0&&<path vectorEffect="non-scaling-stroke" d={d(taken)} stroke="#8998a4" strokeWidth={width+1} strokeDasharray="5 3" fill={group.unit==='m²'?'#8998a42b':'none'}/>}
        <path vectorEffect="non-scaling-stroke" d={d(marked)} stroke="#00806c" strokeWidth={width+2} fill={group.unit==='m²'?'#00806c33':'none'}/>
        {pipes.length>0 && <path vectorEffect="non-scaling-stroke" d={pipes.map(r=>path([r.points[0]])+path([r.points.at(-1)])).join('')} stroke="#193c52" strokeWidth="7"/>}
        {example && !current && pipes.map(r=>{
          const [x,y]=r.points[0];
          return <text key={r.id} x={(x+r.points.at(-1)[0])/2} y={y-5} fontSize="3.6" fontWeight="600" textAnchor="middle" fill="#193c52">{decimal(r.quantity)} m</text>;
        })}
        {current?.pair && <path vectorEffect="non-scaling-stroke" d={d([current.item,current.pair])} stroke="#264056" strokeWidth="1.5"/>}
        {current && <path vectorEffect="non-scaling-stroke" d={path(current.points)} stroke="#125edf" strokeWidth={width+1} strokeDasharray={current.pair?'5 4':undefined}/>}
        {!busy && interactive.filter(r=>viewing||!held.has(r.id)||selected.has(r.id)).map(r=><path key={r.id} className="qty-hit"
          vectorEffect="non-scaling-stroke" d={path(r.points)} stroke="transparent" strokeWidth={group.unit==='m²'?2:15}
          fill={group.unit==='m²'?'transparent':'none'} onClick={()=>viewing?onHighlight(r.id):onToggle(r.id)}><title>{objectTitle(r)}</title></path>)}
      </g>
    </svg>
    {current||zoomed||focused?<button type="button" onClick={()=>{frame(false);setZoomBase(false);onHighlight('');}}><Maximize2 size={14}/> Ver camada</button>:
      marked.length>0&&<button type="button" onClick={()=>frame(true)}><LocateFixed size={14}/> Enquadrar seleção</button>}
    <div className="qty-key"><span>Camada</span>{!viewing&&<span>Seleção</span>}{base.length>0&&<span className="qty-base-key">Trecho salvo</span>}{adopted.length>0?<span>Meta atual</span>:section?.points.length>1&&<span>Trecho</span>}{taken.length>0&&<span className="qty-held">Vinculado</span>}{current && <span className="qty-focal">Em foco</span>}<b>{paged?'Toque nos objetos da página atual':viewing?'Toque para localizar':'Toque para marcar'}</b></div>
  </div>;
}

function Trace({section}) {
  const t=section.takeoff;
  if(!t || !Number.isFinite(t.target) || !Number.isFinite(t.base) || !Array.isArray(t.items)) return null;
  return <details className="qty-trace">
    <summary>Memória adotada · {decimal(t.target)} {t.unit}</summary>
    <strong>{t.cadDiscipline&&sourceName(t.cadDiscipline)+' · '}{t.file} · R{t.revision||1}</strong>
    <div>{t.layer} · {t.kind}</div>
    <div>{decimal(t.base)} {t.baseUnit}{t.width && ' × '+decimal(t.width)+' m'}{t.thickness && ' × '+decimal(t.thickness)+' m'}{t.factor && ' × '+decimal(t.factor)}</div>
    <div>{new Date(t.reviewedAt).toLocaleString('pt-BR')}</div>
    <div>IDs CAD · {t.items.map(i=>i.objectId||i.id).join(', ')}</div>
    {t.sha256 && <div>SHA-256 · {t.sha256}</div>}
  </details>;
}

function Review({data,group,area,section,destinationsLabel,held,onAction,onSave,example,destinations,onDestination,busy,setBusy,baseIds,zoomBase,setZoomBase,onSaved,hasServices}) {
  const resultPanel=useRef(null);
  const [draft,editDraft]=useState(()=>blankDraft(group));
  const creating=!example&&!area;
  const viewing=!!area&&!section;
  const definesOutline=!example&&!!section&&!area?.selection&&!!(section.areaId||(!data.demo&&section.discipline));
  const areaOnly=creating&&!draft.withService;
  const [selected,setSelected]=useState(new Set()),[active,setActive]=useState(''),[page,setPage]=useState(0);
  const [diameter,setDiameter]=useState('');
  const [fields,setFields]=useState({width:'',thickness:'',factor:''});
  const linked=new Set((section?.takeoff?.items||[]).map(ref=>ref.id));
  const initialRows=group.rows.filter(row=>linked.has(row.id));
  const canRestore=initialRows.length>0&&initialRows.length===section?.takeoff?.count&&!example;
  function loadGoal(){
    const params=section.takeoff;
    filterDiameter('');
    setFields(Object.fromEntries(['width','thickness','factor'].map(k=>[k,params[k]==null?'':String(params[k]).replace('.',',')])));
    changeSelection(initialRows.map(r=>r.id));
  }
  const [confirmed,setConfirmed]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  const picked=group.rows.filter(row=>selected.has(row.id));
  // A diameter is a display filter within a layer, never a new takeoff group.
  const options=diameters(group.rows);
  const pieces=manilhaRows(group.rows,data.manilhas);
  const pickedPieces=manilhaRows(picked,data.manilhas);
  const totals=manilhaTotals(pickedPieces.values());
  const filter=options.includes(diameter)?diameter:'';
  const shown=filter?group.rows.filter(r=>diameterKey(r)===filter):group.rows;
  const eligible=shown.filter(r=>!held.has(r.id));
  const visible=shown.slice(page*pageSize,(page+1)*pageSize);
  const hiddenCount=filter?picked.filter(r=>diameterKey(r)!==filter).length:0;
  const clearVisible=shown.some(r=>held.has(r.id)&&selected.has(r.id))||
    (eligible.length>0&&eligible.every(r=>selected.has(r.id)));
  const heading=group.descriptor;
  const suggested=picked.length===1?alias(picked[0],data):'';
  const name=draft.name;
  const occupied=picked.find(row=>held.has(row.id));
  const lock=occupied?'Objeto já vinculado a '+held.get(occupied.id).name+'. Desmarque-o para continuar.':
    creating?'':takeoffLock(data,section);
  const needsDetails=creating&&(!name.trim()||(!areaOnly&&!draft.discipline));
  let result,issue;
  // Conversions belong to a service, never to the underlying layout.
  const dimensionsInUse=areaOnly?{}:fields;
  try { result=calculateTakeoff(picked,dimensionsInUse); } catch(e){ issue=e.message; }
  // Changing the destination must preserve checked rows and invalidate consent.
  const reviewKey=JSON.stringify([section?.id,section?.target,section?.unit,section?.name,name,draft.discipline,draft.street,draft.service,draft.withService,group.key]);
  const reviewed=confirmed===reviewKey;
  useEffect(()=>{
    setConfirmed(false);
    setError('');
    setSuccess('');
  },[section?.id,section?.name]);
  function resetConfirmation(){
    setConfirmed(false);setError('');setSuccess('');
  }
  function changeSelection(ids){
    resetConfirmation();
    setZoomBase(false);
    setSelected(new Set(ids));
  }
  function toggle(id){
    const ids=new Set(selected);
    if(ids.has(id)) ids.delete(id); else ids.add(id);
    changeSelection(ids);
  }
  function filterDiameter(value){
    setDiameter(value);setPage(0);setActive('');setZoomBase(false);
  }
  function updateDraft(key,value){
    resetConfirmation();
    editDraft({...draft,[key]:value});
  }
  function showGoal(){
    const panel=resultPanel.current;
    panel.scrollIntoView({block:'start'});
    panel.querySelector(creating?'input[name=sectionName]':'.qty-dimensions input, .qty-check input')?.focus({preventScroll:true});
  }
  function dimension(name,label,example){
    return <label>{label}<input disabled={busy} inputMode="decimal" placeholder={example} value={fields[name]} onChange={e=>{
      setFields({...fields,[name]:e.target.value}); resetConfirmation();
    }}/></label>;
  }
  async function save(){
    setBusy(true);setError('');setSuccess('');
    try{
      const selection={ids:[...selected],...dimensionsInUse,reviewed};
      const next=creating?createWorkArea(data,{...draft,name,service:areaOnly?'':draft.service,discipline:areaOnly?'':draft.discipline},selection):
        adoptTakeoff(data,{...selection,sectionId:section.id});
      const saved=areaOnly?null:creating?next.sections.at(-1):next.sections.find(s=>s.id===section.id);
      const areaId=creating?next.workAreas.at(-1).id:saved.areaId||saved.id;
      const action=(areaOnly?'Trecho definido':creating?'Trecho criado com meta':definesOutline?'Contorno e meta definidos':'Meta atualizada')+' · '+(areaOnly?name:serviceLabel(saved))+' · '+group.file+' · '+group.layer+' · '+decimal(result.target)+' '+result.unit;
      await onSave(next,action);
      changeSelection([]);
      setFields({width:'',thickness:'',factor:''});
      editDraft(blankDraft(group));
      if(example)setSuccess('Meta simulada apenas neste exemplo. Consulte a memória adotada.');
      else onSaved(areaId,saved?.id,areaOnly?'Trecho salvo.':(creating?'Trecho criado com meta de ':definesOutline?'Contorno salvo e meta definida em ':'Meta atualizada para ')+decimal(saved.target)+' '+saved.unit);
    } catch(e){setError(e.message);}
    finally {setBusy(false);}
  }
  useEffect(()=>{if(zoomBase){setActive('');setDiameter('');setPage(0);}},[zoomBase]);
  function highlightRow(id){
    if(id&&filter&&!shown.some(r=>r.id===id))filterDiameter('');
    setZoomBase(false);
    setActive(id);
  }
  const highlight=group.rows.find(r=>r.id===active);
  return <>
    <div className="qty-panel qty-inspect">
      <div className="qty-heading">
        <div><h3>{heading||group.layer}</h3><small>{heading&&group.layer+' · '}{group.kind} · {decimal(filter?shown.reduce((n,r)=>n+r.quantity,0):group.total)} {group.unit} no filtro</small>
          {!example&&<small className="qty-origin">{sourceName(group.cadDiscipline)} · {group.file} · R{group.rows[0].item.source.revision||1}</small>}
        </div>
        <button type="button" onClick={()=>exportReview(shown,held,selected,section||area,data)} title="Exportar objetos do filtro atual"><Download size={16}/> CSV</button>
      </div>
      {options.length>1&&<label className="qty-diameter">Diâmetro
        <select value={filter} disabled={busy} onChange={e=>filterDiameter(e.target.value)}>
          <option value="">Todos</option>
          {options.map(value=><option key={value} value={value}>{diameterLabel(value)}</option>)}
        </select>
      </label>}
      {pieces.size>0&&<ManilhaEditor {...{data,onSave,busy,setBusy}} sizes={options}/>}
      <Drawing {...{data,selected,section,active,held,busy,example,visible,baseIds,viewing,zoomBase,setZoomBase,pieces}} group={{...group,rows:shown}} onHighlight={highlightRow} onToggle={toggle}/>
      {!example && !viewing && selected.size>0 && <div className="qty-forward">
        <div aria-live="polite"><small>{selected.size} {selected.size===1?'objeto marcado':'objetos marcados'}</small>
          <strong>{result?decimal(result.target)+' '+result.unit:'Confira o cálculo'}</strong>
          {totals.count>0&&<small>{totals.count} {totals.count===1?'manilha':'manilhas'} · {data.manilhas?'estimativa':'simulação'}{totals.pending>0?' parcial':''}</small>}
          {picked.length===1&&drainage(picked[0])&&<small>{title(picked[0],data)}</small>}
        </div>
        <button type="button" className="qty-primary" disabled={busy} onClick={showGoal}>{creating?'Conferir trecho':'Usar como meta de execução'} <ArrowRight size={15}/></button>
      </div>}
      {!!hiddenCount&&<div className="qty-hydro-hidden" role="status">
        {hiddenCount===1?'1 objeto marcado fora do filtro.':hiddenCount+' objetos marcados fora do filtro.'}
        <button type="button" onClick={()=>filterDiameter('')}>Mostrar todos</button>
      </div>}
      {highlight && <div className="qty-focus">
        <strong>{title(highlight,data)} · {measurement(highlight)}</strong>
        <DrainageInfo row={highlight} data={data} full line={pieces.get(highlight.id)}/>
        <span>{highlight.file} · R{highlight.item.source.revision||1} · ID {objectRef(highlight)}</span>
        {highlight.sharedWith && <span>Também próximo de {highlight.sharedWith}</span>}
      </div>}
      <div className="qty-heading">
        <strong>{num(shown.length)} {shown.length===1?'objeto':'objetos'}</strong>
        {viewing?<span className="qty-base-badge">Consulta do trecho</span>:<button type="button" disabled={(!eligible.length&&!clearVisible)||busy} onClick={()=>changeSelection(selectInView(selected,clearVisible?shown:eligible,clearVisible))}>
          {clearVisible?(filter?'Desmarcar filtrados':'Limpar seleção'):(filter?'Marcar filtrados':'Marcar disponíveis')}
        </button>}
      </div>
      <div className="qty-items">
        {visible.map(row=>{
          const base=baseIds.has(row.id);
          const owner=base?null:held.get(row.id);
          return <div key={row.id} className={'qty-item'+(active===row.id?' focused':'')+(base?' qty-in-area':'')+(selected.has(row.id)?' marked':'')}>
            <label>
              {!viewing&&<input type="checkbox" checked={selected.has(row.id)} disabled={(!!owner&&!selected.has(row.id))||busy} onChange={()=>toggle(row.id)}/>}
              <span>{title(row,data)}
                <DrainageInfo row={row} data={data} line={pieces.get(row.id)}/>
                <small>ID {objectRef(row)}{base?' · Neste trecho':owner?' · Já vinculado a '+owner.name:row.distanceMeters!=null?' · '+decimal(row.distanceMeters)+' m do trecho'+(row.sharedWith?' · compartilhado':''):''}</small>
              </span>
            </label>
            <strong>{measurement(row)}</strong>
            {!example && <button type="button" disabled={busy} title="Renomear objeto" aria-label={'Renomear objeto '+title(row,data)} onClick={()=>onAction({type:'renameCad',id:row.id,objectName:originalTitle(row)})}><Pencil size={15}/></button>}
            <button type="button" title="Destacar na planta" aria-label={'Destacar '+title(row,data)} aria-pressed={active===row.id} onClick={()=>highlightRow(active===row.id?'':row.id)}><Crosshair size={17}/></button>
          </div>;
        })}
      </div>
      {shown.length>pageSize && <div className="qty-heading">
        <button type="button" aria-label="Página anterior" disabled={!page} onClick={()=>{setPage(page-1);setActive('');}}><ChevronLeft size={16}/></button>
        <small>{page+1} de {Math.ceil(shown.length/pageSize)}</small>
        <button type="button" aria-label="Próxima página" disabled={(page+1)*pageSize>=shown.length} onClick={()=>{setPage(page+1);setActive('');}}><ChevronRight size={16}/></button>
      </div>}
    </div>
    <div className="qty-panel qty-result" ref={resultPanel}>
      {viewing?<SavedObjects {...{data,area,group,baseIds,highlightRow,pieces}}/>:<>
      <h3>{creating?<><Shapes size={17}/> Dados do trecho</>:<><Calculator size={17}/> Meta de execução</>}</h3>
      {creating && <div className="qty-value" aria-live="polite">
        <span>{selected.size} de {group.rows.length} objetos marcados</span>
        <strong>{picked.length?decimal(picked.reduce((n,r)=>n+r.quantity,0))+' '+group.unit:'—'}</strong>
        <span>{picked.length?'Geometria do trecho':'Marque os objetos na planta ou na lista.'}</span>
      </div>}
      <DrainageSelection data={data} rows={picked} pieces={pickedPieces}/>
      {!!hiddenCount&&<p className="qty-alert">O total inclui {hiddenCount===1?'1 objeto marcado':hiddenCount+' objetos marcados'} fora do filtro de diâmetro.</p>}
      {success && <p className="qty-saved" role="status">{success}</p>}
      {creating && <div className="qty-create">
        <label>Nome do trecho<input name="sectionName" required maxLength={200} disabled={busy} placeholder="Ex. Acesso norte" value={name} onChange={e=>updateDraft('name',e.target.value)}/></label>
        {suggested && name!==suggested&&<button type="button" className="qty-copy" disabled={busy} onClick={()=>updateDraft('name',suggested)}>Usar nome do objeto · {suggested}</button>}
        <label>Rua ou setor (opcional)<input name="areaStreet" maxLength={200} disabled={busy} value={draft.street} onChange={e=>updateDraft('street',e.target.value)}/></label>
        <label className="qty-service-check">
          <input type="checkbox" name="withService" checked={draft.withService} disabled={busy} onChange={e=>updateDraft('withService',e.target.checked)}/>
          <span>Incluir o primeiro serviço<small>{areaOnly?'Você pode definir serviços e metas depois.':'A meta usará os objetos marcados.'}</small></span>
        </label>
        {!areaOnly&&<>
          <label>Disciplina do serviço<select name="discipline" required disabled={busy} value={draft.discipline} onChange={e=>updateDraft('discipline',e.target.value)}>
            <option value="">Escolha a disciplina</option>
            {disciplines.map(d=><option key={d}>{d}</option>)}
          </select></label>
          <label>Serviço ou etapa (opcional)<input name="service" maxLength={200} placeholder="Ex. Execução da sub-base" disabled={busy} value={draft.service} onChange={e=>updateDraft('service',e.target.value)}/></label>
        </>}
      </div>}
      {section && <div className="qty-target"><span>{destinationsLabel||section.name}</span>
        <strong>{section.needsQuantityReview?'Meta em conferência':'Meta atual · '+decimal(section.target)+' '+section.unit}</strong>
        {section.takeoff && <Trace section={section}/>}
        {canRestore?<button type="button" disabled={busy} onClick={loadGoal}>Revisar objetos da meta</button>:section.takeoff&&!example&&<button type="button" disabled={busy} onClick={()=>{
          resetConfirmation();onDestination(section.id,true);
        }}>Localizar meta na camada</button>}
        {!example && <p className={definesOutline?'qty-alert':''}>{definesOutline?'Ao salvar, os objetos também definirão o contorno físico deste trecho.':'Esta medição altera somente a meta do serviço. O contorno salvo permanece o mesmo.'}</p>}
      </div>}
      {(!success||selected.size>0) && <>
      {!areaOnly&&<div className="qty-value" aria-live="polite">
        <span>{creating?'Meta do serviço':selected.size+' de '+group.rows.length+' objetos selecionados'}</span>
        <strong>{result?decimal(result.target)+' '+result.unit:'—'}</strong>
        {result && (result.width||result.thickness||result.factor) && <span>{decimal(result.base)} {result.baseUnit}{result.width && ' × '+fields.width+' m'}{result.thickness && ' × '+fields.thickness+' m'}{result.factor && ' × '+fields.factor}</span>}
      </div>}
      {group.rows[0].pair && <p className="qty-alert">Eixo estimado de duas linhas paralelas. Confira se são bordas do mesmo tubo. {!group.rows.some(drainage)&&'O diâmetro e a declividade dependem do projeto.'}</p>}
      {group.unit==='m'&&group.rows.some(r=>Number.isFinite(drainage(r)?.lengthMeters))&&<p>A meta usa o comprimento medido em planta. {pieces.size?'A estimativa de manilhas prioriza a extensão de projeto.':'A extensão indicada no projeto serve para conferência.'}</p>}
      {group.unit==='un' && group.rows[0].item.source.entityType==='INSERT' && <p className="qty-alert">Cada inserção de bloco vale uma ocorrência. Confira a função e o tipo de dispositivo.</p>}
      {group.kind==='Traçado de rede 2D' && <p className="qty-alert">Confirme que cada linha representa o eixo da rede e descarte bordas ou traços de símbolos.</p>}
      {group.kind.endsWith('a conferir')&&<p className="qty-alert">Confira a função dos objetos no desenho. A medida considera apenas a geometria selecionada em planta.</p>}
      {group.unit==='m²' && <p>Área bruta de contornos fechados em planta. Confira recortes e ilhas internas antes de usar.</p>}
      {!areaOnly&&group.unit!=='un' && <>
        <div className="qty-dimensions">
          {group.unit==='m' && dimension('width','Largura (m)','Opcional')}
          {dimension('thickness','Espessura (m)','Opcional')}
          {dimension('factor','Fator','Opcional')}
        </div>
        <small>Medidas horizontais em XY. A espessura uniforme converte área em volume. O fator multiplica o resultado.</small>
      </>}
      {picked.some(r=>r.sharedWith) && <p className="qty-alert">Há objetos próximos de mais de um trecho. A adoção usa o objeto inteiro.</p>}
      {(lock || issue) ? (lock||!creating||picked.length>0)&&<p>{lock||issue}</p> : <label className="qty-check">
        <input type="checkbox" checked={reviewed} disabled={busy} onChange={e=>setConfirmed(e.target.checked?reviewKey:false)}/>
        {areaOnly?'Conferi os objetos e os limites do trecho.':definesOutline?'Conferi o contorno físico e a nova meta do serviço.':creating?'Conferi a revisão, os objetos inteiros e o cálculo da meta do novo trecho.':'Conferi a revisão, os objetos inteiros e o cálculo para substituir a meta deste trecho.'}
      </label>}
      {error && <p role="alert" className="qty-alert">{error}</p>}
      {needsDetails&&reviewed&&<p>{!name.trim()?'Informe o nome do trecho.':'Escolha a disciplina do serviço.'}</p>}
      <button className="qty-primary" type="button" disabled={!!lock||!!issue||needsDetails||!reviewed||busy} onClick={save}><Check size={16}/>{busy?'Salvando…':example?'Simular meta':creating?'Salvar trecho':definesOutline?'Salvar contorno e meta':'Adotar como meta'}</button></>}
      {section && !example && <button type="button" disabled={busy} onClick={()=>onAction({type:'section',id:section.id,sectionId:section.id})}>Abrir trecho</button>}
      {creating&&hasServices&&<details className="qty-trace">
        <summary>Usar a seleção em um serviço existente</summary>
        <label>Destino da meta<select name="existingService" value="" disabled={busy} onChange={e=>onDestination(e.target.value)}>{destinations}</select></label>
      </details>}
      </>}
    </div>
  </>;
}

function SavedObjects({data,area,group,baseIds,highlightRow,pieces}) {
  const selection=area.selection;
  const rows=group.rows.filter(row=>baseIds.has(row.id));
  return <>
    <h3><Shapes size={17}/> Objetos do trecho</h3>
    {selection?<div className="qty-value">
      <span>{selection.layer} · {selection.count} {selection.count===1?'objeto':'objetos'}</span>
      <strong>{decimal(selection.base)} {selection.baseUnit}</strong>
      <span>{selection.file} · R{selection.revision||1}</span>
    </div>:<p>Este trecho ainda não tem objetos vinculados.</p>}
    {rows.length>0?<div className="qty-refs">
      {rows.map(row=><button key={row.id} type="button" onClick={()=>highlightRow(row.id)}>
        <span>{title(row,data)}<DrainageInfo row={row} data={data} line={pieces.get(row.id)}/><small>ID {objectRef(row)} · {measurement(row)}</small></span>
        <Crosshair size={16}/>
      </button>)}
    </div>:selection&&<p>Use “Realçar contorno” para localizar os objetos na camada de origem.</p>}
    <p>{area.services.length?'Escolha o serviço no topo para conferir a meta ou usar outra medição.':'Adicione um serviço para medir a meta de execução deste trecho.'}</p>
  </>;
}

function SavedArea({area,section,data,onAction,onSave,onLocate,canLocate,receipt,inventory}) {
  const t=area.selection;
  const service=section||area.services.length===1&&area.services[0];
  const canReport=service&&!service.needsQuantityReview&&sectionMetrics(data,service).reported+1e-7<service.target;
  return <div className="qty-panel qty-summary">
    <div className="qty-identity">
      <span>{area.code}</span>
      <div><h3>{area.name}</h3><small>{[area.street,t?.layer,t&&(t.count+(t.count===1?' objeto':' objetos'))].filter(Boolean).join(' · ')}</small>
        {t&&<small>{t.cadDiscipline&&sourceName(t.cadDiscipline)+' · '}{t.file} · R{t.revision||1}</small>}
      </div>
      {t?<strong>{decimal(t.base)} {t.baseUnit}</strong>:<small>Sem contorno medido</small>}
      <OrderButtons key={area.id} data={data} area={area} onSave={onSave}/>
    </div>
    {receipt&&<p className="qty-saved" role="status">{receipt}</p>}
    <SavedManilhas data={data} area={area} inventory={inventory.rows}/>
    <div className="qty-actions">
      <button type="button" className="qty-primary" onClick={()=>onAction({type:'schedule',areaId:area.id})}><CalendarDays size={15}/>Planejar</button>
      {canReport&&<button type="button" onClick={()=>onAction({type:'entry',sectionId:service.id})}><Plus size={15}/>Registrar execução</button>}
      <button type="button" onClick={()=>onAction({type:'budget',areaId:area.id})}><Calculator size={15}/>Orçar trecho</button>
      <button type="button" onClick={()=>onAction({type:'areaMap',id:area.id})}><MapPin size={15}/>Ver na planta</button>
      <button type="button" onClick={()=>onAction({type:'addService',id:area.id})}><Plus size={15}/>Adicionar serviço</button>
      <button type="button" onClick={()=>onAction({type:'renameArea',id:area.id})}><Pencil size={15}/>Renomear trecho</button>
      {t&&<button type="button" onClick={onLocate} disabled={!canLocate}><LocateFixed size={15}/>Realçar contorno</button>}
    </div>
    {t&&!canLocate&&<p className="qty-alert">Confira a revisão da camada de origem. A seleção salva não corresponde ao desenho atual.</p>}
  </div>;
}

function Workspace({data,onSave,onAction,focusId,sourceRequest,example=false,defining=false}) {
  const inventory=useMemo(()=>takeoffInventory(data),[data]);
  const files=useMemo(()=>{
    const index=new Map(drawingSources(data).map(f=>[f.fileId,f]));
    for(const row of inventory.rows)if(!index.has(row.fileId)){
      index.set(row.fileId,{fileId:row.fileId,name:row.file,discipline:row.cadDiscipline,revision:row.item.source.revision||1});
    }
    return index;
  },[data,inventory]);
  const [busy,setBusy]=useState(false);
  const [target,setTarget]=useState(focusId||''),[radius,setRadius]=useState(example?'10':''),[query,setQuery]=useState(''),[key,setKey]=useState('');
  const [zoomBase,setZoomBase]=useState(false),[receipt,setReceipt]=useState('');
  const [radiusVersion,resetSelection]=useState(0);
  const container=useRef(null);
  const areas=useMemo(()=>areaRows(data),[data]);
  const area=target?areas.find(a=>a.id===target||a.services.some(s=>s.id===target)):null;
  const hasServices=areas.some(a=>a.services.length>0);
  const section=area?.services.find(s=>s.id===target);
  const [file,setFile]=useState(()=>sourceRequest?.fileId||section?.takeoff?.fileId||area?.selection?.fileId||'');
  const [category,setCategory]=useState(()=>files.get(file)?.discipline||sourceRequest?.discipline||'');
  const categories=new Set([...files.values()].map(f=>f.discipline||'outros'));
  const available=[...files.values()].filter(f=>!category||(f.discipline||'outros')===category);
  function showFile(id,discipline=files.get(id)?.discipline||''){
    setFile(id);setCategory(discipline);
    setQuery('');setKey('');setZoomBase(false);resetSelection(n=>n+1);
  }
  function filterFile(id,discipline){
    showFile(id,discipline);
    // While inspecting an outline, changing the drawing starts a fresh
    // stretch. An existing service can be measured on a different drawing.
    if(area&&!section){setTarget('');setReceipt('');}
  }
  const located=canLocateSection(data,section);
  const labels=useMemo(()=>mapLabels(data),[data]);
  const destinations=<>
    <option value="">{example?'Conferir sem vincular':'Escolha um serviço'}</option>
    {areas.flatMap(a=>a.services.map(s=><option key={s.id} value={s.id}>{a.code} · {destinationName(s,labels)}</option>))}
  </>;
  const sourceRows=useMemo(()=>inventory.rows.filter(row=>file?row.fileId===file:
    !category||(row.cadDiscipline||'outros')===category),[inventory,file,category]);
  const nearby=useMemo(()=>byProximity(data,section,sourceRows,located && radius?Number(radius):null),[data,section,sourceRows,located,radius]);
  const held=useMemo(()=>reservations(data,section?.id||area?.id,inventory.rows),[data,section,area,inventory]);
  const groups=takeoffGroups(nearby).map(g=>({...g,descriptor:drainageGroup(g.rows)}))
    .filter(g=>normalizeLayer(g.layer+' '+g.kind+' '+g.descriptor).includes(normalizeLayer(query)));
  if(!example)groups.sort((a,b)=>groupPriority(b)-groupPriority(a));
  const t=area?.selection;
  const canLocate=!!t&&!takeoffChanged({unit:t.unit,target:t.target,takeoff:t},inventory.rows);
  const baseIds=useMemo(()=>new Set(canLocate?t.items.map(ref=>ref.id):[]),[t,canLocate]);
  const firstRef=section?.takeoff?.items?.[0]?.id||t?.items?.[0]?.id;
  const adoptedGroup=firstRef&&groups.find(g=>g.rows.some(r=>r.id===firstRef));
  const group=groups.find(g=>g.key===key)||adoptedGroup||(example && groups.find(g=>g.unit==='m' && g.rows[0].item.source.sourceType==='pipe'))||groups[0];
  function openTarget(id){
    setTarget(id);setReceipt('');setZoomBase(false);
    setRadius('');
    const next=id&&areas.find(a=>a.id===id||a.services.some(s=>s.id===id));
    const origin=next?.services?.find(s=>s.id===id)?.takeoff||next?.selection;
    if(origin?.fileId)showFile(origin.fileId);
    else showFile(file,category);
  }
  const incoming=useRef(focusId);
  useEffect(()=>{
    if(incoming.current===focusId)return;
    incoming.current=focusId;
    if((focusId||'')!==target)openTarget(focusId||'');
  },[focusId,target]);
  function onDestination(id,locate=false){
    if(locate)return openTarget(id);
    if(group)setKey(group.key);
    setTarget(id);setRadius('');setReceipt('');setZoomBase(false);
  }
  function locateArea(){
    const row=inventory.rows.find(r=>baseIds.has(r.id));
    if(!row)return;
    showFile(row.fileId);setRadius('');setKey(row.group);setZoomBase(true);
    requestAnimationFrame(()=>container.current?.querySelector('.qty-inspect')?.scrollIntoView({block:'start'}));
  }
  function onSaved(id,sectionId,message){
    openTarget(sectionId||id);
    showFile(group.fileId);
    setReceipt(message);
    onAction({type:'areaSaved',id,...(sectionId&&{sectionId})});
    requestAnimationFrame(()=>container.current?.querySelector('.qty-summary')?.scrollIntoView({block:'start'}));
  }
  const outdated=takeoffChanged(section,inventory.rows);
  const importButton=<button type="button" className="qty-primary" onClick={()=>onAction({type:'import'})}><FileUp size={16}/> Importar projeto</button>;
  const cancelButton=<button type="button" onClick={()=>onAction({type:'sections'})}><X size={15}/> Cancelar</button>;
  const header=<>
    <div className="qty-panel qty-filters" inert={busy||undefined}>
      {!example&&<label>Disciplina do projeto<select name="drawingDiscipline" value={category} onChange={e=>{
        const next=e.target.value;
        const matches=[...files.values()].filter(f=>(f.discipline||'outros')===next);
        filterFile(matches.length===1?matches[0].fileId:'',next);
      }}>
        <option value="">Todas as disciplinas</option>
        {Object.entries(cadDisciplines).filter(([k])=>categories.has(k)).map(([k,label])=><option key={k} value={k}>{label}</option>)}
      </select></label>}
      <label>Projeto de origem<select name="drawingFile" value={file} onChange={e=>filterFile(e.target.value,category)}>
        <option value="">{category?'Todos da disciplina':'Todos os arquivos'}</option>
        {file&&!files.has(file)&&<option value={file} disabled>Arquivo indisponível</option>}
        {available.map(f=><option key={f.fileId} value={f.fileId}>{f.name} · R{f.revision}</option>)}
      </select></label>
      {example?<label>Trecho de destino<select value={target} onChange={e=>onDestination(e.target.value)}>{destinations}</select></label>:<>
        <label>Trecho<select name="areaTarget" value={area?.id||''} onChange={e=>openTarget(e.target.value)}>
          <option value="">Novo trecho</option>
          {areas.map(a=><option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
        </select></label>
        {area?.services.length>0&&<label>Serviço para medir<select name="goalTarget" value={section?.id||area.id} onChange={e=>openTarget(e.target.value)}>
          {!area.legacy&&<option value={area.id}>Ver contorno do trecho</option>}
          {area.services.map(s=><option key={s.id} value={s.id}>{destinationName(s,labels)}</option>)}
        </select></label>}
      </>}
      {(section||example)&&<label>Proximidade<select disabled={!located} value={located?radius:''} onChange={e=>{setRadius(e.target.value);setZoomBase(false);resetSelection(n=>n+1);}}>
        <option value="">Toda a planta</option>
        {[1,2,5,10,20,50].map(n=><option key={n} value={n}>Até {n} m</option>)}
      </select></label>}
      {example?importButton:area?<button type="button" onClick={()=>openTarget('')}><Plus size={16}/>Novo trecho</button>:defining?cancelButton:<button type="button" onClick={()=>onAction({type:'map'})}><MapPin size={16}/>Planta</button>}
    </div>
    {area&&!example?<div inert={busy||undefined}>
      <SavedArea {...{area,section,data,onAction,onSave,canLocate,receipt,inventory}} onLocate={locateArea}/>
    </div>:!example&&!!inventory.rows.length&&<div className="qty-instructions" inert={busy||undefined}><Shapes size={20}/><span>Marque os objetos do trecho na planta ou na lista.<small>Use uma camada por vez. O lápis permite renomear cada objeto nesta obra.</small></span>{importButton}</div>}
  </>;
  return <div ref={container} className={'qty-work'+(example?'':' qty-defining')} aria-busy={busy}>
    {header}
    {!inventory.rows.length?<div className="qty-panel qty-empty">
      <ScanLine size={34}/><h3>Escolha um projeto para definir o trecho</h3>
      <p>{inventory.metric?'Nenhum eixo, rede, dispositivo ou contorno elegível. Revise as camadas e os objetos importados.':'Importe uma base CAD em coordenadas projetadas e confira a unidade para medir em planta.'}</p>
      {importButton}
    </div>:<>
    {outdated && <div className="qty-alert" role="alert">A meta ou o desenho mudou desde o último levantamento deste trecho. Confira a memória antes de planejar.</div>}
    {radius && located && <p>A proximidade considera a menor distância em planta. Os objetos são considerados por inteiro, inclusive quando cruzam outros trechos.</p>}
    <div className="qty-layout">
      <div className="qty-panel qty-layers" inert={busy||undefined}>
        <h3><Layers size={17}/> Camadas · {groups.length}</h3>
        <input type="search" aria-label="Buscar camada ou tipo" placeholder="Buscar camada ou tipo" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="qty-groups">
          {groups.map(g=><button type="button" key={g.key} aria-pressed={group.key===g.key} onClick={()=>{setZoomBase(false);setKey(g.key);}}>
            <small>{g.cadDiscipline&&sourceName(g.cadDiscipline)+' · '}{g.file} · R{g.rows[0].item.source.revision||1}</small>
            <strong>{g.descriptor||g.layer}</strong>
            <span>{g.descriptor?g.layer:g.kind} · {g.rows.length}</span>
            <b>{decimal(g.total)} {g.unit}</b>
          </button>)}
        </div>
        <small>Totais brutos por camada. Na obra, {num(inventory.skipped)} elementos de apoio, repetidos ou sem geometria elegível ficaram de fora.</small>
      </div>
      {group?<Review destinationsLabel={section&&destinationName(section,labels)} key={JSON.stringify([group.key,group.cadDiscipline,radiusVersion])} {...{data,group,section,onAction,onSave,held,example,destinations,onDestination,busy,setBusy,area,baseIds,zoomBase,setZoomBase,onSaved,hasServices}}/>:<div className="qty-panel qty-empty">
        {!sourceRows.length&&file?<><p>Este projeto não tem objetos disponíveis para medir. Confira as camadas e a revisão importada.</p>
          <button type="button" onClick={()=>onAction({type:'projects'})}>Projetos e arquivos</button></>:<p>Nenhum objeto neste filtro.</p>}
        <button type="button" onClick={()=>{setRadius('');showFile('');}}>Limpar filtros</button></div>}
    </div>
    </>}
  </div>;
}

function Example({onAction}) {
  const [sample,setSample]=useState(exampleTakeoffProject);
  const [version,setVersion]=useState(0);
  return <>
    <div className="qty-work qty-example">
      <div className="qty-panel qty-heading">
        <div>
          <h3>Simulação com dados fictícios</h3>
          <p>Selecione os condutos da Rua A para conferir a metragem. As alterações ficam só neste exemplo e são descartadas ao sair.</p>
        </div>
        <button type="button" onClick={()=>{setSample(exampleTakeoffProject());setVersion(n=>n+1);}}>Reiniciar exemplo</button>
      </div>
    </div>
    <Workspace key={version} data={sample} onAction={onAction} example focusId={sample.sections[0].id} onSave={async next=>setSample(next)}/>
  </>;
}

export default function Takeoff(props) {
  const {data}=props;
  if(!props.defining && data.demo===true && !data.mapReference && !data.cadSources?.length && !data.cadDetails?.length &&
     !data.lots?.some(r=>r.source) && !data.roads?.some(r=>r.source)) return <Example onAction={props.onAction}/>;
  return <Workspace key={props.defining?'define':'takeoff'} {...props}/>;
}
