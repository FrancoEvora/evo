import React,{useEffect,useState,useMemo} from 'react';
import {axisReview} from './axisReview.js';
import {mapLabels} from './sectionMap.js';
import {roadSources} from './roadSources.js';
import {Modal} from './Forms';
import Plan from './Plan';
import {disciplines,num} from './model';
import {applyGenerated,updateSectionGeometry,projectRoads,lineLength} from './roads';

export function AutoSections({data,onSave,onClose,onImport}){
 const [discipline,setDiscipline]=useState('Drenagem'),[max,setMax]=useState(''),[omitted,setExcluded]=useState(null),[selected,setSelected]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [calculation,setCalculation]=useState(null);
 const groups=useMemo(()=>roadSources(data),[data]);
 const [selectedSource,setSelectedSource]=useState(()=>groups[0]?.id||'');
 const axes=useMemo(()=>groups.find(g=>g.id===selectedSource)?.roads||projectRoads(data),[groups,selectedSource,data]);
 const {warnings}=useMemo(()=>axisReview(data,axes),[data,axes]);
 const [focusRequest,locate]=useState(null);
 const linkedElsewhere=selectedSource&&groups.some(g=>g.id!==selectedSource&&g.linked);
 useEffect(()=>{
  let worker,timer,active=true;
  const finish=result=>{if(active)setCalculation({data,discipline,max,result,axes});clearTimeout(timer);worker?.terminate();};
  const start=setTimeout(()=>{try{
   worker=new Worker(new URL('./roads.worker.js',import.meta.url),{type:'module'});
   worker.onmessage=({data:result})=>finish(result);
   worker.onerror=()=>finish({error:'Não foi possível calcular os trechos. Tente novamente.',candidates:[]});
   timer=setTimeout(()=>finish({error:'O cálculo excedeu 30 segundos. Confira as camadas de eixos ou divida a obra por setor.',candidates:[]}),30000);
   worker.postMessage({data:{roads:axes,mapReference:data.mapReference,sections:data.sections.map(({discipline,points,generationKey,level,roadId,generationInterval})=>({discipline,points,generationKey,level,roadId,generationInterval}))},options:{discipline,maxLength:max===''?0:Number(max)}});
  }catch(e){finish({error:e.message,candidates:[]});}},180);
  return ()=>{active=false;clearTimeout(start);clearTimeout(timer);worker?.terminate();};
 },[data,discipline,max,axes]);
 const calculating=!calculation||calculation.axes!==axes||calculation.data!==data||calculation.discipline!==discipline||calculation.max!==max;
 const result=calculating?{candidates:[]}:calculation.result;
 const candidates=result.candidates;
 const fragments=candidates.filter(c=>c.lengthMeters>0&&c.lengthMeters<1);
 const excluded=omitted||new Set(fragments.map(c=>c.key));
 const chosen=candidates.filter(c=>!excluded.has(c.key));
 const preview=useMemo(()=>({...data,sections:candidates.map(c=>({...c,id:c.key,target:1,unit:'un',needsQuantityReview:true})),entries:[],resources:[],expenses:[]}),[data,candidates]);
 const labels=useMemo(()=>mapLabels(preview),[preview]);
 function highlight(id){setSelected(id);locate({id});}
 function change(fn){fn();setExcluded(null);locate(null);setSelected(null);setError('');}
 return <Modal wide title="Gerar trechos pelas vias" subtitle="Confira a divisão por encontros em planta, extremidades e comprimento máximo." onClose={()=>!busy&&onClose()}>
 {!projectRoads(data).length?<><div className="info-box">Importe alinhamentos de um LandXML ou indique camadas de eixos em um DWG ou DXF. Linhas importadas apenas como referência não geram trechos. A criação manual permanece disponível.</div><button className="btn primary" onClick={onImport}>Importar projetos</button></>:<>
 {groups.length>1&&<>
  <label className="field"><span>Fonte dos eixos para a divisão</span>
   <select value={selectedSource} onChange={e=>change(()=>setSelectedSource(e.target.value))}>
    {groups.map((g,i)=><option key={g.id} value={g.id}>{g.label} · {g.roads.length} eixos{i===0?' · sugerido':''}</option>)}
    <option value="">Combinar todos os arquivos</option>
   </select>
  </label>
  <p className="form-hint">A sugestão prioriza eixos com trechos vinculados, depois alinhamentos ou projeto viário e, por fim, a extensão dos eixos. Confira o arquivo. Outros desenhos continuam visíveis para comparação.</p>
  {linkedElsewhere&&<p className="cad-warnings">Já há trechos ligados a outra base. Confira se existe sobreposição antes de adicionar novos trechos.</p>}
 </>}
 <div className="form-grid"><label className="field"><span>Disciplina dos novos trechos</span><select value={discipline} onChange={e=>change(()=>setDiscipline(e.target.value))}>{disciplines.map(d=><option key={d}>{d}</option>)}</select></label><label className="field"><span>Comprimento máximo (m) • opcional</span><input type="number" min="1" step="any" disabled={!data.mapReference?.metersPerUnit} placeholder={data.mapReference?.metersPerUnit?'Somente cruzamentos':'Base sem escala métrica'} value={max} onChange={e=>change(()=>setMax(e.target.value))}/></label></div>
 {warnings.length>0&&<div className="cad-warnings">{warnings.map(message=><p key={message}>{message}</p>)}</div>}
 <p className="form-hint">A divisão considera encontros em planta (XY). Desmarque cruzamentos em desnível e confira os limites. Curvas são aproximadas para localizar encontros; comprimentos dos eixos importados usam suas distâncias de origem. Não são calculados volumes nem custos.</p>
 {calculating?<p className="info-box" role="status">Calculando encontros e trechos… Você pode cancelar ou alterar a configuração.</p>:result.error?<div className="form-error" role="alert">{result.error}</div>:<><div className="generation-summary"><b>{chosen.length} de {candidates.length} novos trechos selecionados</b><span>{result.skipped} já existentes • {result.duplicates} eixos duplicados ignorados</span></div>
 {!!candidates.length&&<><div className="generation-preview"><Plan compact data={preview} selected={selected} onSelect={setSelected} focusRequest={focusRequest} labels={labels}/></div>{!!fragments.length&&<p className="form-hint">Trechos com menos de 1 m começam desmarcados. Confira antes de incluir.</p>}<div className="generation-selection"><button className="text-button" onClick={()=>setExcluded(new Set())}>Selecionar todos</button><button className="text-button" onClick={()=>setExcluded(new Set(candidates.map(c=>c.key)))}>Desmarcar todos</button></div><div className="generation-list">{candidates.map(c=><label key={c.key} className={selected===c.key?'active':''}><input type="checkbox" checked={!excluded.has(c.key)} onChange={e=>{const next=new Set(excluded);e.target.checked?next.delete(c.key):next.add(c.key);setExcluded(next);setSelected(c.key);}}/><span>{labels.get(c.key).code} · {labels.get(c.key).name}<small>{labels.get(c.key).suggestion?'Via sugerida · ':''}{c.lengthMeters!==null?`${num(c.lengthMeters)} m de eixo`:'Comprimento métrico não definido'}{c.lengthMeters>0&&c.lengthMeters<1?' · Conferir fragmento':''}</small></span><button type="button" className="text-button" onClick={()=>highlight(c.key)}>Ver</button></label>)}</div></>}
 {!candidates.length&&<p className="info-box">Não há novos trechos nesta configuração. Os existentes continuam disponíveis para ajuste na planta.</p>}
 <p className="form-hint">Os trechos serão adicionados, preservando medições e custos existentes. Confira a quantidade e a unidade de cada serviço antes de registrar execução. Verifique sobreposições com trechos manuais.</p></>}
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy||calculating||!chosen.length||!!result.error} onClick={async()=>{setBusy(true);setError('');try{await onSave(applyGenerated(data,chosen),`${chosen.length} trechos gerados a partir do sistema viário`);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Salvando…':calculating?'Calculando…':`Criar ${chosen.length} trechos`}</button></div></>}
 </Modal>;
}

export function GeometryEditor({data,section,background,onSave,onClose}){
 const [points,setPoints]=useState(()=>section.points.map(p=>[...p])),[vertex,setVertex]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const preview={...data,sections:data.sections.map(s=>s.id===section.id?{...s,points}:s)};
 return <Modal wide title="Ajustar traçado do trecho" subtitle={section.name} onClose={()=>!busy&&onClose()}>
 <p className="form-hint">Arraste os pontos preenchidos. Clique nos pontos brancos para inserir vértices. Pelo teclado, selecione um ponto e use as setas (Shift para passos maiores).</p>
 <div className="geometry-editor"><Plan data={preview} selected={section.id} onSelect={()=>{}} background={background} editPoints={points} onEditPoints={setPoints} editVertex={vertex} onEditVertex={setVertex}/></div>
 <div className="editor-actions"><span>{points.length} pontos{data.mapReference?.metersPerUnit?` • ${num(lineLength(points)*data.mapReference.metersPerUnit)} m de eixo`:''}</span><button className="btn secondary small" disabled={points.length<=2||vertex===null} onClick={()=>{setPoints(points.filter((_,i)=>i!==vertex));setVertex(null);}}>Remover ponto selecionado</button><button className="text-button" onClick={()=>{setPoints(section.points.map(p=>[...p]));setVertex(0);}}>Restaurar traçado</button></div>
 <p className="info-box">O ajuste altera o traçado de gestão e o comprimento de referência; não modifica o arquivo Autodesk original. Quantidades previstas, medições, recursos e custos permanecem vinculados ao mesmo trecho. Revise os quantitativos se necessário.</p>
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={async()=>{setBusy(true);try{await onSave(updateSectionGeometry(data,section.id,points),`Traçado ajustado: ${section.name}`);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Salvando…':'Salvar traçado'}</button></div>
 </Modal>;
}
