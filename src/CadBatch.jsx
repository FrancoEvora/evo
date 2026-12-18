import React,{useEffect,useState,useMemo} from 'react';
import {Loader2} from 'lucide-react';
import {Modal} from './Forms';
import {CadImportDialog} from './CadTools';
import {readDrawing} from './cadRead.js';
import {cadCountLabel,cadDisciplines,orderCadFiles} from './cadDiscipline.js';
import {emptyProject} from './model.js';

// The queue is local until the last selection is approved. Only one parser runs at a time.
export default function CadBatch({files,data,project,owner,onSave,onClose,onCreateProject,discipline}){
  const queue=useMemo(()=>orderCadFiles(files),[files]);
  const [index,setIndex]=useState(0), [reading,setReading]=useState(null);
  const [batch,setBatch]=useState(()=>({next:data.demo?emptyProject('Prévia'):data,steps:[]}));
  const [failure,setFailure]=useState(''),[saving,setSaving]=useState(false);
  const [target,setTarget]=useState('');
  const file=queue[index];
  const canSave=!!(owner&&project&&!data.demo);
  useEffect(()=>{
    if(!file)return;
    const abort=new AbortController();
    readDrawing(file,abort.signal).then(result=>{
      if(!abort.signal.aborted)setReading({...result,file});
    }).catch(error=>{if(!abort.signal.aborted)setReading({file,error:error.message});});
    return ()=>abort.abort();
  },[index,file]);
  function advance(stage){
    if(stage)setBatch({next:stage.next,steps:[...batch.steps,{record:stage.record,upload:stage.upload,counts:stage.counts}]});
    setReading(null);setIndex(index+1);
  }
  const position=(index+1)+' de '+queue.length;
  // Select the final active revision only. A batch may include an additional
  // set of layers for the same file, or an earlier revision of a drawing.
  const imported=new Set(batch.steps.map(s=>s.record.id));
  const drawings=batch.next.files.filter(f=>imported.has(f.id)&&f.cadImport&&!f.cadImport.supersededBy);
  const selected=drawings.find(f=>f.id===target)||drawings[0];
  async function confirm(define){
    setSaving(true);setFailure('');
    try{
      await onSave(define?{...batch,takeoffFile:{type:'takeoffFile',fileId:selected.id,discipline:selected.cadImport.discipline}}:batch);
    }catch(e){setFailure(e.message);setSaving(false);}
  }
  const omitted=queue.length-batch.steps.length;
  if(!file)return <Modal title={canSave?'Confirmar importação':'Conferência concluída'} subtitle={batch.steps.length===1?'1 arquivo revisado':batch.steps.length+' arquivos revisados'} onClose={()=>!saving&&onClose()}>
    <div className="batch-files">{batch.steps.map(({record,counts},i)=><div key={i}><b>{record.name}</b>
      <p>{cadDisciplines[record.cadImport.discipline]} · Revisão {record.cadImport.revision} · {cadCountLabel(counts)}</p>
      {record.cadImport.comparison&&<small>Revisão com {record.cadImport.comparison.removed} geometrias retiradas da planta.</small>}
    </div>)}</div>
    {omitted>0&&<p className="form-hint">{omitted===1?'1 arquivo deixado de fora.':omitted+' arquivos deixados de fora.'}</p>}
    <p className="form-hint">{canSave?'Os originais serão guardados na sua conta. A planta será atualizada em uma única gravação. A Autodesk não receberá arquivos nesta etapa.':'A prévia está neste dispositivo. Crie um empreendimento para gravar os desenhos conferidos na sua conta.'}</p>
    {canSave&&drawings.length>1&&<label className="field"><span>Projeto para definir o trecho em Quantitativos</span>
      <select disabled={saving} value={selected.id} onChange={e=>setTarget(e.target.value)}>
        {drawings.map(f=><option key={f.id} value={f.id}>{cadDisciplines[f.cadImport.discipline]} · {f.name}</option>)}
      </select>
    </label>}
    {failure&&<p className="form-error" role="alert">{failure}</p>}
    <div className="modal-actions"><button className="btn secondary" disabled={saving} onClick={onClose}>{canSave?'Cancelar':'Fechar'}</button>
      {canSave?<><button className="btn secondary" disabled={saving||!batch.steps.length} onClick={()=>confirm(false)}>{saving?'Gravando…':'Salvar na obra'}</button>
        <button className="btn primary" disabled={saving||!selected} onClick={()=>confirm(true)}>Salvar e definir trecho</button></>:<button className="btn primary" disabled={!batch.steps.length} onClick={()=>onCreateProject(batch)}>Criar empreendimento e salvar</button>}
    </div>
  </Modal>;
  if(!reading||reading.file!==file||reading.error)return <Modal title={reading?.error?'Não foi possível abrir o desenho':'Lendo o projeto'} subtitle={position+' · '+file.name} onClose={onClose}>
    {reading?.error?<p className="form-error" role="alert">{reading.error}</p>:<p className="info-box"><Loader2 className="spin"/>Preparando a geometria no dispositivo. Nenhuma alteração foi salva.</p>}
    <div className="modal-actions"><button className="btn secondary" onClick={onClose}>Cancelar</button>
      {reading?.error&&queue.length>1&&<button className="btn primary" onClick={()=>advance(null)}>Pular arquivo</button>}
    </div>
  </Modal>;
  return <CadImportDialog key={index} data={batch.next} file={file} {...reading} requestedDiscipline={discipline}
    position={position} multiple={queue.length>1} onSkip={()=>advance(null)} last={index===queue.length-1}
    owner={owner} project={project} canSave={canSave} onClose={onClose} onSave={advance}/>;
}
