import React,{useEffect,useMemo,useRef,useState} from 'react';
import {MapPin,LocateFixed,Settings2,Flag,NotebookPen,Crosshair,X,ScanLine,Check} from 'lucide-react';
import {areaRows} from './areaSchema.js';
import {drawingAreas,drawingSources,sourceLabel} from './drawingSources.js';
import {num,quantityText,sectionMetrics} from './model.js';
import {resolveCRS} from './geoReference.js';
import {metricPlan,canLocate,comparePoint,freshFix,geoLabel,mapLocation,pointOnPlan,watchLocation} from './geoRecords.js';
import {createFieldIndex,matchField,MAX_ACCURACY_M} from './fieldMatch.js';
import SectionWorkspace from './SectionWorkspace.jsx';
import FieldReference from './FieldReference.jsx';
import OrthoControls from './OrthoLayer.jsx';
import {OccurrenceList} from './Occurrences.jsx';
import './fieldMap.css';

function fieldPins(data){
  const pins=[];
  function add(geo,record,label,occurrence){
    const point=pointOnPlan(data,geo);
    if(!point)return;
    const color=occurrence?(record.status==='open'?'#ba5208':'#237866'):'#6c4bbb';
    pins.push({point,geo,label,record,occurrence,color});
  }
  for(const e of data.entries){
    const name=e.activity||e.note||'Execução';
    add(e.geo,e,name,false);
    for(const file of e.attachments||[])if(file.geo)
      add(file.geo,e,'Foto · '+file.name,false);
  }
  for(const item of data.occurrences||[])add(item.geo,item,item.title,true);
  return pins;
}

const transform=([x,y],scale)=>'translate('+x+' '+y+') scale('+1/scale+')';
function FieldOverlay({fix,target,stored,scale,pins,open,picking,refScale}){
  const from=fix&&[fix.x,fix.y],to=target&&[target.x,target.y];
  return <g className="field-markers" pointerEvents="none">
    {pins.map(({point,color,label,occurrence,record,geo},i)=>
      <g key={i} transform={transform(point,scale)} role="button" tabIndex={picking?-1:0}
        aria-label={(occurrence?'Ocorrência':'Diário')+' · '+label} pointerEvents={picking?'none':'all'}
        style={{cursor:'pointer'}} onPointerDown={e=>e.stopPropagation()} onClick={()=>open({geo,record,occurrence,label})}
        onKeyDown={e=>{if([' ','Enter'].includes(e.key)){e.preventDefault();open({geo,record,occurrence,label});}}}>
        <title>{label}</title>
        <circle r="14" fill="transparent"/>
        {occurrence?<path d="M0 0C-1 -3 -8 -8 -8 -14a8 8 0 1 1 16 0C8 -8 1 -3 0 0Z" fill={color} stroke="white" strokeWidth="1.7"/>:
          <rect x="-5" y="-5" width="10" height="10" rx="2" fill={color} stroke="#fff" strokeWidth="1.5"/>}
        {occurrence&&<circle cy="-14" r="2.6" fill="#fff"/>}
      </g>)}
    {fix&&<circle cx={fix.x} cy={fix.y} r={fix.accuracy*refScale} vectorEffect="non-scaling-stroke"
      fill="#1567d9" fillOpacity=".13" stroke="#1868cf" strokeWidth="1.5" strokeDasharray="5 4"/>}
    {fix&&target&&<line x1={fix.x} y1={fix.y} x2={target.x} y2={target.y} vectorEffect="non-scaling-stroke"
      stroke="#15324e" strokeWidth="2" strokeDasharray="6 4"/>}
    {from&&<g transform={transform(from,scale)} aria-label="Posição atual do GPS">
      <circle r="8" fill="#1468d7" stroke="white" strokeWidth="3"/>
    </g>}
    {to&&<g transform={transform(to,scale)} aria-label="Ponto marcado na planta">
      <circle r="9" stroke="white" strokeWidth="5" fill="none"/>
      <path d="M-15 0H15M0 -15V15" stroke="#9d4512" strokeWidth="2"/>
      <circle r="9" stroke="#b34709" strokeWidth="2" fill="none"/>
    </g>}
    {stored&&<g transform={transform(stored,scale)} aria-label="Localização do registro">
      <circle r="16" stroke="white" strokeWidth="5" fill="none"/>
      <circle r="16" stroke="#7049ac" strokeWidth="2.5" fill="none"/>
    </g>}
  </g>;
}

function Comparison({value}){
  const {east,north,distance,uncertain}=value;
  return <div className="field-difference">
    <strong>{num(distance)} m até o ponto do projeto</strong>
    <span>{num(Math.abs(east))} m a {east<0?'oeste':'leste'} · {num(Math.abs(north))} m ao {north<0?'sul':'norte'}</span>
    {uncertain&&<b>Dentro do raio de precisão. O GPS não permite confirmar essa diferença.</b>}
  </div>;
}

function AreaResult({data,match,area,choose,begin,useNearest}){
  const {reason,nearest,matches}=match;
  const help={
    ambiguous:'Mais de um trecho no raio. Confira qual corresponde ao serviço.',
    boundary:'O ponto está junto à divisa. Confirme o trecho.',
    accuracy:'Precisão acima de '+MAX_ACCURACY_M+' m. Confira o trecho antes de vincular.',
    outside:'Posição fora dos limites do desenho.',
    none:'Nenhum trecho definido nesta posição.',
    unavailable:'Defina os trechos em Quantitativos ou confira a revisão dos objetos.'
  };
  return <div className="field-result">
    {reason!=='match'&&<div className="field-reason">{help[reason]||'Confira a posição.'}</div>}
    {matches.length>0&&!match.suggested&&<label>Trechos próximos
      <select value={area?.id||''} onChange={e=>choose(matches.find(m=>m.area.id===e.target.value)?.area)}>
        <option value="">Sem vínculo</option>
        {matches.map(m=><option key={m.area.id} value={m.area.id}>{m.area.code} · {m.area.name} · {num(m.distance)} m</option>)}
      </select>
    </label>}
    {area&&<div className="field-services">
      <div className="field-area">
        <b>{match.suggested?'Trecho sugerido':'Trecho selecionado'} · {area.code} · {area.name}</b>
        {area.date&&<span>Planejado para {area.date.split('-').reverse().join('/')}</span>}
        {!area.services.length&&<span>Sem serviço definido</span>}
      </div>
      {area.services.map(s=>{
        const m=sectionMetrics(data,s);
        return <div className="field-service" key={s.id}>
          <span><b>{s.service||s.discipline||s.name}</b> · {m.status}
            <small>{s.needsQuantityReview?'Confira a meta em Quantitativos.':
              'Aprovado '+quantityText(m.approved)+' de '+quantityText(s.target)+' '+s.unit+
              ' · A conferir '+quantityText(m.pending)+' '+s.unit+' · Falta informar '+quantityText(Math.max(0,s.target-m.reported))+' '+s.unit}</small>
          </span>
          {!s.needsQuantityReview&&m.reported<s.target-1e-7&&<button type="button" className="btn secondary"
            onClick={()=>begin('entry',s.id)}><Check size={15}/>Registrar serviço</button>}
        </div>;
      })}
    </div>}
    {nearest&&<div className="field-nearest">
      {nearest.inside?'Borda':'Traçado mais próximo'} · {nearest.area.code} · {nearest.area.name} · {num(nearest.boundaryDistance??nearest.distance)} m
      {useNearest&&<button type="button" className="text-button" onClick={()=>useNearest(nearest.nearestPoint)}>
        <ScanLine size={15}/>Comparar com {nearest.kind==='polygon'?'a borda':'o traçado'}
      </button>}
    </div>}
  </div>;
}

export default function FieldMap({data,context,onSave,onAction,geoFocus,initialFile='',onFileChange,...props}){
  const drawings=useMemo(()=>drawingSources(data),[data]);
  const [filterFile,pickFile]=useState(initialFile||''),[withUrban,showUrban]=useState(true);
  const [options,showOptions]=useState(false);
  useEffect(()=>{pickFile(initialFile||'');},[initialFile]);
  const source=drawings.find(s=>s.fileId===filterFile),fileId=source?.fileId||'';
  const [ortho,setOrtho]=useState(null),[fix,setFix]=useState(null),[running,setRunning]=useState(false);
  const [error,warn]=useState(''),[target,setTarget]=useState(null),[picking,pick]=useState(false);
  const [record,showRecord]=useState(null),[center,frame]=useState(null),[focusId,focus]=useState(null);
  const [confirmed,confirm]=useState(null),[showPins,togglePins]=useState(true),[atGPS,setAtGPS]=useState(false);
  const stop=useRef(null),tools=useRef(null);
  function changeFile(id){
    const compatible=!id||!props.selected||drawingAreas(areaRows(data),id).some(a=>
      a.id===props.selected||a.services.some(s=>s.id===props.selected));
    pickFile(id);confirm(null);
    if(!compatible)props.onSelect(null);
    onFileChange?.(id);
  }
  function showTools(){
    requestAnimationFrame(()=>tools.current?.scrollIntoView({block:'start'}));
  }
  function showPlan(){
    requestAnimationFrame(()=>tools.current?.parentElement.querySelector('.work-map .map-card')?.scrollIntoView({block:'nearest'}));
  }
  const ref=data.mapReference,crs=resolveCRS(ref),metric=metricPlan(data),gps=canLocate(data);
  const index=useMemo(()=>createFieldIndex(data,fileId),[data,fileId]);
  const pins=useMemo(()=>fieldPins(data),[data]);
  const geo=atGPS&&fix?fix:target||fix;
  const comparison=comparePoint(fix,target);
  const match=useMemo(()=>geo?matchField(index,[geo.x,geo.y],geo.accuracy||0):null,[index,geo]);
  const area=match?.suggested||match?.matches.find(m=>m.area.id===confirmed)?.area;
  const stored=pointOnPlan(data,record?.geo);
  useEffect(()=>{
    if(confirmed&&(!match?.matches.some(m=>m.area.id===confirmed)||match.suggested))confirm(null);
  },[match,confirmed]);

  function centerOn(...positions){
    const points=positions.filter(Boolean).map(g=>pointOnPlan(data,g)).filter(Boolean);
    if(!points.length)return;
    const radius=Math.max(25,...positions.map(g=>g?.accuracy||0))*ref.scale;
    frame(points.flatMap(([x,y])=>[[x-radius,y-radius],[x+radius,y+radius]]));
  }
  function clear(){setTarget(null);showRecord(null);focus(null);pick(false);confirm(null);warn('');}
  function stopGPS(){stop.current?.();stop.current=null;setRunning(false);setFix(null);confirm(null);}
  function start(){
    if(running){stopGPS();return;}
    warn('');showRecord(null);confirm(null);setRunning(true);
    let first=true;
    try{
      stop.current=watchLocation(data,next=>{
        setFix(next);
        if(first){centerOn(next,target);setAtGPS(true);first=false;showTools();}
      },err=>{stopGPS();warn(err.message);});
    }catch(err){stopGPS();warn(err.message);}
  }
  const origin=JSON.stringify([context?.owner,context?.project,ref,data.sourceExtent]);
  useEffect(()=>{
    clear();stopGPS();frame(null);
    return ()=>stop.current?.();
  },[origin]);

  function display(item){
    stopGPS();clear();
    if(!pointOnPlan(data,item.geo)){
      warn('Este registro usa outra referência. Confira a planta original.');return;
    }
    showRecord(item);
    centerOn(item.geo);
    if(item.occurrence){
      requestAnimationFrame(()=>focus(item.record.id));
    }else showPlan();
  }
  useEffect(()=>{if(geoFocus?.geo)display({geo:geoFocus.geo,label:'Registro salvo'});},[geoFocus]);
  function mark(point,compare=false){
    try{
      const next=mapLocation(data,point);
      clear();setTarget(next);setAtGPS(compare);
      if(compare)centerOn(fix,next);
      showTools();
    }catch(err){warn(err.message);}
  }
  function choose(value){
    confirm(value?.id||null);
    if(value)props.onSelect(value.services[0]?.id||value.id);
  }
  function begin(type,sectionId){
    if(!geo)return;
    if(geo===fix&&!freshFix(fix)){stopGPS();warn('Atualize o GPS antes de registrar.');return;}
    onAction({type,geo,areaId:area?.id||null,sectionId,comparison:geo===fix?target:undefined});
  }
  const panel=geo&&<div className="card field-map field-live">
        <div className="field-readout">
          {target&&<button type="button" aria-label="Limpar ponto" className="icon-button" onClick={clear}><X size={16}/></button>}
          {fix&&<div><b className="field-gps">GPS · ± {num(fix.accuracy)} m</b> · {new Date(fix.timestamp).toLocaleTimeString('pt-BR')}
            <small>E {num(fix.easting)} m · N {num(fix.northing)} m</small></div>}
          {target&&<div><b className="field-mark">Ponto do projeto</b>
            <small>E {num(target.easting)} m · N {num(target.northing)} m</small></div>}
          {comparison&&<Comparison value={comparison}/>}
          {comparison&&<label>Local do registro
            <select value={atGPS?'gps':'map'} onChange={e=>{confirm(null);setAtGPS(e.target.value==='gps');}}>
              <option value="map">Ponto marcado</option><option value="gps">GPS e comparação</option>
            </select>
          </label>}
          {fix&&<p className="field-note">{crs?.epochUnknown?'Referência sem época. Confira um ponto conhecido. ':''}GPS de navegação. Não use para locação topográfica.</p>}
        </div>
        <div className="field-operations">
          <AreaResult {...{data,match,area,choose,begin}} useNearest={geo===fix?point=>mark(point,true):null}/>
          <div className="field-buttons">
            <button type="button" className="btn primary" onClick={()=>begin('occurrence')}><Flag size={15}/>Nova ocorrência</button>
            <button type="button" className="btn secondary" onClick={()=>begin('standalone')}><NotebookPen size={15}/>Execução avulsa</button>
          </div>
        </div>
      </div>;
  const field={ortho,center,panel,onPick:picking?point=>mark(point):undefined,
    render:scale=><FieldOverlay {...{scale,fix,target,stored,picking}} pins={showPins?pins:[]} open={display} refScale={ref?.scale}/>};
  return <>
    <section ref={tools} className="card field-map field-toolbar" aria-label="Localização de campo">
      <div className="field-bar">
        {drawings.length>0&&<label className="field-file">
          <select aria-label="Projeto em foco" value={fileId} onChange={e=>changeFile(e.target.value)}>
            <option value="">Todos os projetos</option>
            {drawings.map(d=><option key={d.fileId} value={d.fileId}>{sourceLabel(d)}</option>)}
          </select>
        </label>}
        <button type="button" className={'btn '+(running||!gps?'secondary':'primary')} aria-pressed={gps?running:undefined}
          title={gps?crs.label:'Consulte a referência da planta nas opções'} onClick={gps?start:()=>showOptions(true)}>
          <LocateFixed size={16}/>{running?'Parar GPS':gps?'Ativar GPS':metric?'Configurar GPS':'Sobre o GPS'}</button>
        <button type="button" className="btn secondary" disabled={!metric} aria-pressed={picking}
          onClick={()=>{warn('');pick(!picking);if(!picking)showPlan();}}><MapPin size={16}/>{picking?'Cancelar marcação':'Marcar ponto'}</button>
        {(fix||target||stored)&&<button type="button" className="btn secondary" onClick={()=>{centerOn(fix,target,record?.geo);showPlan();}}>
          <Crosshair size={16}/>Centralizar</button>}
        <button type="button" className="btn secondary" aria-expanded={options} onClick={()=>showOptions(!options)}>
          <Settings2 size={16}/>Opções</button>
      </div>
      <div className="field-options" hidden={!options}>
        <div className="field-source">
          {source&&source.discipline!=='urbanismo'&&drawings.some(d=>d.discipline==='urbanismo')&&<label><input type="checkbox" checked={withUrban} onChange={e=>showUrban(e.target.checked)}/>Sobrepor ao urbanístico</label>}
          {source&&<button type="button" className="btn secondary" onClick={()=>onAction({type:'takeoffFile',fileId,discipline:source.discipline})}>Definir trecho neste projeto</button>}
          {pins.length>0&&<button type="button" className="btn secondary" aria-pressed={showPins}
            onClick={()=>togglePins(!showPins)}>Registros ({pins.length})</button>}
          <OrthoControls {...{data,context,onSave}} onLayer={setOrtho}/>
        </div>
        <p className="field-note">{gps?crs.label:metric?'Coordenadas locais. Confira o datum, o fuso e a origem para usar GPS.':'Importe uma planta em metros com referência UTM para usar a localização.'}</p>
        {metric&&!ref.crs&&<FieldReference {...{data,onSave}}/>}
      </div>
      {running&&!fix&&<p role="status">Aguardando a localização do dispositivo…</p>}
      {error&&<p role="alert" className="field-warning">{error}</p>}
      {picking&&<p role="status" className="field-hint">Toque em um ponto da planta para registrar uma ocorrência ou comparar com o GPS. Arraste para mover a planta.</p>}
      {record&&<div className="field-history">
        <button className="icon-button" aria-label="Fechar registro" onClick={clear}><X size={16}/></button>
        <strong>{record.label}</strong> · {geoLabel(record.geo)}
        {record.record&&!record.occurrence&&<button className="text-button" onClick={()=>onAction({type:'diary',sectionId:record.record.sectionId})}>Abrir diário</button>}
      </div>}
    </section>
    <SectionWorkspace {...props} {...{data,onAction,field,fileId,withUrban}} externalSelector={!!onFileChange}/>
    <div className="field-occurrences"><OccurrenceList key={geoFocus?.key} {...{data,context,onAction,onSave,focusId}}/></div>
  </>;
}
