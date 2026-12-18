import React,{useState} from 'react';
import {FileText,Upload,Download,Trash2,Shapes,ScanLine,ScanSearch} from 'lucide-react';
import {Modal} from './Forms';
import {nativeFormat,nativeRoleLabel,MAX_NATIVE_BYTES,MAX_DWG_BYTES} from './autodesk';
import {cadCountLabel,cadDisciplines} from './cadDiscipline';
import {num} from './model';

export function AutodeskInfo({onClose,onUpload,hasProject}){
 return <Modal title="Originais Autodesk" subtitle="Guarde os arquivos de autoria na sua conta." onClose={onClose}>
  <div className="native-formats">
   <div><b>DWG · AutoCAD ou Civil 3D</b><p>Use Importar projetos para ler a planta em 2D. Se preferir, guarde o original e abra a prévia mais tarde.</p></div>
   <div><b>ZIP · DWG com referências externas</b><p>Escolha o DWG principal do pacote. A tradução e a consulta de propriedades na Autodesk dependem da integração configurada e de autorização de envio.</p></div>
   <div><b>RVT · Revit</b><p>Somente arquivo de referência, sem leitura do modelo.</p></div>
  </div>
  <div className="modal-actions"><button className="btn secondary" onClick={onClose}>Fechar</button><button className="btn primary" onClick={onUpload}><Upload size={16}/>{hasProject?'Adicionar original':'Criar projeto real'}</button></div>
 </Modal>;
}

export function NativeFileForm({file,initialRole,drawings,onSave,onClose}){
 const format=nativeFormat(file.name);
 const [root,setRoot]=useState(drawings?.[0]||'');
 const [role,setRole]=useState(format==='dwg'?initialRole:'complementary'),[busy,setBusy]=useState(false),[error,setError]=useState('');
 return <Modal title="Guardar original Autodesk" subtitle={file.name} onClose={()=>!busy&&onClose()}>
  <div className="info-box"><FileText size={20}/><span>Esta etapa só guarda o original. Nenhuma geometria será adicionada à planta ou enviada à Autodesk.</span></div>
  {format==='zip'?<label className="field"><span>Desenho principal do pacote</span><select value={root} onChange={e=>setRoot(e.target.value)}>{drawings.map(name=><option key={name}>{name}</option>)}</select></label>:
   <label className="field"><span>Finalidade do arquivo</span><select value={role} disabled={busy} onChange={e=>setRole(e.target.value)}>{format==='dwg'&&<option value="roads">Sistema viário</option>}<option value="complementary">Projeto complementar</option></select></label>}
  <p className="form-hint">DWG até 50 MB. ZIP e RVT até 10 MB. O envio opcional à Autodesk aceita DWG de até 50 MB e ZIP de até 10 MB.</p>
  {error&&<div className="form-error" role="alert">{error}</div>}
  <div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await onSave(file,role,root);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Guardando…':'Guardar arquivo original'}</button></div>
 </Modal>;
}

export function ProjectFile({file:f,onRead,onDownload,onAps,enabled,onTrash,onOpenDrawing}){
 const cad=f.cadImport, format=f.type==='xml'?'LandXML':f.type.toUpperCase();
 const [busy,setBusy]=useState(false);
 async function useFile(action){setBusy(true);try{await action(f);}finally{setBusy(false);}}
 return <div className="file-row">
  <FileText size={23}/><div><b>{f.name}</b><small>{format} · {num(f.size/1024)} KB · {f.date}</small>
   {cad?<><small>{Object.hasOwn(cadDisciplines,cad.discipline)?cadDisciplines[cad.discipline]:'Projeto técnico'} · Revisão {cad.revision||1}</small>
      <span className={'badge native-file-state '+(cad.supersededBy?'gray':'green')}>{cad.supersededBy?'Revisão anterior':'Geometria importada'}</span>
      {cad.counts&&<small>{cadCountLabel(cad.counts)}</small>}
      {!!cad.warnings?.length&&<details className="cad-warnings"><summary>Avisos da importação ({cad.warnings.length})</summary><ul>{cad.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul></details>}</>:
    <small>{f.nativeSource?nativeRoleLabel(f.nativeSource.role)+' · Revisão '+f.nativeSource.revision:'Anexo'} · Original guardado</small>}
   {f.nativeSource?.rootFilename&&<small>Principal · {f.nativeSource.rootFilename}</small>}
   {onOpenDrawing&&<div className="hub-drawing-actions">
     <button className="btn secondary hub-define" type="button" onClick={()=>onOpenDrawing('takeoffFile')} disabled={busy} aria-label={'Definir trecho em Quantitativos · '+f.name}><Shapes size={16}/>Definir trecho em Quantitativos</button>
     <button className="btn secondary hub-define" type="button" onClick={()=>onOpenDrawing('clashes')} disabled={busy} aria-label={'Ver interferências · '+f.name}><ScanSearch size={16}/>Interferências</button>
     <button className="btn secondary hub-define" type="button" onClick={()=>onOpenDrawing('vision')} disabled={busy} aria-label={'Ver no Vision · '+f.name}><ScanLine size={16}/>Ver no Vision</button>
   </div>}
   {enabled&&<div className="cad-file-actions">
    {(f.type==='dwg'||(cad&&['xml','dxf'].includes(f.type)))&&!cad?.supersededBy&&<button className="text-button" disabled={busy} onClick={()=>useFile(onRead)}>{!cad?'Ler planta DWG':f.type==='xml'?'Ler outros elementos':'Ler outras camadas'}</button>}
    {['dwg','zip'].includes(f.type)&&f.size<=(f.type==='dwg'?MAX_DWG_BYTES:MAX_NATIVE_BYTES)&&<button className="text-button" disabled={busy} onClick={()=>onAps(f)}>Autodesk APS</button>}
    {onTrash&&!cad?.supersededBy&&<button className="text-button trash-action" disabled={busy} onClick={()=>onTrash(f)} aria-label={'Excluir projeto '+f.name}><Trash2 size={15}/>Excluir projeto</button>}
   </div>}
  </div>
  <button className="icon-button" disabled={busy} aria-label={'Baixar '+f.name} onClick={()=>useFile(onDownload)}><Download size={18}/></button>
 </div>;
}

export function ImportGuide({onClose,onChoose,onExample}){
 return <Modal title="Como importar os projetos" subtitle="Selecione um ou mais desenhos da mesma obra." onClose={onClose}>
 <div className="native-formats">
  <div><b>1 · Comece pelo urbanístico</b><p>Abra o DWG de até 50 MB. Confira o espaço de modelo em planta, a unidade, os lotes fechados e as camadas de eixos. Objetos especiais do Civil 3D e referências externas podem faltar.</p></div>
  <div><b>2 · Sobreponha as disciplinas</b><p>Em Projetos e arquivos, selecione a disciplina e toque em Anexar projeto. Confira a origem, a projeção, a escala e as camadas. Para substituir uma revisão, escolha um arquivo anterior da mesma disciplina e confira as diferenças.</p></div>
  <div><b>3 · Complete o que faltar</b><p>No Civil 3D, exporte alinhamentos, parcelas e redes em LandXML ou entidades básicas em DXF ASCII. Limite de 10 MB. Os comprimentos representam a planta XY e as áreas são aproximadas.</p></div>
  <div><b>4 · Confirme a importação</b><p>Consulte os avisos e salve a planta. O envio à Autodesk é opcional e separado. Para dependências externas, anexe o ZIP com o desenho principal e suas referências.</p></div>
  <div><b>5 · Defina os trechos</b><p>No desenho desejado, use Definir trecho em Quantitativos. Por exemplo, marque as tubulações da drenagem, dê um nome ao trecho e confira a seleção antes de salvar. Cada serviço pode ter uma meta própria.</p></div>
 </div>
 <div className="modal-actions cad-guide-actions"><button className="btn secondary" onClick={()=>onExample('xml')}>Exemplo LandXML</button><button className="btn secondary" onClick={()=>onExample('dxf')}>Exemplo DXF</button><button className="btn primary" onClick={onChoose}>Selecionar desenhos</button></div>
 </Modal>;
}
