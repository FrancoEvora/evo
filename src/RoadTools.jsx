import React,{useMemo,useState} from 'react';
import {Modal} from './Forms';
import Plan from './Plan';
import {disciplines,num} from './model';
import {generateSections,applyGenerated,updateSectionGeometry,projectRoads,lineLength,geometryKey} from './roads';
import {importGeoJSON} from './import';

export function AutoSections({data,onSave,onClose,onImport}){
 const [discipline,setDiscipline]=useState('Drenagem'),[max,setMax]=useState(''),[excluded,setExcluded]=useState(new Set()),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const result=useMemo(()=>{try{return generateSections(data,{discipline,maxLength:max===''?0:Number(max)});}catch(e){return {error:e.message,candidates:[]};}},[data,discipline,max]);
 const candidates=result.candidates,chosen=candidates.filter(c=>!excluded.has(c.key));
 const preview={...data,sections:candidates.map(c=>({...c,id:c.key,target:1,unit:'un'})),entries:[],resources:[],expenses:[]};
 function change(fn){fn();setExcluded(new Set());setSelected(null);setError('');}
 return <Modal wide title="Gerar trechos pelas vias" subtitle="Divisão automática nos cruzamentos e nas extremidades dos eixos." onClose={()=>!busy&&onClose()}>
 {!projectRoads(data).length?<><div className="info-box">Importe o sistema viário como eixos em GeoJSON (LineString ou MultiLineString). Polígonos de ruas, imagens e PDFs precisam ser convertidos em eixos antes da geração.</div><button className="btn primary" onClick={onImport}>Importar sistema viário</button></>:<>
 <div className="form-grid"><label className="field"><span>Disciplina dos novos trechos</span><select value={discipline} onChange={e=>change(()=>setDiscipline(e.target.value))}>{disciplines.map(d=><option key={d}>{d}</option>)}</select></label><label className="field"><span>Comprimento máximo (m) • opcional</span><input type="number" min="1" step="any" disabled={!data.mapReference?.metersPerUnit} placeholder={data.mapReference?.metersPerUnit?'Somente cruzamentos':'Base sem escala métrica'} value={max} onChange={e=>change(()=>setMax(e.target.value))}/></label></div>
 <p className="form-hint">Os eixos devem se encontrar geometricamente. Vias com “nivel” diferente não formam cruzamento. Comprimentos geográficos são aproximados. A geração não calcula volumes nem custos.</p>
 {result.error?<div className="form-error" role="alert">{result.error}</div>:<><div className="generation-summary"><b>{chosen.length} de {candidates.length} novos trechos selecionados</b><span>{result.skipped} já existentes • {result.duplicates} eixos duplicados ignorados</span></div>
 {!!candidates.length&&<><div className="generation-preview"><Plan compact data={preview} selected={selected} onSelect={setSelected}/></div><div className="generation-selection"><button className="text-button" onClick={()=>setExcluded(new Set())}>Selecionar todos</button><button className="text-button" onClick={()=>setExcluded(new Set(candidates.map(c=>c.key)))}>Desmarcar todos</button></div><div className="generation-list">{candidates.map(c=><label key={c.key} className={selected===c.key?'active':''}><input type="checkbox" checked={!excluded.has(c.key)} onChange={e=>{const next=new Set(excluded);e.target.checked?next.delete(c.key):next.add(c.key);setExcluded(next);setSelected(c.key);}}/><span>{c.name}<small>{c.lengthMeters!==null?`${num(c.lengthMeters)} m de eixo`:'Comprimento métrico não definido'}</small></span><button type="button" className="text-button" onClick={()=>setSelected(c.key)}>Ver</button></label>)}</div></>}
 {!candidates.length&&<p className="info-box">Não há novos trechos nesta configuração. Os existentes continuam disponíveis para ajuste na planta.</p>}
 <p className="form-hint">Os trechos serão adicionados, preservando medições e custos existentes. Confira a quantidade e a unidade de cada serviço antes de registrar execução. Verifique sobreposições com trechos manuais.</p></>}
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy||!chosen.length||!!result.error} onClick={async()=>{setBusy(true);setError('');try{await onSave(applyGenerated(data,chosen),`${chosen.length} trechos gerados a partir do sistema viário`);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Salvando…':`Criar ${chosen.length} trechos`}</button></div></>}
 </Modal>;
}

export function GeometryEditor({data,section,background,onSave,onClose}){
 const [points,setPoints]=useState(()=>section.points.map(p=>[...p])),[vertex,setVertex]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const preview={...data,sections:data.sections.map(s=>s.id===section.id?{...s,points}:s)};
 return <Modal wide title="Ajustar traçado do trecho" subtitle={section.name} onClose={()=>!busy&&onClose()}>
 <p className="form-hint">Arraste os pontos preenchidos. Clique nos pontos brancos para inserir vértices. Pelo teclado, selecione um ponto e use as setas (Shift para passos maiores).</p>
 <div className="geometry-editor"><Plan data={preview} selected={section.id} onSelect={()=>{}} background={background} editPoints={points} onEditPoints={setPoints} editVertex={vertex} onEditVertex={setVertex}/></div>
 <div className="editor-actions"><span>{points.length} pontos{data.mapReference?.metersPerUnit?` • ${num(lineLength(points)*data.mapReference.metersPerUnit)} m de eixo`:''}</span><button className="btn secondary small" disabled={points.length<=2||vertex===null} onClick={()=>{setPoints(points.filter((_,i)=>i!==vertex));setVertex(null);}}>Remover ponto selecionado</button><button className="text-button" onClick={()=>{setPoints(section.points.map(p=>[...p]));setVertex(0);}}>Restaurar traçado</button></div>
 <p className="info-box">O ajuste altera somente o traçado e o comprimento de referência. Quantidades previstas, medições, recursos e custos permanecem vinculados ao mesmo trecho. Revise os quantitativos se necessário.</p>
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={async()=>{setBusy(true);try{await onSave(updateSectionGeometry(data,section.id,points),`Traçado ajustado: ${section.name}`);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Salvando…':'Salvar traçado'}</button></div>
 </Modal>;
}

export function GeometryImport({data,raw,fileName,onSave,onClose,onGenerated}){
 const [mode,setMode]=useState(data.mapReference?.coordinateMode||'unscaled'),[role,setRole]=useState('roads'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const parsed=useMemo(()=>{try{return importGeoJSON(raw,{coordinateMode:mode,reference:data.mapReference});}catch(e){return {error:e.message};}},[raw,mode,data.mapReference]);
 const incompatible=!data.mapReference&&(data.demo||data.lots?.length||data.sections.some(s=>s.points.length)||data.roads?.length);
 return <Modal title="Importar base vetorial" subtitle={fileName} onClose={()=>!busy&&onClose()}>
 <label className="field"><span>Como usar as linhas do arquivo</span><select value={role} onChange={e=>setRole(e.target.value)}><option value="roads">Sistema viário • eixos para gerar trechos</option><option value="sections">Trechos de serviço já definidos</option></select></label>
 <label className="field"><span>Coordenadas do arquivo</span><select disabled={!!data.mapReference} value={mode} onChange={e=>setMode(e.target.value)}><option value="unscaled">Sem escala confirmada • apenas geometria</option><option value="meters">Projetadas em metros (ex.: UTM)</option><option value="geographic">Longitude / latitude em graus (WGS84)</option></select></label>
 <p className="form-hint">Use eixos centrais das ruas, não bordas de pavimento. “nome” ou “rua” identifica a via; “nivel” separa cruzamentos em alturas diferentes. Para arquivos adicionais, mantenha a mesma projeção e zona da base original.</p>
 {incompatible&&<div className="form-error">Esta planta já tem geometrias sem referência de importação. Crie um projeto vazio para importar uma base viária alinhada.</div>}
 {parsed.error?<div className="form-error" role="alert">{parsed.error}</div>:<div className="import-summary"><h3>{parsed.lots.length} polígonos e {parsed.roads.length} linhas</h3><p>{parsed.ignored>0?`${parsed.ignored} elementos de tipos não suportados serão ignorados. `:''}{role==='roads'?'As vias serão guardadas como base. Na próxima etapa, confira os trechos gerados.':'As linhas serão cadastradas como trechos; revise seus quantitativos.'}</p></div>}
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy||!!parsed.error||!!incompatible} onClick={async()=>{setBusy(true);setError('');try{const existing=new Set((data.roads||[]).map(r=>`${r.level||0}|${geometryKey(r.points)}`));const roads=parsed.roads.filter(r=>{const k=`${r.level}|${geometryKey(r.points)}`;if(existing.has(k))return false;existing.add(k);return true;});await onSave({...data,mapReference:parsed.mapReference,sourceExtent:parsed.extent,lots:[...(data.lots||[]),...parsed.lots],roads:role==='roads'?[...(data.roads||[]),...roads]:(data.roads||[]),sections:role==='sections'?[...data.sections,...parsed.sections]:data.sections},`Base vetorial importada: ${fileName}`);if(role==='roads'&&parsed.roads.length)onGenerated();else onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Importando…':role==='roads'?'Importar e gerar trechos':'Importar geometria'}</button></div>
 </Modal>;
}
