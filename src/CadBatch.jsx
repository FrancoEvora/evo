import React,{useEffect,useState,useMemo} from 'react';
import {Loader2} from 'lucide-react';
import {Modal} from './Forms';
import {CadImportDialog} from './CadTools';
import {readDrawing} from './cadRead.js';
import {orderCadFiles} from './cadDiscipline.js';
import {emptyProject} from './model.js';

// The queue is local until the last selection is approved. Only one parser runs at a time.
export default function CadBatch({files,data,project,owner,onSave,onClose,onCreateProject}){
  const queue=useMemo(()=>orderCadFiles(files),[files]);
  const [index,setIndex]=useState(0), [reading,setReading]=useState(null);
  const [batch,setBatch]=useState(()=>({next:data.demo?emptyProject('Prévia'):data,steps:[]}));
  const [failure,setFailure]=useState(''),[saving,setSaving]=useState(false);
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
  if(!file)return <Modal title={canSave?'Confirmar importação':'Conferência concluída'} subtitle={batch.steps.length+' arquivo(s) revisado(s)'} onClose={()=>!saving&&onClose()}>
    <div className="batch-files">{batch.steps.map(({record,counts})=><div key={record.id}><b>{record.name}</b>
      <p>{counts.roads} eixos · {counts.lots} lotes · {counts.reference} referências</p>
      {record.cadImport.comparison&&<small>Revisão com {record.cadImport.comparison.removed} geometrias retiradas da planta.</small>}
    </div>)}</div>
    {queue.length>batch.steps.length&&<p className="form-hint">{queue.length-batch.steps.length} arquivo(s) deixado(s) de fora.</p>}
    <p className="form-hint">{canSave?'Os originais serão guardados na sua conta. A planta será atualizada em uma única gravação. A Autodesk não receberá arquivos nesta etapa.':'A prévia está neste dispositivo. Crie um empreendimento para gravar os desenhos conferidos na sua conta.'}</p>
    {failure&&<p className="form-error" role="alert">{failure}</p>}
    <div className="modal-actions"><button className="btn secondary" disabled={saving} onClick={onClose}>{canSave?'Cancelar':'Fechar'}</button>
      {canSave?<button className="btn primary" disabled={saving||!batch.steps.length} onClick={async()=>{
        setSaving(true);setFailure('');
        try{await onSave(batch);}catch(e){setFailure(e.message);setSaving(false);}
      }}>{saving?'Gravando…':'Salvar na obra'}</button>:<button className="btn primary" disabled={!batch.steps.length} onClick={()=>onCreateProject(batch)}>Criar empreendimento e salvar</button>}
    </div>
  </Modal>;
  if(!reading||reading.file!==file||reading.error)return <Modal title={reading?.error?'Não foi possível abrir o desenho':'Lendo o projeto'} subtitle={position+' · '+file.name} onClose={onClose}>
    {reading?.error?<p className="form-error" role="alert">{reading.error}</p>:<p className="info-box"><Loader2 className="spin"/>Preparando a geometria no dispositivo. Nenhuma alteração foi salva.</p>}
    <div className="modal-actions"><button className="btn secondary" onClick={onClose}>Cancelar</button>
      {reading?.error&&queue.length>1&&<button className="btn primary" onClick={()=>advance(null)}>Pular arquivo</button>}
    </div>
  </Modal>;
  return <CadImportDialog key={index} data={batch.next} file={file} {...reading}
    position={position} multiple={queue.length>1} onSkip={()=>advance(null)} last={index===queue.length-1}
    owner={owner} project={project} canSave={canSave} onClose={onClose} onSave={advance}/>;
}
