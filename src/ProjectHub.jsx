import {areaCount} from './areaSchema.js';
import React,{useState,useEffect,useRef,useMemo} from 'react';
import {Upload,HardDriveDownload,Layers,Archive,FileSearch,Building2,Undo2,Trash2,Pencil,Save,HelpCircle,Download,Search,History} from 'lucide-react';
import {dateLabel} from './projectStore.js';
import {ProjectFile} from './AutodeskTools.jsx';
import {ConnectionNote} from './Connection.jsx';
import {cadDisciplines} from './cadDiscipline.js';
import {drawingSources} from './drawingSources.js';
import {normalizeLayer} from './cadIntelligence.js';

const groupTitle=key=>key?cadDisciplines[key]:'Originais e anexos sem leitura';
export default function ProjectHub({data,row,busy,onSave,onEdit,onDirectory,onTrash,onFile,connection,openSetup,canEdit,choose,store,backup,restore,guide,read,download,aps,openMap,measure,define,onAction}){
 const [search,setSearch]=useState(''),[tab,change]=useState('active');
 const [discipline,pick]=useState('');
 const trashSize=data.fileTrash?.length||0;
 const previousSize=useRef(trashSize);
 useEffect(()=>{
   if(trashSize<previousSize.current){change('active');setSearch('');}
   previousSize.current=trashSize;
 },[trashSize]);
 const sources=useMemo(()=>new Map(drawingSources(data).map(s=>[s.fileId,s])),[data]);
 const query=normalizeLayer(search);
 const matches=(file,key)=>normalizeLayer([file.name,groupTitle(key)].join(' ')).includes(query);
 const groups=new Map([...Object.keys(cadDisciplines),''].map(key=>[key,[]]));
 for(const file of data.files){
   if(tab==='trash'||Boolean(file.cadImport?.supersededBy)!==(tab==='archive'))continue;
   const source=sources.get(file.id)||file.cadImport;
   const key=source&&Object.hasOwn(cadDisciplines,source.discipline)?source.discipline:source?'outros':'';
   if(matches(file,key))groups.get(key).push(file);
 }
 const visible=[...groups].filter(([,files])=>files.length);
 const trashed=(data.fileTrash||[]).filter(({file})=>file&&matches(file,file.cadImport?.discipline));
 const archived=data.files.filter(f=>f.cadImport?.supersededBy).length;
 const needsReview=data.files.filter(f=>f.cadImport&&!f.cadImport.supersededBy&&f.cadImport.warnings?.length).length;
 return <div className="hub">
  <section className="op-panel">
    <div className="op-title"><div><h2>{data.name}</h2><p>{data.location||'Localização não informada'}</p></div>
     <div className="hub-tools">
      <button className="btn secondary" onClick={()=>onAction({type:'sheets'})}>Pranchas PDF</button>
      <button className="btn secondary" onClick={store} disabled={busy}><Archive size={16}/>Guardar originais</button>
     </div>
    </div>
    <div className="meta-tools">
      <button className="op-open" disabled={busy} onClick={onDirectory}><Building2 size={15}/>Empreendimentos</button>
      {canEdit&&<>
        <button className="op-open" disabled={busy} onClick={onEdit}><Pencil size={15}/>Editar cadastro</button>
        <button className="op-open" disabled={busy} onClick={onSave}><Save size={15}/>Salvar projetos</button>
        <button className="op-open text-button trash-action" disabled={busy} onClick={onTrash}><Trash2 size={15}/>Excluir empreendimento</button>
        <small>Última gravação · {dateLabel(row.updated_at)} · {row.id.slice(0,8).toUpperCase()}</small>
      </>}
    </div>
    <div className="hub-import">
      <div><h3>Projetos por disciplina</h3><p>Sobreponha os desenhos à mesma planta e defina os trechos em cada arquivo.</p></div>
      <label>Disciplina do novo projeto
        <select value={discipline} onChange={e=>pick(e.target.value)} disabled={busy}>
          <option value="">Identificar por arquivo</option>
          {Object.entries(cadDisciplines).map(([key,title])=><option key={key} value={key}>{title}</option>)}
        </select>
      </label>
      <button className="btn primary" onClick={()=>choose(discipline)} disabled={busy}><Upload size={16}/>Anexar projeto</button>
    </div>
    <div className="hub-counts">
      {[[sources.size,'Desenhos na planta'],[data.roads?.length||0,'Eixos importados'],[data.lots?.length||0,'Lotes ou polígonos'],[areaCount(data),'Trechos de obra']].map(([v,k])=><div key={k}><b>{v}</b>{k}</div>)}
    </div>
    <div className="op-base"><button className="op-open" onClick={guide}><HelpCircle size={15}/>Guia de importação</button>
     <div className="hub-tools"><button className="op-open" onClick={define}><Layers size={15}/>Definir trecho</button><button className="op-open" onClick={measure}><FileSearch size={15}/>Quantitativos</button><button className="op-open" onClick={openMap}><Layers size={15}/>Ver planta</button></div>
    </div>
  </section>
  <ConnectionNote connection={connection} open={openSetup}/>
  <section className="op-panel">
    <div className="op-title"><div><h2>Arquivos do projeto</h2><p>Leitura local em 2D · DWG até 50 MB · LandXML e DXF até 10 MB</p></div>
     {(!!data.files.length||!!data.fileTrash?.length)&&<div className="searchbox"><Search size={16}/><input aria-label="Buscar arquivos" placeholder="Arquivo ou disciplina" value={search} onChange={e=>setSearch(e.target.value)}/></div>}
    </div>
    {canEdit&&<div className="hub-tabs"><button aria-pressed={tab==='active'} onClick={()=>change('active')}>Atuais ({data.files.length-archived})</button>
      {!!archived&&<button aria-pressed={tab==='archive'} onClick={()=>change('archive')}>Revisões anteriores ({archived})</button>}
      <button aria-pressed={tab==='trash'} onClick={()=>{change('trash');setSearch('');}}>Lixeira de projetos ({data.fileTrash?.length||0})</button>
    </div>}
    {!!needsReview&&tab==='active'&&<div className="hub-notice">{needsReview} {needsReview===1?'arquivo tem':'arquivos têm'} avisos de leitura. Confira as omissões antes de adotar quantitativos. Para elementos especiais do Civil 3D, complemente com LandXML.</div>}
    {tab==='trash'?<div>
      {trashed.map(({file,deletedAt})=><div className="trash-row" key={file.id}>
       <div><b>{file.name}</b><small>Excluído em {dateLabel(deletedAt)}</small></div>
       <button className="btn secondary" disabled={busy} onClick={()=>onFile(file,true)} aria-label={'Restaurar projeto '+file.name}><Undo2 size={15}/>Restaurar</button>
      </div>)}
      {!trashed.length&&<p className="op-empty">{search?'Nenhum projeto neste filtro.':'A lixeira de projetos está vazia.'}</p>}
    </div>:visible.length?visible.map(([key,files])=><section className="hub-group" key={key} aria-label={groupTitle(key)}>
      <div className="hub-group-title"><h3>{groupTitle(key)}</h3><span>{files.length} {files.length===1?'arquivo':'arquivos'}</span>
        {key&&tab==='active'&&<button className="op-open" disabled={busy} onClick={()=>choose(key)} aria-label={'Anexar outro projeto · '+groupTitle(key)}><Upload size={14}/>Anexar outro projeto</button>}
      </div>
      <div className="file-list">{files.map(f=><ProjectFile key={f.id} file={f} enabled={canEdit} onRead={read} onDownload={download} onAps={aps} onTrash={onFile}
        onOpenDrawing={tab==='active'&&sources.has(f.id)&&onAction?type=>onAction({type,fileId:f.id,discipline:sources.get(f.id).discipline}):undefined}/>)}</div>
    </section>):
     data.demo&&data.coordinationSample?<section className="sample-drawings">
       <p>Projetos fictícios para praticar na planta. Compare as redes ou acompanhe as metas de cada disciplina.</p>
       {[...sources.values()].map(source=><div className="trash-row" key={source.fileId}>
         <div><b>{groupTitle(source.discipline)}</b><small>{source.name} · Exemplo</small></div>
         <div className="hub-drawing-actions">
           <button type="button" className="btn secondary" onClick={()=>onAction({type:'clashes',fileId:source.fileId})}>Interferências</button>
           <button type="button" className="btn secondary" onClick={()=>onAction({type:'timeline',fileId:source.fileId})}>Simular cronograma</button>
           <button type="button" className="btn secondary" onClick={()=>onAction({type:'vision',fileId:source.fileId})}>Manny Vision</button>
         </div>
       </div>)}
     </section>:
     data.files.length?<p className="op-empty">Nenhum arquivo neste filtro.</p>:<div className="op-empty">
       <Layers size={28}/><h3>Comece pelo urbanístico</h3>
       <p>Selecione os desenhos da mesma obra. Confira a escala e a sobreposição de cada disciplina antes de salvar.</p>
       {data.demo&&<p>Na demonstração, você pode conferir arquivos localmente. Para gravar, escolha um empreendimento da conta ou crie um após a conferência.</p>}
       <button className="btn secondary" disabled={busy} onClick={()=>choose(discipline)}><Upload size={16}/>Escolher desenhos</button>
     </div>}
  </section>
  <section className="op-panel">
   <div className="op-title"><div><h2>Histórico e cópias</h2><p>A cópia JSON inclui a gestão e a geometria importada. Os originais ficam separados.</p></div>
    <div className="hub-tools"><button className="op-open" onClick={backup}><Download size={16}/>Baixar cópia</button><button className="op-open" onClick={restore}><HardDriveDownload size={16}/>Restaurar cópia</button></div>
   </div>
   <div className="audit-list">{(data.audit||[]).slice(0,10).map(a=><div key={a.id}><History size={15}/><span>{a.action}</span><small>{new Date(a.date).toLocaleString('pt-BR')}</small></div>)}</div>
  </section>
 </div>;
}
