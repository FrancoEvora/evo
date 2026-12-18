import React,{useMemo,useState} from 'react';
import {Modal} from './Forms';
import Plan from './Plan';
import {num} from './model';
import {DXF_UNITS} from './dxf';
import {parseCadFile} from './cadImport';
import {parseDwgFile} from './dwg';
import {cadDisciplines,guessDiscipline} from './cadDiscipline';
import {priorSources,stageDrawing} from './cadStage';
import {analyzeCadImport,resolveCadRoles,cadRoleLabels,mergeCadLayerRules,cadDecisionReport,resolvedCadDecisions,ownValue} from './cadIntelligence';

function RoleSelect({label,value,onChange,placeholder,restricted=false}) {
  return <select aria-label={label} value={value||''} onChange={e=>onChange(e.target.value)}>
    <option value="">{placeholder}</option>
    {Object.entries(cadRoleLabels).filter(([role])=>!restricted||['reference','ignore'].includes(role))
      .map(([role,title])=><option key={role} value={role}>{title}</option>)}
  </select>;
}

function ElementList({features,roles,items,override}){
  const [open,setOpen]=useState(false),[query,setQuery]=useState(''),[max,setMax]=useState(30);
  const selected=open?features.filter(f=>(f.name+' '+f.id).toLowerCase().includes(query.toLowerCase())):[];
  return <details className="cad-individual" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary>Ajustar elementos desta camada</summary>
    {open&&<>
      <input type="search" placeholder="Nome ou identificador" value={query} onChange={e=>setQuery(e.target.value)}/>
      {selected.slice(0,max).map(f=><div className="cad-layer" key={f.id}>
        <span>{f.name}<small>{f.id} · {f.kind==='structure'?'Ponto':num(f.length)+' m'}</small></span>
        <RoleSelect label={'Elemento '+f.id} placeholder={cadRoleLabels[roles[f.id]]}
          value={ownValue(items,f.id)} restricted={['pipe','structure'].includes(f.kind)} onChange={v=>override(f.id,v)}/>
      </div>)}
      {selected.length>max&&<button className="text-button" onClick={()=>setMax(max+30)}>Mostrar mais</button>}
    </>}
  </details>;
}

const MemoPlan=React.memo(Plan);
const noop=()=>{};
export function CadImportDialog({data,file,sha256,text,parsed:initial,requestedDiscipline,onClose,onSave,canSave,project,owner,multiple,position,onSkip,last}){
 const [drawing,setDrawing]=useState(initial),[overrides,setOverrides]=useState({}),[items,setItems]=useState({});
 const [smart,setSmart]=useState(true),[useRules,setUseRules]=useState(true),[remember,setRemember]=useState(true);
 const [query,setQuery]=useState(''),[unit,setUnit]=useState(initial.unit||''),[confirmed,setConfirmed]=useState(false);
 const [reviewed,setReviewed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const current=data.files.find(f=>f.cadImport?.sha256===sha256)?.cadImport;
 const [discipline,setDiscipline]=useState(()=>current?.discipline||
   (Object.hasOwn(cadDisciplines,requestedDiscipline)?requestedDiscipline:guessDiscipline(file.name,initial)));
 const [replaceId,setReplaceId]=useState(''),[max,setMax]=useState(80);
 const [acceptRevision,setAcceptRevision]=useState(false);
 const parsed=useMemo(()=>({...drawing,discipline}),[drawing,discipline]);
 const priors=current?[]:priorSources(data,sha256,discipline);
 const isLand=parsed.format==='landxml',hasExisting=!!data.mapReference;
 const title=isLand?'LandXML':parsed.format.toUpperCase();
 const extent=data.cadSources?.find(s=>s.discipline==='urbanismo'&&!s.supersededBy)?.sourceExtent||data.sourceExtent;
 const rules=useMemo(()=>(data.cadLayerRules||[]).filter(r=>(r.discipline||'outros')===discipline),[data.cadLayerRules,discipline]);
 const analysis=useMemo(()=>analyzeCadImport(parsed,useRules?rules:[],extent),[parsed,rules,useRules,extent]);
 const result=useMemo(()=>{
   const roles=resolveCadRoles(parsed,analysis,{smart,overrides,items});
   const classification=resolvedCadDecisions(parsed,analysis,roles,overrides,smart,items);
   const report=cadDecisionReport(parsed,analysis,roles,overrides,smart,items);
   try{
    const stage=stageDrawing(data,parsed,{roles,classification,confirmedReference:true,sha256,file,owner,project,replaceId,
      smartReport:report,layerRules:!isLand&&remember?mergeCadLayerRules(data.cadLayerRules,overrides,discipline):undefined});
    return {stage,classification,roles,report};
   }catch(e){return {problem:e.message,classification,roles,report};}
 },[analysis,parsed,data,smart,overrides,items,remember,sha256,file,owner,project,replaceId]);
 const {stage,classification,roles,report,problem}=result;
 const groups=useMemo(()=>{
   const map=new Map();
   for(const f of parsed.features){
     const key=isLand?f.id:f.layer;
     if(!map.has(key))map.set(key,{key,name:isLand?f.name:f.layer,features:[]});
     map.get(key).features.push(f);
   }
   return [...map.values()];
 },[parsed,isLand]);
 const visible=groups.filter(g=>g.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
 const outside=Object.values(analysis.decisions).filter(d=>d.outside).length;
 function resetReview(){setReviewed(false);setConfirmed(false);setAcceptRevision(false);}
 function override(key,value,setter=setOverrides){
   setter(current=>{const next={...current,[key]:value};if(!value)delete next[key];return next;});
   resetReview();
 }
 function restore(enabled){setSmart(enabled);setOverrides({});setItems({});resetReview();}
 async function changeUnit(value){
   setUnit(value);setBusy(true);setError('');resetReview();
   try{
     if(!value){setDrawing({...drawing,features:[],requiresUnit:true});return;}
     const next=parsed.format==='dwg'?await parseDwgFile(file,value):await parseCadFile(text,'dxf',value);
     setDrawing(next);setOverrides({});setItems({});
   }catch(e){setDrawing({...drawing,features:[],requiresUnit:true});setError(e.message);}finally{setBusy(false);}
 }
 return <Modal wide title={'Conferir '+title} subtitle={(multiple?position+' · ':'')+file.name} onClose={()=>!busy&&onClose()}>
  <div className="cad-workspace">
   <div className="cad-settings">
    <label className="field"><span>Disciplina</span><select value={discipline} disabled={busy||!!current?.discipline} onChange={e=>{setDiscipline(e.target.value);setReplaceId('');restore(true);}}>
      {Object.entries(cadDisciplines).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
    {!isLand?<label className="field"><span>Unidade do desenho</span><select value={unit} disabled={busy} onChange={e=>changeUnit(e.target.value)}>
      <option value="">Selecione a unidade</option>{Object.entries(DXF_UNITS).map(([id,u])=><option key={id} value={id}>{u.label}</option>)}
    </select></label>:<div className="field"><span>Unidade de origem</span><b>{parsed.sourceUnit}</b></div>}
   </div>
   {current?.discipline?<p className="form-hint">Este arquivo já está na obra. Ao acrescentar camadas, a disciplina original será mantida.</p>:
    hasExisting&&<p className="form-hint">O novo desenho será sobreposto à planta. {priors.length>0?'Para substituir um arquivo da mesma disciplina, escolha a revisão abaixo.':'Os demais projetos serão mantidos.'}</p>}
   {!!priors.length&&<label className="field"><span>Tratamento do arquivo</span>
    <select value={replaceId} onChange={e=>{setReplaceId(e.target.value);resetReview();}}>
     <option value="">Anexar como novo projeto</option>
     {priors.map(s=><option key={s.fileId} value={s.fileId}>Revisar {s.name} · R{s.revision||1}</option>)}
    </select></label>}
   {busy&&<p className="info-box" role="status">Atualizando a escala…</p>}
   {error&&<p className="form-error" role="alert">{error}</p>}
   {!parsed.requiresUnit&&<>
    {parsed.caution&&<div className="cad-warnings" role="status">{parsed.caution}</div>}
    <div className="cad-tallies">{Object.entries(report.counts).map(([k,n])=><div key={k}><b>{num(n)}</b>{({roads:'Eixos',lots:'Lotes',reference:'Referências',ignore:'Fora da seleção'})[k]}</div>)}</div>
    {stage&&<>
      <div className="generation-preview"><MemoPlan compact data={stage.next} selected={null} onSelect={noop}/></div>
      <div className="cad-measures"><span>Dimensões da seleção <b>{num(stage.prepared.sourceExtent[2]-stage.prepared.sourceExtent[0])} × {num(stage.prepared.sourceExtent[3]-stage.prepared.sourceExtent[1])} m</b></span>
        <span>{stage.prepared.skipped} duplicados ignorados</span>
      </div>
      {stage.comparison&&<p className="cad-warnings"><b>Comparação com a revisão anterior</b><br/>{stage.comparison.retained} geometrias mantidas · {stage.comparison.added} novas · {stage.comparison.removed} retiradas da planta. A revisão anterior permanece nos originais.</p>}
    </>}
    <p className="form-hint">Coordenadas do arquivo · {parsed.crs||'projeção não informada'}{hasExisting&&<><br/>Base atual · {data.mapReference.crs||data.mapReference.fieldCrs||'projeção não informada'}</>}</p>
   </>}
   {problem&&<p className="form-error" role="alert">{problem}</p>}
   {!!parsed.warnings?.length&&<details className="cad-warnings" open><summary>{parsed.warnings.length} avisos de leitura</summary><ul>{parsed.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
   {!parsed.requiresUnit&&<>
    <h3>Seleção de elementos</h3>
    <p className="form-hint">{report.review} itens para conferir. {outside>0&&outside+' fora da extensão da base. '}Depois de importar, selecione os objetos na planta para definir cada trecho.</p>
    <label className="check"><input type="checkbox" checked={smart} onChange={e=>restore(e.target.checked)}/>Filtrar elementos por camada</label>
    {!isLand&&!!rules.length&&<label className="check"><input type="checkbox" checked={useRules} onChange={e=>{setUseRules(e.target.checked);resetReview();}}/>Usar classificações anteriores desta disciplina</label>}
    <div className="generation-selection">
     <button className="text-button" onClick={()=>restore(true)}>Reaplicar filtro de importação</button>
     <button className="text-button" onClick={()=>{setOverrides(Object.fromEntries(groups.map(g=>[g.key,'ignore'])));setItems({});setRemember(false);resetReview();}}>Desmarcar todos</button>
    </div>
    <label className="field"><span>Buscar {isLand?'elemento':'camada'}</span><input value={query} onChange={e=>{setQuery(e.target.value);setMax(80);}} placeholder="Nome da via, lote ou camada"/></label>
    <div className="cad-elements smart-cad-elements">{visible.slice(0,max).map(group=>{
      const decisions=group.features.map(f=>classification[f.id]), counts={};
      for(const f of group.features)counts[roles[f.id]]=(counts[roles[f.id]]||0)+1;
      const reasons=[...new Set(decisions.map(d=>d.reason))];
      const summary=Object.entries(counts).map(([role,n])=>n+' '+cadRoleLabels[role].toLowerCase()).join(' · ');
      return <div className="smart-cad-row" key={group.key}>
        <div className="cad-layer"><span><b>{group.name}</b><small>{summary}</small></span>
          <RoleSelect label={'Uso '+(isLand?'do elemento ':'da camada ')+group.name} placeholder={smart?'Filtro de importação':'Padrão manual'}
            value={ownValue(overrides,group.key)} restricted={group.features.some(f=>['structure','pipe'].includes(f.kind))}
            onChange={v=>{override(group.key,v);setItems(current=>{const next={...current};for(const f of group.features)delete next[f.id];return next;});}}/>
        </div>
        <p>{reasons.slice(0,3).join(' ')}</p>
        {!isLand&&<ElementList features={group.features} roles={roles} items={items} override={(id,v)=>override(id,v,setItems)}/>}
      </div>;
    })}{!visible.length&&<p className="form-hint">Nenhum elemento encontrado.</p>}
    {visible.length>max&&<button className="text-button" onClick={()=>setMax(max+80)}>Mostrar mais</button>}</div>
    {!isLand&&<label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Guardar escolhas por camada nesta disciplina</label>}
    {stage?.comparison&&<label className="check"><input type="checkbox" checked={acceptRevision} onChange={e=>setAcceptRevision(e.target.checked)}/>Confirmo a substituição das geometrias da revisão anterior conforme a comparação.</label>}
    {hasExisting&&<label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Conferi a sobreposição, a origem e a projeção. O Manny não reprojeta o desenho.</label>}
    <label className="check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>Confirmei a disciplina ({cadDisciplines[discipline]}) e conferi a escala, as geometrias e os avisos da prévia.</label>
   </>}
   {!canSave&&<p className="form-hint">Prévia local. A gravação exige um projeto real aberto na sua conta.</p>}
   <div className="modal-actions">
    <button className="btn secondary" onClick={onClose}>Cancelar</button>
    {multiple&&<button className="text-button" onClick={onSkip}>Pular arquivo</button>}
    <button className="btn primary" disabled={busy||!stage||!reviewed||(hasExisting&&!confirmed)||(!!stage?.comparison&&!acceptRevision)} onClick={()=>onSave(stage)}>{last?'Revisar conjunto':'Próximo arquivo'}</button>
   </div>
  </div>
 </Modal>;
}
