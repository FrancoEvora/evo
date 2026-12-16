import React,{useState} from 'react';
import {Modal} from './Forms';
import Plan from './Plan';
import {num} from './model';
import {updateSectionGeometry,lineLength} from './roads';

export function GeometryEditor({data,section,background,onSave,onClose}){
 const [points,setPoints]=useState(()=>section.points.map(p=>[...p])),[vertex,setVertex]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const preview={...data,sections:data.sections.map(s=>s.id===section.id?{...s,points}:s)};
 return <Modal wide title="Ajustar traçado do trecho" subtitle={section.name} onClose={()=>!busy&&onClose()}>
 <p className="form-hint">Arraste os pontos preenchidos. Clique nos pontos brancos para inserir vértices. Pelo teclado, selecione um ponto e use as setas (Shift para passos maiores).</p>
 <div className="geometry-editor"><Plan data={preview} selected={section.id} onSelect={()=>{}} background={background} editPoints={points} onEditPoints={setPoints} editVertex={vertex} onEditVertex={setVertex}/></div>
 <div className="editor-actions"><span>{points.length} pontos{data.mapReference?.metersPerUnit?` • ${num(lineLength(points)*data.mapReference.metersPerUnit)} m de eixo`:''}</span><button className="btn secondary small" disabled={points.length<=2||vertex===null} onClick={()=>{setPoints(points.filter((_,i)=>i!==vertex));setVertex(null);}}>Remover ponto selecionado</button><button className="text-button" onClick={()=>{setPoints(section.points.map(p=>[...p]));setVertex(0);}}>Restaurar traçado</button></div>
 <p className="info-box">O ajuste altera o traçado de gestão e o comprimento de referência. O arquivo original permanece intacto. Quantidades previstas, medições, recursos e custos permanecem vinculados ao mesmo trecho. Revise os quantitativos se necessário.</p>
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={async()=>{setBusy(true);try{await onSave(updateSectionGeometry(data,section.id,points),`Traçado ajustado: ${section.name}`);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Salvando…':'Salvar traçado'}</button></div>
 </Modal>;
}
