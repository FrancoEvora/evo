import React, {useState} from 'react';
import {FileText, Upload} from 'lucide-react';
import {Modal} from './Forms';
import {nativeFormat} from './autodesk';

export function AutodeskInfo({onClose, onUpload, hasProject}) {
 return <Modal title="Projetos nativos Autodesk" subtitle="O arquivo original será a referência da obra." onClose={onClose}>
  <div className="native-state"><span className="badge amber">Integração pendente</span><h3>Leitura nativa ainda não conectada</h3><p>O Manny já recebe os arquivos originais. A leitura direta de DWG/RVT ainda depende da integração Autodesk. Para gerar trechos agora, importe LandXML ou DXF exportado do Civil 3D.</p></div>
  <div className="native-formats"><div><b>DWG · AutoCAD / Civil 3D</b><p>Urbanismo, sistema viário e projetos complementares.</p></div><div><b>RVT · Revit</b><p>Modelos dos projetos complementares. Ainda sem extração de elementos ou quantitativos.</p></div></div>
  <p className="form-hint">LandXML e DXF podem ser exportados diretamente pelo Civil 3D. Os trechos manuais e seus ajustes ficam na gestão da obra; o Manny não grava alterações no arquivo Autodesk.</p>
  <div className="modal-actions"><button className="btn secondary" onClick={onClose}>Fechar</button><button className="btn primary" onClick={onUpload}><Upload size={16}/>{hasProject?'Adicionar arquivo nativo':'Criar projeto real'}</button></div>
 </Modal>;
}

export function NativeFileForm({file, initialRole, onSave, onClose}) {
 const format = nativeFormat(file.name);
 const [role, setRole] = useState(format === 'dwg' ? initialRole : 'complementary'), [busy, setBusy] = useState(false), [error, setError] = useState('');
 return <Modal title="Adicionar arquivo Autodesk" subtitle={file.name} onClose={()=>!busy&&onClose()}>
  <div className="info-box"><FileText size={20}/><span>O original será preservado. Receber o arquivo não significa que a planta ou os objetos já foram lidos.</span></div>
  <label className="field"><span>Finalidade do arquivo</span><select value={role} disabled={busy} onChange={e=>setRole(e.target.value)}>{format==='dwg'&&<option value="roads">Sistema viário · base para os trechos</option>}<option value="complementary">Projeto complementar</option></select></label>
  <p className="form-hint">Até 10 MB por arquivo. Após o envio, o status será “Aguardando integração Autodesk”. Não existe processamento automático em segundo plano nesta versão.</p>
  {error&&<div className="form-error" role="alert">{error}</div>}
  <div className="modal-actions"><button className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy} onClick={async()=>{setBusy(true);setError('');try{await onSave(file,role);onClose();}catch(e){setError(e.message);}finally{setBusy(false);}}}>{busy?'Guardando original…':'Guardar arquivo original'}</button></div>
 </Modal>;
}
