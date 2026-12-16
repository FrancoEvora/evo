import React,{useState} from 'react';
import {AlertTriangle,ArrowRight,Save,Trash2,Undo2} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {dateLabel,normalizedName} from './projectStore.js';
import {fileRemovalInfo} from './fileLifecycle.js';
import './projectActions.css';

export function ProjectEditor({row,projects,batch,onSubmit,onClose,onOpen,busy}){
 const [name,setName]=useState(row?.name||''),[location,locate]=useState(row?.data.location||'');
 const [allow,confirm]=useState(false),[error,fail]=useState('');
 const matches=projects.filter(p=>!p.deleted_at&&p.id!==row?.id&&normalizedName(p.name)===normalizedName(name));
 const warn=!!matches.length&&(!row||normalizedName(row.name)!==normalizedName(name));
 return <Modal title={row?'Editar empreendimento':'Novo empreendimento'} subtitle={row?'Alterar os dados desta obra. Os projetos e medições serão preservados.':'O empreendimento ficará na sua conta e poderá ser aberto em outros dispositivos.'} onClose={()=>!busy&&onClose()}>
  <form onSubmit={async e=>{
    e.preventDefault();if(busy||warn&&!allow)return;
    fail('');try{await onSubmit({name,location});}catch(err){fail(err.message);}
  }}>
   <label className="field"><span>Nome do empreendimento</span><input name="name" required maxLength={160} value={name} onChange={e=>{setName(e.target.value);confirm(false);}} disabled={busy}/></label>
   <label className="field"><span>Cidade / UF</span><input name="location" maxLength={180} value={location} placeholder="Ex. Monte Carmelo / MG" onChange={e=>locate(e.target.value)} disabled={busy}/></label>
   {!!batch&&<div className="project-info">A gravação incluirá {batch.steps.length} arquivo(s) da prévia e as camadas conferidas. Nenhum dado ilustrativo será incluído.</div>}
   {warn&&<div className="project-warning">
     <b>Já existe uma obra com esse nome.</b>
     {!batch&&!row&&matches.map(m=><button key={m.id} type="button" disabled={busy} className="op-open" onClick={()=>onOpen(m.id)}>Abrir {m.name} · {dateLabel(m.updated_at)} · {m.id.slice(0,6)} <ArrowRight size={14}/></button>)}
     <label className="check"><input type="checkbox" checked={allow} onChange={e=>confirm(e.target.checked)}/>Manter dois empreendimentos com o mesmo nome</label>
   </div>}
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="modal-actions"><button disabled={busy} type="button" className="btn secondary" onClick={onClose}>Cancelar</button>
    <button className="btn primary" disabled={busy||!name.trim()||(warn&&!allow)}><Save size={16}/>{busy?'Salvando…':batch?'Salvar empreendimento e projetos':'Salvar empreendimento'}</button>
   </div>
  </form>
 </Modal>;
}

export function TrashConfirm({data,dialog,busy,onSubmit,onClose}){
 const [error,fail]=useState('');
 const {file,project,restore}=dialog;
 const kind=file?'projeto':'empreendimento';
 const info=file&&!restore?fileRemovalInfo(data,file.id):null;
 const label=(restore?'Restaurar ':'Excluir ')+kind;
 return <Modal title={label+'?'} onClose={()=>!busy&&onClose()}>
   <div className="trash-confirm">
    <h3>{(file||project).name}</h3>
    {project&&<p>{project.location||project.data?.location} · {dateLabel(project.updated_at)} · Código {project.id.slice(0,8)}</p>}
    {file&&<p>{data.name} · {file.type?.toUpperCase()} · {file.date?.split('-').reverse().join('/')}</p>}
    {info?.reason?<div className="project-warning" role="alert"><AlertTriangle size={17}/>{info.reason}</div>:<>
      {restore?<p>{file?'O projeto e suas camadas voltarão ao empreendimento.':'A obra voltará à lista de empreendimentos ativos com seus arquivos e registros.'}</p>:
       file?<><p>O arquivo irá para a lixeira desta obra. Você poderá recuperá-lo em Projetos e arquivos.</p>
        {(info.roads+info.lots+info.details)>0&&<p>Sairão da planta {info.roads} eixos, {info.lots} lotes e {info.details} referências.</p>}
        {file.cadImport?.replaces&&<p>O histórico de revisões acompanha o projeto.</p>}
        {!!info.linkedSections&&<p className="project-warning">{info.linkedSections} trecho(s) ficarão desvinculados dos eixos. Os traçados, metas, medições e custos serão mantidos.</p>}
       </>:<p>A obra e seus projetos sairão da lista de ativos. Você poderá restaurá-los na lixeira de Empreendimentos, com o histórico completo.</p>}
    </>}
   </div>
   {error&&<p className="form-error" role="alert">{error}</p>}
   <div className="modal-actions"><button disabled={busy} className="btn secondary" onClick={onClose}>{info?.reason?'Fechar':'Cancelar'}</button>
    {!info?.reason&&<button className={'btn '+(restore?'primary':'danger')} disabled={busy} onClick={async()=>{
      fail('');try{await onSubmit(!!info?.linkedSections);}catch(err){fail(err.message);}
    }}>{restore?<Undo2 size={16}/>:<Trash2 size={16}/>}{busy?'Salvando…':restore?label:'Mover para a lixeira'}</button>}
   </div>
 </Modal>;
}
