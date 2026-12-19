import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Box,LocateFixed,Focus,Plus,Minus,Layers,Upload,RotateCcw,Play,Pause,Save,PenLine,Mountain} from 'lucide-react';
import {today} from './model.js';
import {dayCount,shiftDay} from './schedule.js';
import {cadDisciplines} from './cadDiscipline.js';
import {surveyRecords} from './vdcRecords.js';
import {modelGeometry,labels,colors,assignPlan,dimensionDraft,meters,stage} from './vdcModel.js';
import {readSurfaces} from './vdcModelTerrain.js';
import {createViewer} from './vdcModelRenderer.js';
import './vdcModel.css';

const dateBR=d=>d?.split('-').reverse().join('/')||'—';
const coord=v=>v==null?'':String(+Number(v).toFixed(4)).replace('.',',');
const fullName=item=>[item.areas.map(a=>a.code).join('/'),item.name].filter(Boolean).join(' · ');
const typeName=k=>k==='survey'?'Como executado':k==='rede'?'Redes':cadDisciplines[k]||'Outros';
const clean=model=>{const {surface,useControls,...base}=model||{};return base;};
const setGround=(model,terrain)=>({...clean(model),...terrain});
const noRows=[];

function Profile({item}){
  if(item.shape==='shell'||item.shape==='survey'||item.points.length<2||!item.length)return null;
  const d=item.end-item.start;
  const rise=Math.abs(d)<.0005?0:d>0?-21:21;
  return <div className="vm-profile">
    <div><b>{item.shape==='pipe'?'Perfil do eixo':'Perfil da faixa'}</b><span>{item.estimated?'Ilustrativo':(100*d/item.length).toLocaleString('pt-BR',{maximumFractionDigits:3})+'% entre pontas'}</span></div>
    <svg viewBox="0 0 270 49" aria-label="Perfil longitudinal esquemático">
      <path d="M 9 42 H261 M9 7 V42 M261 7 V42" stroke="#c6d6db" strokeDasharray="4 3" fill="none"/>
      <path d={'M9 '+(24-rise/2)+' L261 '+(24+rise/2)} stroke="#197d72" strokeWidth="5" strokeLinecap="round"/>
      {[9,261].map((x,k)=><circle key={x} cx={x} cy={24+(k?rise:-rise)/2} r="5" fill="#0d4445" stroke="#fff" strokeWidth="2"/>)}
    </svg>
    <div><span>{meters(item.start)}</span><span>{meters(item.length)}</span><span>{meters(item.end)}</span></div>
    <small>Esquema das extremidades, sem escala vertical.</small>
  </div>;
}

function Dimensions({item,draft,onEdit,save,reset,cancel,busy}){
  const point=item.shape==='marker',closed=item.shape==='shell';
  const field=(label,key,hint)=><label>{label}<input inputMode="decimal" value={draft[key]??''}
    onChange={e=>onEdit({...draft,[key]:e.target.value})} placeholder={coord(hint)} maxLength={15}/></label>;
  return <form className="vm-edit" onSubmit={e=>{e.preventDefault();save();}}>
    <strong>Dimensões de estudo · m</strong>
    {!point&&!closed&&<label>Representação<select value={draft.shape} onChange={e=>onEdit({...draft,shape:e.target.value})}>
      <option value="pipe">Tubo</option><option value="strip">Faixa</option></select></label>}
    <div className="vm-pair">
      {!closed&&field(draft.shape==='pipe'||point?'Ø externo':'Largura','width',item.width)}
      {draft.shape!=='pipe'&&field(point?'Altura':'Espessura','height',item.height)}
      {field(point?'Cota de topo':closed?'Cota plana':draft.shape==='pipe'?'Eixo inicial':'Topo inicial','start',item.start)}
      {!point&&!closed&&field(draft.shape==='pipe'?'Eixo final':'Topo final','end',item.end)}
    </div>
    <small>Campos vazios herdam a origem ou a estimativa. Somente a cota inicial deixa o perfil nivelado. O ajuste vale para o modelo e preserva o CAD, as análises de interferência e as metas.</small>
    <div className="vm-actions">
      <button disabled={busy} className="btn primary"><Save size={15}/>Salvar modelo</button>
      <button disabled={busy} type="button" className="btn secondary" onClick={cancel}>Cancelar</button>
      {item.edit&&<button type="button" disabled={busy} className="text-button" onClick={reset}><RotateCcw size={15}/>Restaurar origem</button>}
    </div>
  </form>;
}

function Terrain({data,model,staged,change,commit,busy,report}){
  const input=useRef();
  const inspect=async e=>{
    const file=e.target.files?.[0];e.target.value='';
    if(!file)return;
    try{
      if(file.size>5*1024*1024)throw Error('O LandXML de terreno deve ter até 5 MB.');
      const parsed=readSurfaces(await file.text(),data.mapReference,model.planBounds);
      change({...parsed,index:0,confirm:false});
    }catch(err){report(err.message);}
  };
  const selected=staged?.surfaces?.[staged.index];
  const stale=!!(data.vdc?.model?.surface&&!model.surface);
  const using=!!data.vdc?.model?.useControls;
  const tin=model.surface;
  return <div className="vm-terrain">
    <b><Mountain size={17}/>Terreno</b>
    <span>{tin?tin.name:stale?'Referência mudou · superfície oculta':using?'Marcos insuficientes ou alinhados':'Plano de referência ilustrativo'}</span>
    <small>{tin?tin.points.length+' pontos · '+tin.faces.length+' faces · fora da malha, cota ilustrativa.':'A obra pode receber uma superfície do Civil 3D em LandXML.'}</small>
    <input hidden type="file" accept=".xml,.landxml" ref={input} onChange={inspect}/>
    {!staged?<div className="vm-actions">
      <button className="btn secondary" onClick={()=>input.current.click()} disabled={busy}><Upload size={15}/>Importar TIN</button>
      {model.controls.length>=3&&!using&&<button className="btn secondary" onClick={()=>change({controls:true})} disabled={busy}>Usar {model.controls.length} marcos</button>}
      {(using||data.vdc?.model?.surface)&&<button className="text-button" onClick={()=>change({remove:true})} disabled={busy}>Desvincular terreno</button>}
    </div>:<>
      {selected&&<><label>Superfície<select value={staged.index} onChange={e=>change({...staged,index:Number(e.target.value),confirm:false})}>
        {staged.surfaces.map((s,i)=><option value={i} key={i}>{s.name}</option>)}</select></label>
        <small>{selected.points.length} vértices · {selected.faces.length} faces · {staged.code||'Referência não informada'}</small>
        {!!staged.errors?.length&&<small>{staged.errors.length} superfície(s) descartada(s). {staged.errors[0]}</small>}</>}
      {staged.controls&&<small>Triangulação de estudo. Use apenas marcos no terreno com cotas na mesma referência altimétrica.</small>}
      <label className="vm-check"><input type="checkbox" checked={!!staged.confirm} onChange={e=>change({...staged,confirm:e.target.checked})}/>
        {staged.remove?'Desvincular o terreno do modelo.':'Conferi origem, unidade e cotas.'+(tin?' Substituir o terreno atual.':'')}</label>
      <div className="vm-actions">
        <button className="btn primary" disabled={!staged.confirm||busy} onClick={()=>commit(staged.controls?{useControls:true}:selected?{surface:selected}:{})}>Confirmar</button>
        <button className="btn secondary" disabled={busy} onClick={()=>change(null)}>Cancelar</button>
      </div>
    </>}
  </div>;
}

function Model({data,plan,baseline,initial,onAction,onSave,onDirty,model}){
  const [fileId,file]=useState(initial?.fileId||''),[kind,filter]=useState(''),[search,find]=useState('');
  const [selected,setSelected]=useState(''),[surface,showGround]=useState(true),[scale,exaggerate]=useState(1),[xray,through]=useState(true);
  const [mode,color]=useState('disc'),[base,compare]=useState(false),[date,setDate]=useState(initial?.day||today()),[playing,play]=useState(false);
  const [error,warn]=useState(''),[draft,edit]=useState(null),[staged,setStage]=useState(null),[busy,setBusy]=useState(false),[info,update]=useState({});
  const [force,software]=useState(false);
  const viewport=useRef(),viewer=useRef(),lock=useRef(false);
  const dirty=!!draft||!!staged;
  const rows=(base?baseline:plan)?.rows||noRows;
  const links=useMemo(()=>assignPlan(model.items,rows),[model,rows]);
  const options=useMemo(()=>({
    kinds:[...new Set(model.items.map(i=>i.kind))],
    files:[...new Map(model.items.filter(i=>i.source).map(i=>[i.fileId,i.source.name])).entries()]
  }),[model]);
  const visible=useMemo(()=>model.items.filter(i=>(!fileId||i.fileId===fileId)&&(!kind||i.kind===kind)),[model,fileId,kind]);
  const list=useMemo(()=>{
    const value=search.toLocaleLowerCase('pt-BR').trim();
    const filtered=visible.filter(i=>!value||[fullName(i),i.layer].join(' ').toLocaleLowerCase('pt-BR').includes(value));
    return filtered.sort((a,b)=>Number(!!b.areas.length)-Number(!!a.areas.length));
  },[visible,search]);
  const active=list.find(i=>i.key===selected)||list.find(i=>i.areas.some(a=>a.id===initial?.areaId||a.services.some(s=>s.id===initial?.sectionId)))||list[0];
  const linked=links.get(active?.key)||[];
  const dates=useMemo(()=>rows.flatMap(r=>[r.start,r.end]).filter(Boolean).sort(),[rows]);
  const start=dates[0]||today(),end=dates.at(-1)||start;
  const day=date<start?start:date>end?end:date;
  const duration=dayCount(start,end)-1;
  const style={mode,day,selected:active?.key},view={links};
  const select=key=>{if(lock.current){warn('Salve ou cancele o ajuste antes de trocar o elemento.');return;}setSelected(key);find('');};
  const setChange=(fn,value)=>{fn(value);lock.current=!!value;onDirty?.(!!value);warn('');};
  const changeDraft=value=>setChange(edit,value);
  const changeStage=value=>setChange(setStage,value);
  async function commit(next,note){
    if(busy)return;
    setBusy(true);warn('');
    try{
      const config=next();
      await onSave({...data,vdc:{...data.vdc,model:config}},note);
      setStage(null);changeDraft(null);
    }catch(err){warn(err.message);}finally{setBusy(false);}
  }
  useLayoutEffect(()=>{
    const api=createViewer(viewport.current,model,select,()=>software(true),force);
    viewer.current=api;
    return ()=>{api.dispose();viewer.current=null;};
  },[model,force]);
  useLayoutEffect(()=>{
    const api=viewer.current;
    update(api.load(visible,{surface,scale,xray},view,style));
  },[visible,surface,scale,xray,force]);
  useLayoutEffect(()=>viewer.current?.recolor(view,style),[active?.key,day,mode,links]);
  useEffect(()=>{
    if(!playing)return;
    if(day>=end){play(false);return;}
    const id=setTimeout(()=>setDate(shiftDay(day,Math.min(Math.ceil(duration/180),dayCount(day,end)-1))),380);
    return ()=>clearTimeout(id);
  },[playing,day,duration,end]);
  const go=next=>{play(false);setDate(next||start);};
  const survey=active?.record;
  const act=(tab,recordTab)=>onAction({type:'vdc',tab,recordTab,
    sectionId:survey?.sectionId||linked[0]?.sectionId,areaId:survey?.areaId||active?.areas[0]?.id});
  const legend=mode==='disc'?options.kinds.map(k=>[colors[k],typeName(k),k]):
    mode==='critical'?[['#f57050','Crítico'],['#829696','Demais elementos']]:
      [['#12a880','Previsto concluído'],['#f6b33f','Em produção'],['#798eaa','A iniciar'],['#8fa4a8','Contexto']];
  const tool=(title,Icon,fn,disabled=false)=><button type="button" aria-label={title} title={title} onClick={fn} disabled={disabled}><Icon size={18}/></button>;
  return <section className="vm-root" aria-label="Modelagem tridimensional da obra">
    <header className="vm-head">
      <div className="vm-toggle">
        {[['disc','Disciplinas'],['phase','Simulação 4D'],['critical','Caminho crítico']].map(([k,label])=>
          <button key={k} onClick={()=>{color(k);play(false);}} aria-pressed={mode===k} disabled={k!=='disc'&&!rows.length}>{label}</button>)}
      </div>
      <select aria-label="Projeto no modelo" disabled={dirty} value={fileId} onChange={e=>{file(e.target.value);filter('');find('');}}>
        <option value="">Todos os projetos</option>{options.files.map(([id,name])=><option key={id} value={id}>{name}</option>)}
      </select>
      <select aria-label="Disciplina no modelo" disabled={dirty} value={kind} onChange={e=>{filter(e.target.value);find('');}}>
        <option value="">Todas as disciplinas</option>{options.kinds.map(k=><option key={k} value={k}>{typeName(k)}</option>)}
      </select>
    </header>
    {mode!=='disc'&&<div className="vm-date">
      {!!baseline?.rows?.length&&<select aria-label="Referência da simulação" value={base?'base':'plan'} onChange={e=>{play(false);compare(e.target.value==='base');}}>
        <option value="plan">Cenário atual</option><option value="base">Linha de base</option></select>}
      {mode==='phase'?<>
        {tool(playing?'Pausar 4D':'Reproduzir 4D',playing?Pause:Play,()=>{if(day===end)setDate(start);play(!playing);},!duration)}
        <b>{dateBR(day)}</b>
        <input type="range" aria-label="Dia da simulação 4D" min="0" max={duration} value={dayCount(start,day)-1}
          disabled={!duration} onChange={e=>go(shiftDay(start,Number(e.target.value)))}/>
        <span>Até {dateBR(end)}</span>
      </>:<b>{rows.filter(r=>r.critical).length} atividades críticas no plano</b>}
      <small>Datas e cores do plano selecionado. Geometria da revisão atual.</small>
    </div>}
    <div className="vm-grid">
      <div className="vm-visual">
        <div className="vm-stage">
          <div className="vm-host" ref={viewport}/>
          <div className="vm-counter"><Box size={16}/>{visible.length} elementos{info.software?' · Modo compatível':''}</div>
          <div className="vm-tools">
            {tool('Enquadrar obra',LocateFixed,()=>viewer.current.look())}
            {tool('Vista superior',Layers,()=>viewer.current.look('top'))}
            {tool('Ampliar',Plus,()=>viewer.current.zoom(.7))}
            {tool('Reduzir',Minus,()=>viewer.current.zoom(1.4))}
            {tool('Enquadrar elemento',Focus,()=>viewer.current.look('item'),!active)}
          </div>
          {!visible.length&&<button className="vm-clear" disabled={dirty} onClick={()=>{file('');filter('');}}>Sem elementos · Limpar filtros</button>}
          <div className="vm-overlay">Arraste para girar · Dois dedos para mover e ampliar · Toque para selecionar</div>
        </div>
        <div className="vm-tools-row">
          <label className="vm-check"><input type="checkbox" checked={xray} onChange={e=>through(e.target.checked)}/>Ver redes através do solo</label>
          {model.surface&&<label className="vm-check"><input type="checkbox" checked={surface} onChange={e=>showGround(e.target.checked)}/>Terreno</label>}
          <label>Escala vertical<select value={scale} onChange={e=>exaggerate(Number(e.target.value))}>{[1,2,5,10].map(k=><option key={k} value={k}>{k}×</option>)}</select></label>
        </div>
        <div className="vm-key">{legend.map(([tint,name,k])=>
          <span key={name}><i style={{background:tint}}/>{name}</span>)}
          <span><i style={{background:'#ffdb64'}}/>Seleção</span>
        </div>
        <p className="vm-caption">{data.demo&&'Dados fictícios. '}Sem cotas ou medidas no projeto, as formas e profundidades são ilustrativas. Confira o levantamento antes da execução.
          {info.sparse?' Modelo denso em aramado. Filtre uma disciplina para recuperar sólidos.':!!info.simplified&&' '+info.simplified+' elementos exibidos em linhas. Restrinja os filtros para ver mais sólidos.'}</p>
      </div>
      <div className="vm-panel">
        <input type="search" placeholder="Buscar elemento ou trecho" aria-label="Buscar elemento no modelo" value={search} disabled={dirty} onChange={e=>find(e.target.value)}/>
        {!!list.length&&<select aria-label="Elemento do modelo" disabled={dirty} value={active.key} onChange={e=>setSelected(e.target.value)}>
          {(list.length<=500?list:[...(list.indexOf(active)>=500?[active]:[]),...list.slice(0,500)]).map(i=><option key={i.key} value={i.key}>{fullName(i)}</option>)}
        </select>}
        {list.length>500&&<small>Primeiros 500 elementos. Use a busca para refinar.</small>}
        {!active?<small>Nenhum resultado neste filtro.</small>:<>
          <div className="vm-meta"><span>{labels[active.shape]} · {typeName(active.kind)}</span>
            <button className="text-button" onClick={()=>viewer.current.look('item')}><Focus size={15}/>Localizar</button>
          </div>
          <small>{[active.source?.name,active.layer].filter(Boolean).join(' · ')}</small>
          {draft?<Dimensions item={active} {...{draft,busy}} onEdit={changeDraft} cancel={()=>changeDraft(null)}
            save={()=>commit(()=>dimensionDraft(data.vdc?.model,active.key,draft),'Edição 3D · '+active.name)}
            reset={()=>commit(()=>dimensionDraft(data.vdc?.model,active.key,null),'Origem restaurada · '+active.name)}/>:<>
            {survey?<><b>{survey.status==='approved'?'Levantamento aprovado':'Levantamento a conferir'}</b>
              <span>Desvio em planta · {meters(Math.hypot(survey.measured.easting-survey.planned.easting,survey.measured.northing-survey.planned.northing))}</span>
              <span>Cota medida · {meters(survey.measured.elevation)}</span>
              <button className="btn secondary" disabled={dirty} onClick={()=>act('records','survey')}>Abrir levantamentos</button></>:<>
              <Profile item={active}/>
              <div className="vm-stats">
                {active.shape!=='shell'&&<span>{['pipe','marker'].includes(active.shape)?'Ø externo':'Largura'}<b>{meters(active.width)}</b></span>}
                {active.shape!=='pipe'&&<span>{active.shape==='marker'?'Altura':'Espessura'}<b>{meters(active.height)}</b></span>}
                <span>Cota inicial<b>{meters(active.start)}</b></span>
              </div>
              <small>{active.zLabel}{active.nominal?' · Dimensão ilustrativa':''}{active.edit?' · Ajustado':''}</small>
              <button className="btn secondary" disabled={!!staged} onClick={()=>changeDraft({shape:active.shape,...active.edit})}><PenLine size={14}/>Editar dimensões e cotas</button>
            </>}
            {linked.map(row=><div className="vm-plan" key={row.id}>
              <b>{row.code} · {row.service||row.name}</b><span>{dateBR(row.start)} – {dateBR(row.end)}</span>
              <span>{Math.round(row.actualPct||0)}% aprovado{row.critical?' · Caminho crítico':''}</span>
            </div>)}
          </>}
        </>}
        {!draft&&<Terrain {...{data,model,staged,busy}} change={changeStage} commit={t=>commit(()=>setGround(data.vdc?.model,t),'Terreno 3D · '+(t.surface?.name||t.useControls&&'Marcos'||'Desvinculado'))} report={warn}/>}
        {error&&<div role="alert" className="vm-alert">{error}</div>}
      </div>
    </div>
  </section>;
}
export default function VdcModel(props){
  const {data,onAction}=props;
  const model=useMemo(()=>modelGeometry(data,surveyRecords(data)),[data]);
  if(!model.items.length)return <div className="vm-root vm-empty">
    <Box/><b>{!model.metric?'Modelo sem escala métrica':'Inclua um projeto na planta'}</b>
    <p>Abra um desenho em metros para ver as redes, os lotes e os trechos em 3D.</p>
    <button className="btn primary" onClick={()=>onAction({type:'projects'})}>Projetos e arquivos</button></div>;
  return <Model {...props} model={model}/>;
}
