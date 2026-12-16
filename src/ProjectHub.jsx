import React,{useState} from 'react';
import {Upload,HardDriveDownload,Layers,Archive,FileSearch,HelpCircle,Download,Search,History} from 'lucide-react';
import {ProjectFile} from './AutodeskTools.jsx';
import {ConnectionNote} from './Connection.jsx';

export default function ProjectHub({data,connection,openSetup,canEdit,choose,store,backup,restore,guide,read,download,aps,openMap,measure}){
 const [search,setSearch]=useState(''),[tab,change]=useState('active');
 const filter=f=>tab==='archive'?f.cadImport?.supersededBy:!f.cadImport?.supersededBy;
 const files=data.files.filter(f=>filter(f)&&f.name.toLowerCase().includes(search.trim().toLowerCase()));
 const sources=(data.cadSources||[]).filter(item=>!item.supersededBy);
 const archived=data.files.filter(f=>f.cadImport?.supersededBy).length;
 const needsReview=data.files.filter(f=>f.cadImport&&!f.cadImport.supersededBy&&f.cadImport.warnings?.length).length;
 return <div className="hub">
  <section className="op-panel">
    <div className="op-title"><div><h2>{data.name}</h2><p>{data.location||'Localização não informada'}</p></div>
     <div className="hub-tools">
      <button className="btn secondary" onClick={store}><Archive size={16}/>Guardar originais</button>
      <button className="btn primary" onClick={choose}><Upload size={16}/>Importar projetos</button>
     </div>
    </div>
    <div className="hub-counts">
      {[[sources.length,'Desenhos na planta'],[data.roads?.length||0,'Eixos importados'],[data.lots?.length||0,'Lotes ou polígonos'],[data.sections.length,'Trechos de obra']].map(([v,k])=><div key={k}><b>{v}</b>{k}</div>)}
    </div>
    <div className="op-base"><button className="op-open" onClick={guide}><HelpCircle size={15}/>Guia de importação</button>
     <div className="hub-tools"><button className="op-open" onClick={measure}><FileSearch size={15}/>Quantitativos</button><button className="op-open" onClick={openMap}><Layers size={15}/>Ver planta</button></div>
    </div>
  </section>
  <ConnectionNote connection={connection} open={openSetup}/>
  <section className="op-panel">
    <div className="op-title"><div><h2>Arquivos do projeto</h2><p>Leitura local em 2D · DWG até 50 MB · LandXML e DXF até 10 MB</p></div>
     {!!data.files.length&&<div className="searchbox"><Search size={16}/><input aria-label="Buscar arquivos" placeholder="Buscar arquivo" value={search} onChange={e=>setSearch(e.target.value)}/></div>}
    </div>
    {!!archived&&<div className="hub-tabs"><button aria-pressed={tab==='active'} onClick={()=>change('active')}>Atuais ({data.files.length-archived})</button>
      <button aria-pressed={tab==='archive'} onClick={()=>change('archive')}>Revisões anteriores ({archived})</button></div>}
    {!!needsReview&&tab==='active'&&<div className="hub-notice">{needsReview} {needsReview===1?'arquivo tem':'arquivos têm'} avisos de leitura. Confira as omissões antes de adotar quantitativos. Para elementos especiais do Civil 3D, complemente com LandXML.</div>}
    {files.length?<div className="file-list">{files.map(f=><ProjectFile key={f.id} file={f} enabled={canEdit} onRead={read} onDownload={download} onAps={aps}/>)}</div>:
     data.files.length?<p className="op-empty">Nenhum arquivo neste filtro.</p>:<div className="op-empty">
       <Layers size={28}/><h3>Comece pelo urbanístico</h3>
       <p>Selecione os desenhos da mesma obra. Confira a escala e a sobreposição de cada disciplina antes de salvar.</p>
       {data.demo&&<p>Na demonstração, você pode conferir arquivos localmente. Abra ou crie um projeto na sua conta para gravar.</p>}
       <button className="btn secondary" onClick={choose}><Upload size={16}/>Escolher desenhos</button>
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
