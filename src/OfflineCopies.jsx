import React,{useState,useEffect} from 'react';
import {listCopies,readCopy,removeCopy,storageKey} from './sheets.js';
import SheetReader from './SheetReader.jsx';
import './sheets.css';

// A signed-in user's own snapshots. Never merge a snapshot with the open
// project or demo. Access to another owner's index is not offered here.
export default function OfflineCopies({owner,auto=false}){
 const [files,show]=useState(null),[current,select]=useState(null),[open,setOpen]=useState(auto);
 const [page,turn]=useState(1),[error,warn]=useState('');
 const prefix='project/'+owner;
 useEffect(()=>{
  let cancel=false;
  (async()=>{
   const rows=[];
   for(const key of await listCopies(prefix)){
    if(cancel)return;
    const row=await readCopy(prefix,key);
    if(!row?.blob||row.s?.archived||row.scope.split('/').length!==3||
       storageKey(row.scope,row.s.id)!==storageKey(prefix,key))continue;
    const {s,projectName}=row;
    rows.push({s,projectName,key});
   }
   if(!cancel)show(rows);
  })().catch(()=>{if(!cancel)warn('Armazenamento local indisponível.');});
  return ()=>{cancel=true;};
 },[owner]);
 async function view(file){
  try{
   const row=await readCopy(prefix,file.key);
   if(!row?.blob||row.s.id!==file.s.id)throw Error();
   const bytes=await row.blob.arrayBuffer();
   warn('');turn(1);select({...file,bytes});
  }catch{warn('Não foi possível ler a cópia local. Abra a obra com internet para atualizar.');}
 }
 async function drop(file){
  if(!window.confirm('Remover apenas a cópia deste aparelho? Para guardar outra cópia, será preciso entrar na obra com internet.'))return;
  try{await removeCopy(prefix,file.key);show(old=>old.filter(o=>o.key!==file.key));}
  catch{warn('Não foi possível remover a cópia deste aparelho.');}
 }
 if(current)return <section className="ms-home ms-full" aria-label="Leitura offline">
   <div className="ms-bar"><button className="btn secondary" onClick={()=>select(null)}>Voltar aos arquivos</button>
    <b>{current.projectName} · {current.s.file.name} {current.s.revision}</b></div>
   <small>Cópia offline para consulta. Confirme a revisão com a equipe.</small>
   <div className="ms-viewport"><SheetReader fileKey={current.key} bytes={current.bytes} page={page} onPage={turn}
     marks={current.s.marks.filter(m=>m.page===page)}/></div>
  </section>;
 if(!files?.length&&!error)return null;
 return <section className="ms-home">
  <div><button className="btn secondary" aria-expanded={open} onClick={()=>setOpen(!open)}>Pranchas offline da conta ({files?.length||0})</button></div>
  {open&&<article className="ms-list"><h3>Cópias para consulta neste aparelho</h3>
    {files?.map(f=><div className="ms-line" key={f.key}>
      <button className="ms-title" onClick={()=>view(f)}>{f.s.file.name} · {f.s.revision}<small>{f.projectName} · {f.s.discipline}</small></button>
      <button className="btn secondary" onClick={()=>drop(f)}>Remover cópia</button>
    </div>)}
  </article>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
