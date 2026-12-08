import React,{useMemo,useState} from 'react';
import {Modal} from './Forms';
import Plan from './Plan';
import {emptyProject,num} from './model';
import {DXF_UNITS} from './dxf';
import {parseCadFile,prepareCadImport} from './cadImport';
import {analyzeCadImport,resolveCadRoles,cadRoleLabels,mergeCadLayerRules,cadDecisionReport,resolvedCadDecisions,ownValue} from './cadIntelligence';

export function CadImportDialog({data,file,text,parsed:initial,onClose,onSave,canSave,onCreateProject}){
 const [parsed,setParsed]=useState(initial),[overrides,setOverrides]=useState({}),[smart,setSmart]=useState(true),[useRules,setUseRules]=useState(true),[remember,setRemember]=useState(true),[query,setQuery]=useState(''),[unit,setUnit]=useState(initial.unit||''),[confirmed,setConfirmed]=useState(false),[reviewed,setReviewed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const base=useMemo(()=>data.demo?emptyProject('Prévia do arquivo'):data,[data]);
 const analysis=useMemo(()=>analyzeCadImport(parsed,useRules?(base.cadLayerRules||[]):[]),[parsed,base.cadLayerRules,useRules]);
 const roles=useMemo(()=>resolveCadRoles(parsed,analysis,{smart,overrides}),[parsed,analysis,smart,overrides]);
 const classification=useMemo(()=>resolvedCadDecisions(parsed,analysis,roles,overrides,smart),[parsed,analysis,overrides,roles,smart]);
 const report=cadDecisionReport(parsed,analysis,roles,overrides,smart);
 const prepared=useMemo(()=>{try{return prepareCadImport(base,parsed,{roles,classification,confirmedReference:confirmed,source:{name:file.name}});}catch(e){return {error:e.message};}},[base,parsed,roles,classification,confirmed,file.name]);
 const preview=!prepared.error?{...base,roads:[...(base.roads||[]),...prepared.roads],lots:[...(base.lots||[]),...prepared.lots],cadDetails:[...(base.cadDetails||[]),...prepared.details],mapReference:prepared.mapReference}:null;
 const isLand=parsed.format==='landxml',hasExisting=!!base.mapReference;
 const groups=useMemo(()=>{const groups=new Map();for(const f of parsed.features){const key=isLand?f.id:f.layer;if(!groups.has(key))groups.set(key,{key,name:isLand?f.name:f.layer,features:[]});groups.get(key).features.push(f);}return [...groups.values()];},[parsed,isLand]);
 const visible=groups.filter(g=>g.name.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR')));
 function override(key,value){setOverrides(current=>{const next={...current,...(value?{[key]:value}:{})};if(!value)delete next[key];return next;});setReviewed(false);}
 async function changeUnit(value){setUnit(value);setBusy(true);setError('');setReviewed(false);try{setParsed(await parseCadFile(text,'dxf',value));}catch(e){setParsed({...parsed,features:[],requiresUnit:true});setError(e.message);}finally{setBusy(false);}}
 const count=!prepared.error?prepared.roads.length+prepared.lots.length+prepared.details.length:0;
 return <Modal wide title={isLand?'Importar LandXML':'Importar DXF'} subtitle={file.name} onClose={()=>!busy&&onClose()}>
  <div className="smart-import-summary"><h3>Seleção inteligente da obra</h3><p>O Manny sugere vias, lotes e referências úteis pelo tipo de elemento, nome e geometria. Anotações e itens sem função clara ficam fora da seleção. Confira as decisões abaixo; o arquivo original é preservado inteiro.</p>
   <label className="check"><input type="checkbox" checked={smart} onChange={e=>{setSmart(e.target.checked);setOverrides({});setReviewed(false);}}/>Selecionar automaticamente o que interessa à obra</label>
   <div className="smart-import-counts"><span><b>{report.counts.roads}</b> eixos</span><span><b>{report.counts.lots}</b> lotes</span><span><b>{report.counts.reference}</b> referências</span><span><b>{report.counts.ignore}</b> não selecionados</span></div>
   {!!report.review&&<p>{report.review} elementos têm classificação incerta ou reutilizada. Revise os motivos antes de importar.</p>}
  </div>
  {!isLand&&<label className="field"><span>Unidade do desenho</span><select value={unit} disabled={busy} onChange={e=>changeUnit(e.target.value)}><option value="">Selecione a unidade</option>{Object.entries(DXF_UNITS).map(([id,u])=><option key={id} value={id}>{u.label}</option>)}</select></label>}
  {isLand&&<div className="cad-source-summary">Unidade de origem: {parsed.sourceUnit} • Leitura em metros<br/>Referência: {parsed.crs||'Sistema de coordenadas não informado no arquivo'}</div>}
  {!isLand&&!!base.cadLayerRules?.length&&<label className="check"><input type="checkbox" checked={useRules} onChange={e=>{setUseRules(e.target.checked);setReviewed(false);}}/>Usar classificações anteriores deste projeto</label>}
  <div className="generation-selection"><button className="text-button" onClick={()=>{setSmart(true);setOverrides({});setReviewed(false);}}>Reaplicar seleção automática</button><button className="text-button" onClick={()=>{setOverrides(Object.fromEntries(groups.map(g=>[g.key,'ignore'])));setReviewed(false);}}>Desmarcar todos</button></div>
  <label className="field"><span>Buscar {isLand?'elemento':'camada'}</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nome da via, lote ou camada"/></label>
  <div className="cad-elements smart-cad-elements">{visible.map(group=>{
   const decisions=group.features.map(f=>classification[f.id]);const counts={};for(const f of group.features)counts[roles[f.id]]=(counts[roles[f.id]]||0)+1;
   const reasons=[...new Set(decisions.map(d=>d.reason))];const automatic=Object.entries(counts).map(([role,n])=>`${n} ${cadRoleLabels[role].toLowerCase()}`).join(' • ');
   return <div className="smart-cad-row" key={group.key}><div className="cad-layer"><span><b>{group.name}</b><small>{automatic}{isLand?` • ${num(group.features[0].length)} m`:''}</small></span><select aria-label={`Uso ${isLand?'do elemento':'da camada'} ${group.name}`} value={ownValue(overrides,group.key)||''} onChange={e=>override(group.key,e.target.value)}><option value="">{smart?'Seleção automática':'Padrão manual'}</option>{Object.entries(cadRoleLabels).map(([role,label])=><option key={role} value={role}>{label}</option>)}</select></div><p>{reasons.slice(0,3).join(' ')}</p>{Object.keys(counts).length>1&&<small>Camada mista: cada elemento usa a classificação indicada; uma escolha manual acima vale para toda a camada.</small>}</div>;
  })}{!visible.length&&<p className="form-hint">Nenhum elemento encontrado nesta busca.</p>}</div>
  {!isLand&&<label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>Guardar minhas classificações manuais para próximas importações neste projeto</label>}
  <p className="form-hint">Nomes de camadas são indícios. Bordas de pavimento, muros e redes não são eixos viários. Elementos de referência ficam na planta e não geram trechos.</p>
  {hasExisting&&<label className="check"><input type="checkbox" checked={confirmed} onChange={e=>{setConfirmed(e.target.checked);setReviewed(false);}}/>Confirmei a mesma origem e projeção da base atual; não é feita reprojeção automática.</label>}
  {prepared.error?<p className="info-box">{prepared.error}</p>:<><div className="generation-summary"><b>{prepared.roads.length} vias • {prepared.lots.length} lotes • {prepared.details.length} referências novas</b><span>{prepared.skipped} duplicados ignorados</span></div><div className="generation-preview"><Plan compact data={preview} selected={null} onSelect={()=>{}}/></div></>}
  {!!parsed.warnings.length&&<details className="cad-warnings" open><summary>{parsed.warnings.length} avisos de leitura</summary><ul>{parsed.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
  <p className="form-hint">Curvas são representadas com tolerância visual de 1 cm antes de transformações de blocos. Encontros serão avaliados em planta (XY); confira passagens em níveis diferentes. Não são extraídos volumes, superfícies, redes tipadas ou preços nesta versão.</p>
  <label className="check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>Conferi a escala, os elementos selecionados e os avisos da prévia.</label>
  {!canSave&&<p className="info-box">Prévia livre. Para guardar o original e importar a base, entre na sua conta e abra um projeto real.</p>}
  {error&&<div className="form-error" role="alert">{error}</div>}
  <div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button>{!canSave?<button className="btn primary" onClick={onCreateProject}>Criar projeto real</button>:<button className="btn primary" disabled={busy||!reviewed||!count} onClick={async()=>{setBusy(true);setError('');try{await onSave(parsed,{roles,classification,confirmedReference:confirmed,smartReport:report,layerRules:!isLand&&remember?mergeCadLayerRules(base.cadLayerRules,overrides):undefined});}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Importando…':'Importar seleção'}</button>}</div>
 </Modal>;
}

export function ImportGuide({onClose,onChoose,onExample}){
 return <Modal title="Preparar arquivos do Civil 3D" subtitle="LandXML para dados técnicos; DXF para desenho e eixos em linhas." onClose={onClose}>
 <div className="native-formats"><div><b>LandXML (.xml) · recomendado</b><p>No Civil 3D, use Saída / Output → Exportar para LandXML. Selecione alinhamentos e parcelas. Preferencialmente, exporte em metros. Linhas, arcos e clotóides são suportados; outros elementos serão informados nos avisos.</p></div><div><b>DXF (.dxf) · alternativa e complemento</b><p>Exporte em DXF ASCII com entidades básicas. Separe eixos, lotes e detalhes por camada. Na importação, confirme a unidade e revise a seleção automática. Você pode alterar a finalidade de cada camada. Textos, hachuras, splines e objetos proxy não são representados nesta versão.</p></div><div><b>DWG / RVT · originais</b><p>Guarde os arquivos de autoria como referência. A leitura direta desses formatos ainda depende da integração Autodesk.</p></div></div>
 <p className="form-hint">Use a mesma origem e projeção em todos os arquivos. Limite de 10 MB por arquivo. O exemplo abaixo é sintético e serve apenas para conhecer a prévia.</p>
 <div className="modal-actions cad-guide-actions"><button className="btn secondary" onClick={()=>onExample('xml')}>Exemplo LandXML</button><button className="btn secondary" onClick={()=>onExample('dxf')}>Exemplo DXF</button><button className="btn primary" onClick={onChoose}>Selecionar XML ou DXF</button></div>
 </Modal>;
}
