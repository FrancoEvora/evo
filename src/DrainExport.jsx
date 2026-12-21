import React,{useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Download,X} from 'lucide-react';
import {download} from './model.js';
import {drainExportFile,drainExportOptions,selectDrainPoints} from './drainExport.js';
import './drainExport.css';

const references={insert:'Inserção do bloco',center:'Centro gráfico',all:'Inserção e centro gráfico'};
const total=n=>n===1?'1 ponto':n+' pontos';

function ExportDialog({points,projectName,close}){
  const dialog=useRef(null);
  const options=drainExportOptions(points);
  const [mode,setMode]=useState(options[0]||'all'),[format,setFormat]=useState('csv'),[first,setFirst]=useState('1');
  const [failure,warn]=useState('');
  useEffect(()=>{
    const el=dialog.current;
    el.showModal();
    return ()=>el.close();
  },[]);
  let selected,file,error;
  try{
    selected=selectDrainPoints(points,mode);
    file=drainExportFile(selected,{projectName,format,first:Number(first)});
  }catch(e){error=e.message;}
  function submit(e){
    e.preventDefault();
    if(!file)return;
    try{download(file.name,file.content,file.mime);close();}
    catch{warn('Não foi possível iniciar o download. Tente novamente.');}
  }
  return <dialog ref={dialog} className="dx-dialog" aria-label="Exportar coordenadas"
    onKeyDown={e=>e.stopPropagation()} onCancel={e=>{e.preventDefault();close();}}>
    <form onSubmit={submit}>
      <div className="dx-head"><h2>Exportar coordenadas</h2>
        <button type="button" aria-label="Fechar exportação" onClick={close}><X size={19}/></button></div>
      <div className="dx-scope">
        <strong>{projectName} · {total(selected?.length??points.length)}</strong>
        {points.length===1&&<span>{points[0].label} · {points[0].title}</span>}
        {file?.crs&&<span>{file.crs.label} · metros</span>}
      </div>
      {!!options.length&&<label>Referência das bocas de lobo
        <select value={mode} onChange={e=>setMode(e.target.value)}>
          {options.map(k=><option value={k} key={k}>{references[k]}</option>)}
        </select></label>}
      <label>Formato do arquivo
        <select value={format} onChange={e=>setFormat(e.target.value)}>
          <option value="csv">CSV · Coordenadas e identificação</option>
          <option value="pend">TXT · Ponto, Este, Norte, descrição</option>
          <option value="pned">TXT · Ponto, Norte, Este, descrição</option>
        </select></label>
      <label className="dx-number">Número do primeiro ponto
        <input type="text" inputMode="numeric" value={first} maxLength={10}
          onChange={e=>{if(/^\d*$/.test(e.target.value))setFirst(e.target.value);}}/></label>
      {format==='csv'?<p>Com cabeçalho, separador de ponto e vírgula e vírgula decimal. Latitude e longitude aproximadas quando disponíveis.</p>:
        <><p>Sem cabeçalho. Quatro campos separados por vírgula, com ponto decimal. Confira a ordem e a numeração no coletor.</p>
        {file&&<div className="dx-preview">Primeira linha<code>{file.preview}</code></div>}</>}
      <p className="dx-note">{file&&!file.crs&&'Verifique o sistema de cada linha no CSV antes de combinar os pontos. '}
        {file?.crs?.epochUnknown&&'Época do datum não indicada. '}
        Pontos de projeto sem altitude. Antes de locar, valide os marcos, o sistema e a referência do ponto com a topografia.</p>
      {(error||failure)&&<p className="dx-error" role="alert">{error||failure}</p>}
      <button className="dx-submit" type="submit" disabled={!file}><Download size={17}/>Baixar {format==='csv'?'CSV':'TXT'}</button>
    </form>
  </dialog>;
}

export function DrainExport({points=[],projectName}){
  const [open,setOpen]=useState(false);
  if(!points.length)return null;
  return <>
    <button type="button" className="dx-export" aria-haspopup="dialog" onClick={()=>setOpen(true)}>
      <Download size={15}/>{points.length===1?'Exportar ponto':'Exportar pontos'}
    </button>
    {open&&createPortal(<ExportDialog {...{points,projectName}} close={()=>setOpen(false)}/>,document.body)}
  </>;
}
