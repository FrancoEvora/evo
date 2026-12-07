import React,{useMemo,useState} from 'react';
import {Modal} from './Forms';
import Plan from './Plan';
import {emptyProject,num} from './model';
import {DXF_UNITS} from './dxf';
import {parseCadFile,prepareCadImport} from './cadImport';

export function CadImportDialog({data,file,text,parsed:initial,onClose,onSave,canSave,onCreateProject}){
 const [parsed,setParsed]=useState(initial),[selected,setSelected]=useState(initial.features.map(f=>f.id)),[layers,setLayers]=useState({}),[unit,setUnit]=useState(initial.unit||''),[confirmed,setConfirmed]=useState(false),[reviewed,setReviewed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const base=useMemo(()=>data.demo?emptyProject('Prévia do arquivo'):data,[data]);
 const layerList=[...new Set(parsed.features.map(f=>f.layer))];
 const prepared=useMemo(()=>{try{return prepareCadImport(base,parsed,{selected,layers,confirmedReference:confirmed,source:{name:file.name}});}catch(e){return {error:e.message};}},[base,parsed,selected,layers,confirmed,file.name]);
 const preview=!prepared.error?{...base,roads:[...(base.roads||[]),...prepared.roads],lots:[...(base.lots||[]),...prepared.lots],cadDetails:[...(base.cadDetails||[]),...prepared.details],mapReference:prepared.mapReference}:null;
 const isLand=parsed.format==='landxml',hasExisting=!!base.mapReference;
 async function changeUnit(value){setUnit(value);setBusy(true);setError('');setReviewed(false);try{setParsed(await parseCadFile(text,'dxf',value));}catch(e){setParsed({...parsed,features:[],requiresUnit:true});setError(e.message);}finally{setBusy(false);}}
 const count=!prepared.error?prepared.roads.length+prepared.lots.length+prepared.details.length:0;
 return <Modal wide title={isLand?'Importar LandXML':'Importar DXF'} subtitle={file.name} onClose={()=>!busy&&onClose()}>
  <p className="form-hint">Confira a prévia e selecione o que pertence à obra. A importação adiciona elementos à base e preserva os registros existentes.</p>
  {!isLand&&<label className="field"><span>Unidade do desenho</span><select value={unit} disabled={busy} onChange={e=>changeUnit(e.target.value)}><option value="">Selecione a unidade</option>{Object.entries(DXF_UNITS).map(([id,u])=><option key={id} value={id}>{u.label}</option>)}</select></label>}
  {isLand&&<div className="cad-source-summary">Unidade de origem: {parsed.sourceUnit} • Leitura em metros<br/>Referência: {parsed.crs||'Sistema de coordenadas não informado no arquivo'}</div>}
  {isLand?<><div className="generation-selection"><button className="text-button" onClick={()=>{setSelected(parsed.features.map(f=>f.id));setReviewed(false);}}>Selecionar todos</button><button className="text-button" onClick={()=>{setSelected([]);setReviewed(false);}}>Desmarcar todos</button></div><div className="cad-elements">{parsed.features.map(f=><label className="cad-element" key={f.id}><input type="checkbox" checked={selected.includes(f.id)} onChange={e=>{setSelected(e.target.checked?[...selected,f.id]:selected.filter(id=>id!==f.id));setReviewed(false);}}/><span><b>{f.name}</b><small>{f.kind==='alignment'?'Eixo viário':'Lote'} • {num(f.length)} m {f.kind==='parcel'?'de perímetro':'de comprimento'}</small></span></label>)}</div></>:<div className="cad-elements">{layerList.map(layer=><label className="cad-layer" key={layer}><span><b>{layer}</b><small>{parsed.features.filter(f=>f.layer===layer).length} elementos</small></span><select aria-label={`Uso da camada ${layer}`} value={layers[layer]||'reference'} onChange={e=>{setLayers({...layers,[layer]:e.target.value});setReviewed(false);}}><option value="reference">Desenho de referência</option><option value="roads">Eixos viários → gerar trechos</option><option value="lots">Lotes → contornos fechados</option><option value="ignore">Não importar</option></select></label>)}</div>}
  {!isLand&&<p className="form-hint">Escolha somente camadas de eixos centrais como vias. Bordas de pavimento, muros e redes não são eixos viários. As linhas de referência permanecem visíveis sem gerar trechos.</p>}
  {hasExisting&&<label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>Confirmei a mesma origem e projeção da base atual; não é feita reprojeção automática.</label>}
  {prepared.error?<p className="info-box">{prepared.error}</p>:<><div className="generation-summary"><b>{prepared.roads.length} vias • {prepared.lots.length} lotes • {prepared.details.length} referências</b><span>{prepared.skipped} duplicados ignorados</span></div><div className="generation-preview"><Plan compact data={preview} selected={null} onSelect={()=>{}}/></div></>}
  {!!parsed.warnings.length&&<details className="cad-warnings" open><summary>{parsed.warnings.length} avisos de leitura</summary><ul>{parsed.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}
  <p className="form-hint">Curvas são representadas com tolerância visual de 1 cm antes de transformações de blocos. Encontros serão avaliados em planta (XY); confira passagens em níveis diferentes. Não são extraídos volumes, superfícies, redes ou preços nesta versão.</p>
  <label className="check"><input type="checkbox" checked={reviewed} onChange={e=>setReviewed(e.target.checked)}/>Conferi a escala, os eixos e os avisos da prévia.</label>
  {!canSave&&<p className="info-box">Prévia livre. Para guardar o original e importar a base, entre na sua conta e abra um projeto real.</p>}
  {error&&<div className="form-error" role="alert">{error}</div>}
  <div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button>{!canSave?<button className="btn primary" onClick={onCreateProject}>Criar projeto real</button>:<button className="btn primary" disabled={busy||!reviewed||!count} onClick={async()=>{setBusy(true);setError('');try{await onSave(parsed,{selected,layers,confirmedReference:confirmed});}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Importando…':'Importar base'}</button>}</div>
 </Modal>;
}

export function ImportGuide({onClose,onChoose,onExample}){
 return <Modal title="Preparar arquivos do Civil 3D" subtitle="LandXML para dados técnicos; DXF para desenho e eixos em linhas." onClose={onClose}>
 <div className="native-formats"><div><b>LandXML (.xml) · recomendado</b><p>No Civil 3D, use Saída / Output → Exportar para LandXML. Selecione alinhamentos e parcelas. Preferencialmente, exporte em metros. Linhas, arcos e clotóides são suportados; outros elementos serão informados nos avisos.</p></div><div><b>DXF (.dxf) · alternativa e complemento</b><p>Exporte em DXF ASCII com entidades básicas. Separe eixos, lotes e detalhes por camada. Na importação, confirme a unidade e escolha a finalidade de cada camada. Textos, hachuras, splines e objetos proxy não são representados nesta versão.</p></div><div><b>DWG / RVT · originais</b><p>Guarde os arquivos de autoria como referência. A leitura direta desses formatos ainda depende da integração Autodesk.</p></div></div>
 <p className="form-hint">Use a mesma origem e projeção em todos os arquivos. Limite de 10 MB por arquivo. O exemplo abaixo é sintético e serve apenas para conhecer a prévia.</p>
 <div className="modal-actions cad-guide-actions"><button className="btn secondary" onClick={()=>onExample('xml')}>Exemplo LandXML</button><button className="btn secondary" onClick={()=>onExample('dxf')}>Exemplo DXF</button><button className="btn primary" onClick={onChoose}>Selecionar XML ou DXF</button></div>
 </Modal>;
}
