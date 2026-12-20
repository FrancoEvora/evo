import React,{useEffect,useState,useRef,useMemo,useCallback,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {Crosshair,LocateFixed,Layers,MapPin,Undo2,X} from 'lucide-react';
import {planToMeters,metersToPlan,resolveCRS} from './geoReference.js';
import {canLocate,watchLocation} from './geoRecords.js';
import {availableControls} from './visionControls.js';
import {visionLayers} from './visionLayers.js';
import {checkSheetPair,sheetReference,sheetLimit,sheetDecimal,makeSheetCalibration,resolveSheetFit,fitSheet,sheetGpsContext,sheetFix,sheetFocus} from './sheetGeo.js';
import Plan from './Plan.jsx';
import './sheetGeo.css';

const colors={roads:'#7540b4',viario:'#644bd3',pavimentacao:'#954e12',agua:'#005eda',drenagem:'#007283',
  esgoto:'#ad3764',energia:'#ce590e',rede:'#5161bd',trecho:'#008760',lots:'#7f899b',quadra:'#525978'};
const display=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:2})+' m';
const colorOf=s=>colors[s.kind]||'#566d85';
const summary=fit=>[
  fit.estimated?'2 pontos • Estimativa':fit.anchors+' pontos • ajuste '+display(fit.rms),
  fit.checkError===null?'sem verificação externa':'verificação '+display(fit.checkError),
].join(' · ');
const metricLabel=data=>resolveCRS(data.mapReference)?.label||'Plano local da obra';

function PairDialog({data,point,pairs,crs,close,accept,metric}){
  const dialog=useRef(),[e,setE]=useState(''),[n,setN]=useState(''),[check,setCheck]=useState(false),[error,warn]=useState('');
  const controls=useMemo(()=>metric?availableControls(data):[],[data,metric]);
  const [control,choose]=useState(''),[open,ready]=useState(false);
  const [mode,switchTo]=useState(metric?'plan':'manual');
  useLayoutEffect(()=>{
    const el=dialog.current;
    el.showModal();ready(true);
    return ()=>el.close();
  },[]);
  function select(east,north){
    setE(east.toFixed(4).replace('.',','));setN(north.toFixed(4).replace('.',','));warn('');
  }
  const onPlan=coord=>select(...planToMeters(data.mapReference,coord));
  function pin(scale){
    const pts=pairs.map(p=>[p.easting,p.northing]);
    if(e&&n){try{pts.push([sheetDecimal(e),sheetDecimal(n)]);}catch{/* Still typing */}}
    return <g pointerEvents="none">{pts.map((p,i)=>{
      const [x,y]=metersToPlan(data.mapReference,p);
      return <g key={i} transform={'translate('+x+' '+y+') scale('+1/scale+')'}>
        <circle cy="-17" r="11" fill={i===pairs.length?'#b85216':'#153955'} stroke="white" strokeWidth="2"/>
        <text y="-13" fontSize={12} fontWeight="bold" fill="white" textAnchor="middle">{i+1}</text>
        <circle r="4" fill="#963706" stroke="white" strokeWidth="1.5"/>
      </g>;
    })}</g>;
  }
  function submit(event){
    event.preventDefault();
    try{
      const next={...point,easting:sheetDecimal(e),northing:sheetDecimal(n),check};
      checkSheetPair(next,pairs,crs);accept(next);
    }catch(err){warn(err.message);}
  }
  return createPortal(<dialog ref={dialog} className="sg-dialog" onCancel={e=>{e.preventDefault();close();}} aria-label="Associar ponto ao PDF">
    <div className="sg-row"><b>Ponto {pairs.length+1} · {metric?metricLabel(data):resolveCRS(crs)?.label}</b>
        <button type="button" aria-label="Voltar à prancha" onClick={close}><X size={16}/></button></div>
      {metric&&<div className="sg-row sg-modes">
        <button type="button" aria-pressed={mode==='plan'} onClick={()=>switchTo('plan')}>Na planta</button>
        <button type="button" aria-pressed={mode==='manual'} onClick={()=>switchTo('manual')}>Coordenadas</button>
        {!!controls.length&&<button type="button" aria-pressed={mode==='survey'} onClick={()=>switchTo('survey')}>Marcos</button>}
      </div>}
      {mode==='plan'?<>
        <small>Toque na planta no mesmo ponto marcado na prancha. Aproxime para refinar.</small>
        <div className="sg-cad-picker">{open&&<Plan data={data} technical showCodes={false} field={{onPick:onPlan,render:pin}}/>}</div>
      </>:mode==='survey'?
      <label>Marco cadastrado no Vision
        <select value={control} onChange={ev=>{
          const id=ev.target.value,chosen=controls.find(p=>p.id===id);
          choose(id);if(chosen)select(chosen.easting,chosen.northing);else{setE('');setN('');}
        }}><option value="">Selecione o marco</option>{controls.map(p=><option value={p.id} key={p.id}>{p.name}</option>)}</select></label>:
        <small>Informe as coordenadas do ponto que você marcou na folha. Use a referência do levantamento.</small>}
    <form onSubmit={submit}>
      <div className="sg-coordinates">
        <label>Leste (m)<input value={e} inputMode="decimal" placeholder="E" maxLength={22} onChange={ev=>{setE(ev.target.value);choose('');switchTo('manual');}}/></label>
        <label>Norte (m)<input value={n} inputMode="decimal" placeholder="N" maxLength={22} onChange={ev=>{setN(ev.target.value);choose('');switchTo('manual');}}/></label>
      </div>
      {pairs.filter(p=>!p.check).length>=2&&<label className="sg-check"><input type="checkbox" checked={check} onChange={ev=>setCheck(ev.target.checked)}/>Usar só para verificar o erro, sem ajustar a folha</label>}
      {error&&<div className="sg-warning" role="alert">{error}</div>}
      <div className="sg-row sg-right"><button type="button" onClick={close}>Cancelar</button>
        <button type="submit" className="sg-main" disabled={!e||!n||mode==='survey'&&!control}>Associar ponto</button></div>
    </form>
  </dialog>,document.body);
}

// Group strokes by layer to avoid a React node per entity on large drawings.
function projectGroups(paths,fit){
  const groups=new Map();
  for(const row of paths){
    const key=row.kind;
    if(!groups.has(key))groups.set(key,{key,label:row.kindLabel||key,color:colorOf(row),count:0,lines:[],points:[]});
    const group=groups.get(key);
    if(!row.points.length)continue;
    const coords=row.points.map(p=>fit.toSheet(p));
    if(coords.every(p=>p.x<0)||coords.every(p=>p.y<0)||coords.every(p=>p.x>1)||coords.every(p=>p.y>1))continue;
    const d='M'+coords.map(p=>Number(p.x.toFixed(8))+','+Number(p.y.toFixed(8))).join('L');
    if(coords.length===1)group.points.push(d+'h0');
    else group.lines.push(d+(row.closed?'Z':''));
    group.count++;
  }
  return [...groups.values()].filter(g=>g.count).map(g=>({...g,lines:g.lines.join(''),points:g.points.join('')}));
}
function Strokes({groups,hidden,focus=false}){
  return groups.map(g=>(!hidden?.includes(g.key)&&<g key={g.key} fill="none" stroke={focus?'#d24f00':g.color} strokeLinejoin="round" strokeLinecap="round">
    {focus&&g.lines&&<path vectorEffect="non-scaling-stroke" stroke="#fff" strokeWidth={7} d={g.lines}/>}
    {g.lines&&<path vectorEffect="non-scaling-stroke" strokeWidth={focus?4.5:g.key==='trecho'?3:2} d={g.lines}/>}
    {g.points&&<path vectorEffect="non-scaling-stroke" strokeWidth={focus?10:6} d={g.points}/>}
  </g>));
}
function Pins({pairs,width,height,rotation}){
  return pairs.map(({x,y,check},i)=>
    <g key={i} transform={'translate('+x+' '+y+') scale('+1/width+' '+1/height+') rotate('+(-rotation)+')'}>
      <circle r={5} fill="#db5700" stroke="white" strokeWidth={2}/>
      <circle cy={-18} r={12} fill={check?'#8b510e':'#12364d'} stroke="white" strokeWidth={2}/>
      <text y={-14} fontSize={12} textAnchor="middle" fill="white" fontWeight={700}>{i+1}</text>
    </g>);
}

function planPaths(data,areaId,sectionId,fileId){
  const cad=visionLayers(data,'project');
  const areas=visionLayers(data,'planning');
  // Same service name or discipline can have different takeoffs in the same area.
  const target=sectionId?visionLayers(data,'guide').filter(r=>r.kind==='trecho'&&r.serviceId===sectionId)
    :areaId?(fileId?visionLayers(data,'planning',{fileId}):areas).filter(r=>r.areaId===areaId):[];
  return {all:[...cad,...areas],target};
}

export default function SheetGeo({data,fileKey,page,areaId,sectionId,fileId,calibration,onSaveCalibration,onDirty,onFocus,disabled,children}){
  const frame=useMemo(()=>sheetReference(data),[data]);
  const [dimensions,size]=useState(null),[draft,setDraft]=useState(null),[point,setPoint]=useState(null);
  const [visible,show]=useState(true),[layers,toggleLayers]=useState(false),[hidden,hide]=useState(['lots','quadra','outros','verde']);
  const [opacity,fade]=useState(72),[focusPoint,focus]=useState(null),[error,warn]=useState(''),[busy,setBusy]=useState(false);
  const [fix,setFix]=useState(null),[tracking,track]=useState(false),stop=useRef(null),auto=useRef(''),seq=useRef(0);
  const onReady=useCallback(({width,height})=>{
    if(width>0&&height>0)size(prev=>prev?.fileKey===fileKey&&prev.page===page&&prev.aspect===height/width?prev:{aspect:height/width,fileKey,page});
  },[fileKey,page]);
  const aspect=dimensions?.fileKey===fileKey&&dimensions.page===page?dimensions.aspect:null;
  const ref=useMemo(()=>{
    try{
      if(!aspect)return {};
      return {fit:resolveSheetFit(data,calibration,{fileKey,page,aspect})};
    }catch(err){return {warning:err.message};}
  },[calibration,data,fileKey,page,aspect]);
  const fit=ref.fit;
  const gps=useMemo(()=>fit&&sheetGpsContext(data,calibration,fit),[data,fit,calibration]);
  const dirtyHandler=useRef(onDirty);
  dirtyHandler.current=onDirty;
  useEffect(()=>{if(!draft)return;dirtyHandler.current?.(true);return ()=>dirtyHandler.current?.(false);},[!!draft]);
  function halt(){stop.current?.();stop.current=null;setFix(null);track(false);}
  useLayoutEffect(()=>{
    halt();auto.current='';setDraft(null);setPoint(null);warn('');toggleLayers(false);focus(null);show(true);
    return ()=>stop.current?.();
  },[page,fileKey,frame]);
  useEffect(()=>{if(!fit)halt();},[fit]);
  const crs=frame?resolveCRS(data.mapReference)?.code:resolveCRS(/^\d{5}$/.test(draft?.utm?.trim())?'EPSG:'+draft.utm.trim():draft?.utm)?.code;
  const preview=useMemo(()=>{
    if(!draft||draft.pairs.filter(p=>!p.check).length<2)return {};
    try{return {fit:fitSheet(draft.pairs,aspect,crs)};}catch(e){return {warning:e.message};}
  },[draft,aspect,crs]);
  const active=draft?preview.fit:fit;
  const projected=!!active&&!!frame&&!!(draft||calibration?.frame);
  const paths=useMemo(()=>projected?planPaths(data,areaId,sectionId,fileId):null,[projected,data,areaId,sectionId,fileId]);
  const groups=useMemo(()=>paths?projectGroups(paths.all,active):[],[paths,active]);
  const selected=useMemo(()=>paths?projectGroups(paths.target,active):[],[paths,active]);
  const target=useMemo(()=>paths&&sheetFocus(paths.target,active),[paths,active]);
  function center(pt,manual=true){if(manual)onFocus?.();focus({...pt,page,key:++seq.current});}
  useEffect(()=>{
    const key=JSON.stringify([fileKey,page,sectionId,areaId,fileId]);
    if(fit&&target&&!draft&&!disabled&&auto.current!==key){auto.current=key;center(target,false);}
  },[target,fit,!!draft,disabled,fileKey,page,sectionId,areaId,fileId]);
  const spot=fit&&fix&&sheetFix(fit,fix);
  function start(){
    if(tracking){halt();return;}
    warn('');track(true);
    let first=true;
    try{
      stop.current=watchLocation(gps,p=>{
        setFix(p);
        const pt=sheetFix(fit,p);
        if(first&&pt.visible){center({...pt,zoom:3});first=false;}
      },e=>{halt();warn(e.message);});
    }catch(e){halt();warn(e.message);}
  }
  function edit(){
    halt();warn('');toggleLayers(false);show(true);
    setDraft({pairs:fit&&!!frame===!!calibration.frame?calibration.pairs:[],utm:!frame&&fit?calibration.crs:''});
  }
  function cancel(){setDraft(null);setPoint(null);warn('');}
  async function save(remove=false){
    setBusy(true);warn('');
    try{
      const next=remove?null:makeSheetCalibration(data,{fileKey,page,pairs:draft.pairs,aspect,standaloneCrs:crs});
      await onSaveCalibration(next);cancel();
    }catch(e){warn(e.message);}finally{setBusy(false);}
  }
  const warning=error||preview.warning||(!draft&&ref.warning);
  const canPick=draft&&(frame||crs)&&!busy&&draft.pairs.length<sheetLimit;
  const enabled=!!fit&&!!gps&&canLocate(gps);
  return <>
    <div className="sg-bar">
      {!draft?<div className="sg-row">
        {enabled&&<button type="button" disabled={!tracking&&disabled} aria-pressed={tracking} onClick={start}>
          <LocateFixed size={16}/>{tracking?'Parar GPS':'Ativar GPS'}</button>}
        {spot?.visible&&<button type="button" onClick={()=>center({...spot,zoom:3})}><MapPin size={16}/>Localizar</button>}
        {target&&<button type="button" onClick={()=>{show(true);center(target);}} disabled={disabled}><Crosshair size={16}/>Ver trecho</button>}
        {groups.length>0&&<button type="button" aria-expanded={layers} onClick={()=>toggleLayers(!layers)}><Layers size={16}/>Sobreposição</button>}
        <button type="button" disabled={disabled||!aspect||!onSaveCalibration} onClick={edit}><Crosshair size={16}/>{fit?'Recalibrar':'Calibrar prancha'}</button>
        {fit?<small>{summary(fit)}{!enabled&&(data.demo?' · Demonstração sem GPS':' · GPS requer uma planta em UTM')}</small>:!warning&&<small>Associe esta página à planta ou a pontos topográficos.</small>}
      </div>:<div className="sg-setup">
        <div className="sg-row"><b>Calibração · página {page}</b>
          {frame&&<small>{metricLabel(data)}</small>}
          <button type="button" onClick={cancel} disabled={busy}>Cancelar</button>
          {draft.pairs.length>0&&<button type="button" disabled={busy} onClick={()=>{warn('');setDraft({...draft,pairs:draft.pairs.slice(0,-1)});}}><Undo2 size={15}/>Desfazer ponto</button>}
          <button className="sg-main" type="button" onClick={()=>save()} disabled={busy||!preview.fit||preview.fit.inconsistent}>Salvar calibração</button>
        </div>
        {!frame&&<div className="sg-row">
          <label>Projeção do levantamento
            <input type="text" aria-label="Código EPSG" value={draft.utm} disabled={draft.pairs.length>0} placeholder="Código EPSG" maxLength={65}
              onChange={ev=>{warn('');setDraft({...draft,utm:ev.target.value});}}/></label>
          <small>{crs?resolveCRS(crs).label:'Use o código UTM do levantamento, com o datum, fuso e hemisfério corretos.'}</small>
        </div>}
        <small>{canPick?'Marque o ponto '+(draft.pairs.length+1)+' no PDF e associe-o '+(frame?'à planta ou às coordenadas.':'às coordenadas UTM.')+
          ' Distribua os pontos na mesma vista. Use 2 para estimar, 3 ou mais para ajustar e outro para conferir.':
          draft.pairs.length===sheetLimit?'Limite de '+sheetLimit+' pontos nesta página.':'Informe uma projeção compatível para começar.'}</small>
        {preview.fit&&<div className={preview.fit.inconsistent||preview.fit.shortBase?'sg-warning':'sg-fit'}>
          {summary(preview.fit)}{preview.fit.inconsistent?' · Divergência elevada. Confira os pares e a unidade.':preview.fit.shortBase?' · Aproxime o primeiro e o último ponto das extremidades da vista.':''}
        </div>}
        {draft.pairs.length>0&&<div className="sg-list">{draft.pairs.map((p,i)=><button key={i} type="button" onClick={()=>center({...p,zoom:4})}>
          {p.check?'Verificação ':'Ponto '}{i+1}{preview.fit&&(p.check||!preview.fit.estimated)?' · '+display(preview.fit.errors[i]):''}</button>)}</div>}
        {calibration&&<details><summary>Remover alinhamento</summary><button type="button" disabled={busy} onClick={()=>save(true)}>Confirmar remoção desta página</button></details>}
      </div>}
      {tracking&&<div role="status" className={spot&&!spot.visible?'sg-warning':'sg-fit'}>{!spot?'Buscando posição…':
        (spot.visible?'GPS ± '+display(fix.accuracy):'Você está fora desta folha.')+' · Posição aproximada. O raio indica a precisão do GPS, sem o erro de calibração.'}</div>}
      {layers&&!!groups.length&&<div className="sg-tools">
        <div className="sg-row">
          <label className="sg-check"><input type="checkbox" checked={visible} onChange={ev=>show(ev.target.checked)}/>Exibir sobreposição</label>
          <label className="sg-check">Opacidade <input type="range" min="10" max="100" value={opacity} onChange={ev=>fade(Number(ev.target.value))}/>{opacity}%</label>
        </div>
        <div className="sg-row">{groups.map(g=><label key={g.key} className="sg-check">
          <input type="checkbox" checked={!hidden.includes(g.key)} onChange={ev=>hide(prev=>ev.target.checked?prev.filter(h=>h!==g.key):[...prev,g.key])}/>
          <i style={{background:g.color}}/>{g.label} ({g.count})</label>)}</div>
        <small>{selected.length>0?'Trecho em foco destacado em laranja. ':''}Confira o alinhamento em pontos conhecidos antes de usar. A sobreposição vale apenas na vista calibrada.</small>
      </div>}
      {warning&&<div className="sg-warning" role="alert">{warning}</div>}
    </div>
    {point&&draft&&<PairDialog {...{data,point,crs}} metric={!!frame} pairs={draft.pairs} close={()=>setPoint(null)}
      accept={p=>{setPoint(null);warn('');setDraft({...draft,pairs:[...draft.pairs,p]});}}/>}
    {children({pickMode:!!draft,onPick:draft?p=>{if(canPick&&p.page===page)setPoint({x:p.x,y:p.y});}:undefined,focusPoint,onReady,
      overlay:({width,height,rotation=0})=><g pointerEvents="none">
        {visible&&<g opacity={opacity/100}><Strokes groups={groups} hidden={hidden}/><Strokes groups={selected} focus/></g>}
        {draft&&width>0&&height>0&&<Pins pairs={draft.pairs} {...{width,height,rotation}}/>}
        {spot?.visible&&width>0&&height>0&&<>
          <ellipse cx={spot.x} cy={spot.y} rx={spot.rx} ry={spot.ry} stroke="#196ee7" strokeDasharray="4 3" fill="#2875e8" fillOpacity=".16" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>
          <ellipse cx={spot.x} cy={spot.y} rx={8/width} ry={8/height} fill="#196ee7" stroke="white" strokeWidth="2" vectorEffect="non-scaling-stroke"/>
        </>}
      </g>})}
  </>;
}
