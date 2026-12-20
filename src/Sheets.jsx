import React,{useState,useMemo,useRef,useEffect} from 'react';
import {FilePlus2,FolderOpen,Maximize2,Minimize2,MapPinPlus,Link2,Download,Archive,Check,ArrowLeft,Trash2,NotebookPen,Cloud,Tablet} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {disciplines,download} from './model.js';
import SheetReader from './SheetReader.jsx';
import SheetGeo from './SheetGeo.jsx';
import {sampleDrawing,samplePDF} from './sheetDemo.js';
import {sheetChoice,updateLink,makeSheet,loadSheetBlob,saveCopy,removeCopy,readCopy,listCopies,localScope} from './sheets.js';
import './sheets.css';

function SheetDialog({file,field,remote,busy,close,add,error}){
 const [revision,change]=useState(''),[discipline,choose]=useState(field.service?.discipline||'');
 const [link,join]=useState(!!field.sectionId),[local,setLocal]=useState(!remote||file.size>10485760);
 return <Modal title="Abrir prancha" onClose={()=>!busy&&close()}>
  <form className="ms-form" onSubmit={e=>{e.preventDefault();add(file,{revision,discipline,local,sectionId:link?field.sectionId:'',fileId:link?field.fileId:''});}}>
   <b>{file.name}</b>
   <div className="ms-split">
    <label>Disciplina<select value={discipline} onChange={e=>choose(e.target.value)}><option value="">Geral</option>{disciplines.map(d=><option key={d}>{d}</option>)}</select></label>
    <label>Revisão<input placeholder="Ex. R02" value={revision} maxLength={48} onChange={e=>change(e.target.value)}/></label>
   </div>
   {field.sectionId&&<label className="ms-check"><input type="checkbox" checked={link} onChange={e=>join(e.target.checked)}/>Vincular a primeira página a {field.area.code} · {field.service.service||field.service.discipline}</label>}
   {remote&&<label className="ms-check"><input type="checkbox" disabled={file.size>10485760} checked={local} onChange={e=>setLocal(e.target.checked)}/>Somente neste aparelho</label>}
   <p>{local?(file.size>10485760?'Acima de 10 MB, use uma cópia local. ':'')+'A cópia e suas notas ficam no armazenamento deste aparelho. Limpar os dados do app apaga as cópias locais.':'O PDF e as notas serão salvos na conta da obra. Para levar a prancha ao campo, guarde uma cópia offline após abrir.'}</p>
   {error&&<p className="ms-error" role="alert">{error}</p>}
   <div className="ms-line"><button type="button" className="btn secondary" disabled={busy} onClick={close}>Cancelar</button>
   <button className="btn primary" disabled={busy}>{busy?'Abrindo…':local?'Abrir PDF local':'Salvar na obra'}</button></div>
  </form>
 </Modal>;
}

const title=s=>[s.file.name,s.revision,s.discipline].filter(Boolean).join(' · ');
const keyOf=(s)=>s.id+':'+(s.local?'local':'project');
export default function Sheets({data,context,field,onSave,onDirty,author,memory}){
 const scope=localScope(context),remote=scope!=='device';
 const input=useRef(),mounted=useRef(false);
 const [local,setLocal]=useState(null),[copies,setCopies]=useState([]),[showFiles,list]=useState(false);
 const [busy,wait]=useState(false),[error,report]=useState(''),[info,say]=useState('');
 const [selected,pick]=useState(''),[page,turn]=useState(1),[doc,open]=useState(null);
 const [file,addFile]=useState(),[full,expand]=useState(false),[geoDirty,guard]=useState(false);
 const [pin,mark]=useState(null),[text,write]=useState(''),[notes,toggle]=useState(false),[focus,aim]=useState(null);
 const [remove,ask]=useState(null),[reload,retry]=useState(0);
 const demo=useMemo(()=>sampleDrawing(data),[data]);
 const all=[...(data.sheets||[]),...(local||[])];
 if(demo&&!all.some(s=>s.sample))all.push(demo);
 const active=all.filter(s=>!s.archived),choice=sheetChoice(active,field);
 const sheet=active.find(s=>s.id===selected);
 const bound=sheet?.links.find(l=>l.sectionId===field.sectionId);
 const supplied=sheet?.sample&&data.demo;
 const ready=doc?.id===sheet?.id&&!!doc,offline=sheet&&(sheet.local||copies.includes(sheet.id));
 const dirty=!!(file||pin||geoDirty||busy||remove);
 const key=[scope,field.sectionId,field.fileId].join(':');
 function choose(s,p){
   if(dirty&&!busy)return;
   const n=p||s?.links.find(l=>l.sectionId===field.sectionId)?.page||1;
   pick(s?.id||'');turn(n);list(false);toggle(false);mark(null);aim(null);say('');report('');
   memory.current={key,id:s?.id,page:n};
 }
 function changePage(n){turn(n);memory.current={key,id:sheet.id,page:n};aim(null);}
 useEffect(()=>{onDirty(dirty);return ()=>onDirty(false);},[dirty,onDirty]);
 useEffect(()=>{if(!full)return;const key=e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open],.modal-backdrop'))expand(false);};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);},[full]);
 useEffect(()=>{
   mounted.current=true;
   let stopped=false;
   (async()=>{
     try{
       const keys=await listCopies(scope);
       const entries=[];
       for(const id of keys){
         const row=await readCopy(scope,id);
         if(row?.s.local&&(!row.s.sample||data.demo))entries.unshift(row.s);
       }
       if(!stopped){setCopies(keys);setLocal(entries);}
     }catch(err){if(!stopped){setLocal([]);say('Armazenamento offline indisponível.');}}
   })();
   return()=>{mounted.current=false;stopped=true;};
 },[scope]);
 useEffect(()=>{
   if(local===null)return;
   const last=memory.current;
   const previous=last?.key===key&&active.find(s=>s.id===last.id);
   choose(previous||choice.sheet,previous?last.page:choice.page);
 },[key,local===null]);
 useEffect(()=>{
   let stop=false;
   open(null);
   if(!sheet)return;
   (async()=>{
     try{
       const blob=supplied?samplePDF():await loadSheetBlob(context,scope,sheet);
       const bytes=await blob.arrayBuffer();
       if(!stop)open({bytes,blob,id:sheet.id});
     }catch(e){if(!stop)report(e.message);}
   })();
   return()=>{stop=true;};
 },[selected,scope,reload]);
 function replaceLocal(s){setLocal(old=>[s,...old.filter(v=>v.id!==s.id)]);}
 async function run(fn){
   if(busy)return;
   wait(true);report('');say('');
   try{await fn();}catch(e){report(e.message||'Não foi possível salvar.');}finally{wait(false);}
 }
 async function update(s,reason){
   if(s.local){
     await saveCopy(scope,s,s.sample?null:doc.blob,data.name);replaceLocal(s);
   }else{
     await onSave({...data,sheets:data.sheets.map(prev=>prev.id===s.id?s:prev)},reason);
     if(copies.includes(s.id)&&doc?.id===s.id)await saveCopy(scope,s,doc.blob,data.name).catch(()=>say('A obra foi salva. Atualize a cópia offline.'));
   }
 }
 function add(file,opts){return run(async()=>{
   const s=await makeSheet(context,file,opts);
   if(opts.local){await saveCopy(scope,s,file,data.name);replaceLocal(s);}
   else await onSave({...data,sheets:[s,...(data.sheets||[])]},'Prancha · '+title(s));
   addFile(null);pick(s.id);turn(1);memory.current={key,id:s.id,page:1};list(false);toggle(false);aim(null);
   say(opts.local?'Prancha local disponível sem internet.':'Prancha salva na obra.');
 });}
 async function setCalibration(value){
   const next={...sheet.calibrations};
   if(value)next[page]=value;else delete next[page];
   await update({...sheet,calibrations:next},'Referência da prancha · '+title(sheet)+' · pág. '+page);
 }
 function cache(){return run(async()=>{
   if(offline){await removeCopy(scope,sheet.id);setCopies(c=>c.filter(id=>id!==sheet.id));say('Cópia offline removida. O PDF da obra continua salvo.');}
   else{await saveCopy(scope,sheet,doc.blob,data.name);setCopies(c=>[...c,sheet.id]);say('Disponível neste aparelho, inclusive sem internet.');}
 });}
 function writeMark(){return run(async()=>{
   const entry={id:crypto.randomUUID(),page,x:pin.x,y:pin.y,label:text.trim(),date:new Date().toISOString(),sectionId:field.sectionId,author};
   await update({...sheet,marks:[entry,...sheet.marks]},'Anotação na prancha · '+entry.label);
   mark(null);write('');say('Ponto anotado na página '+page+'.');
 });}
 function drop(){return run(async()=>{
   if(remove.action==='note')await update({...sheet,marks:sheet.marks.filter(m=>m.id!==remove.id)},'Remoção de anotação na prancha');
   else{
     if(remove.local){await removeCopy(scope,remove.id);setLocal(l=>l.filter(s=>s.id!==remove.id));}
     else await update({...remove,archived:true},'Prancha arquivada · '+title(remove));
     if(selected===remove.id){pick('');open(null);turn(1);memory.current=null;list(true);}
   }
   ask(null);
 });}
 const pickFile=<button className="btn primary" disabled={dirty} onClick={()=>input.current.click()}><FilePlus2 size={17}/>Abrir PDF</button>;
 const notePins=sheet?.marks.filter(m=>m.page===page).map(m=>({...m,label:m.label.slice(0,24),color:'#a94e15'}))||[];
 const pickPoint=!!pin&&!Number.isFinite(pin.x);
 const firstPage=sheet?.id===choice.sheet?.id;
 return <section className={'ms-home'+(full?' ms-full':'')} aria-label="Pranchas de campo">
  <input ref={input} type="file" hidden accept=".pdf,application/pdf" aria-label="Selecionar prancha PDF" onChange={e=>{addFile(e.target.files?.[0]);e.target.value='';report('');}}/>
  {local===null?<p role="status">Procurando pranchas…</p>:<>
   <div className="ms-bar">
    {active.length>0&&<select aria-label="Prancha atual" disabled={dirty} value={sheet?.id||''} onChange={e=>choose(active.find(s=>s.id===e.target.value))}>
     {!sheet&&<option value="">Escolher prancha</option>}{active.map(s=><option key={keyOf(s)} value={s.id}>{title(s)}{s.sample?' · Exemplo':s.local?' · Local':''}</option>)}
    </select>}
    {sheet&&<span className="ms-state">{offline?<Tablet size={14}/>:<Cloud size={14}/>}{supplied?'Demo':sheet.local?'Local':offline?'Offline':'Nuvem'}</span>}
    {!full&&pickFile}
    {!full&&!!all.length&&<button className="btn secondary" disabled={dirty} onClick={()=>list(!showFiles)}><FolderOpen size={16}/>{showFiles?'Fechar lista':'Arquivos'}</button>}
    {sheet&&<button className="btn secondary ms-expand" aria-label={full?'Sair da tela cheia':'Tela cheia'} title={full?'Sair da tela cheia':'Tela cheia'} onClick={()=>expand(!full)}>{full?<Minimize2 size={18}/>:<Maximize2 size={18}/>}</button>}
   </div>
   {!sheet&&!showFiles&&<div className="ms-empty"><FilePlus2 size={28}/><b>Consulte o desenho da equipe</b>
     <p>Abra o PDF no tablet e marque o que precisa conferir. Vincule uma página ao serviço para encontrá-la na próxima visita.</p>
     <small>{remote?'Até 10 MB na obra ou 80 MB neste aparelho.':'PDFs locais de até 80 MB. Entre na conta e abra uma obra para compartilhar entre dispositivos.'}</small>
   </div>}
   {showFiles&&!full&&<article className="ms-list"><h3>Arquivos e revisões</h3>
    {all.map(s=><div className="ms-line" key={s.id}>
     <button className="ms-title" disabled={dirty||s.archived} onClick={()=>choose(s)}>{title(s)}<small>{s.sample?'Exemplo':s.archived?'Arquivada':s.local?'Neste aparelho':copies.includes(s.id)?'Com cópia offline':'Na nuvem'}</small></button>
     {!s.sample&&(s.archived?<button disabled={dirty} className="btn secondary" onClick={()=>run(async()=>{await update({...s,archived:false},'Prancha restaurada');list(false);pick(s.id);turn(1);})}>Restaurar</button>:
     <button disabled={dirty} className="btn secondary" onClick={()=>ask(s)}>{s.local?<Trash2 size={15}/>:<Archive size={15}/>}{s.local?'Excluir cópia':'Arquivar'}</button>)}
    </div>)}
   </article>}
   {error&&!file&&!remove&&<p role="alert" className="ms-error">{error} {!ready&&sheet&&<button onClick={()=>{retry(r=>r+1);report('');}}>Tentar novamente</button>}</p>}
   {info&&<p role="status" className="ms-good">{info}</p>}
   {sheet&&!ready&&!error&&<p role="status">Abrindo {sheet.file.name}…</p>}
   {ready&&<><div className="ms-actions">
    <button disabled={busy||geoDirty} onClick={()=>{mark(pin?null:{});write('');toggle(false);}}><MapPinPlus size={16}/>{pin?'Cancelar anotação':'Anotar'}</button>
    {!!sheet.marks.length&&<button disabled={dirty} aria-pressed={notes} onClick={()=>toggle(!notes)}><NotebookPen size={16}/>Notas ({sheet.marks.length})</button>}
    {field.sectionId&&<button aria-pressed={bound?.page===page} disabled={dirty} onClick={()=>run(async()=>{
       const attach=bound?.page!==page;
       await update(updateLink(sheet,field.sectionId,attach?page:null),'Vínculo de prancha · '+field.area.code);
       say(attach?'Página '+page+' vinculada a '+field.area.code+'.':'Vínculo removido.');
    })}><Link2 size={15}/>{bound?.page===page?'Desvincular '+field.area.code:'Vincular pág. '+page+' a '+field.area.code}</button>}
    {!sheet.local&&<button disabled={dirty} onClick={cache}>{offline?<Check size={15}/>:<Download size={15}/>}{offline?'Remover cópia offline':'Guardar offline'}</button>}
    {!supplied&&<button disabled={dirty} onClick={()=>download(sheet.file.name,doc.blob,'application/pdf')}><Download size={15}/>Baixar original</button>}
    {!bound&&field.sectionId&&!supplied&&(!firstPage||!choice.matched)&&<small>Sem vínculo com este serviço.</small>}
   </div>
   {notes&&<article className="ms-list"><h3>Anotações da prancha</h3>{sheet.marks.map(m=><div className="ms-line" key={m.id}>
    <button className="ms-title" onClick={()=>{changePage(m.page);aim({...m,zoom:2,key:Date.now()});toggle(false);}}>Pág. {m.page} · {m.label}<small>{m.author} · {new Date(m.date).toLocaleDateString('pt-BR')}</small></button>
    <button className="btn secondary" onClick={()=>ask({...m,action:'note'})}>Excluir</button>
   </div>)}</article>}
   {pickPoint&&<p className="ms-good">Toque no local da prancha que deseja anotar.</p>}
   <SheetGeo onFocus={()=>aim(null)} key={sheet.id} {...{data,page}} fileKey={sheet.id} sectionId={field.sectionId} areaId={field.areaId} fileId={field.fileId}
     calibration={sheet.calibrations[page]} onSaveCalibration={setCalibration} onDirty={guard} disabled={!!pin||busy}>
    {geo=><div className="ms-viewport"><SheetReader {...geo} fileKey={sheet.id} bytes={doc.bytes} page={page} onPage={changePage}
      marks={[...(geo.marks||[]),...notePins]} onMark={m=>{if(notePins.some(n=>n.id===m.id))toggle(true);else geo.onMark?.(m);}}
      pickMode={geo.pickMode||pickPoint} onPick={geo.pickMode?geo.onPick:pickPoint?mark:undefined} focusPoint={focus||geo.focusPoint}/>
    </div>}
   </SheetGeo></>}
   {file&&<SheetDialog {...{file,remote,field,busy,add,error}} close={()=>{report('');addFile(null);}}/>}
   {pin&&Number.isFinite(pin.x)&&<Modal title={'Anotar · página '+page} onClose={()=>!busy&&mark(null)}><form className="ms-form" onSubmit={e=>{e.preventDefault();writeMark();}}>
     <label>O que precisa ser conferido?<textarea autoFocus required maxLength={240} rows={3} value={text} onChange={e=>write(e.target.value)}/></label>
     {error&&<p role="alert">{error}</p>}<button className="btn primary" disabled={busy||!text.trim()}>Salvar anotação</button></form></Modal>}
   {remove&&<Modal title={remove.action==='note'?'Excluir anotação?':remove.local?'Excluir PDF e notas locais?':'Arquivar esta prancha?'} onClose={()=>!busy&&ask(null)}>
    <div className="ms-form"><p>{remove.label||title(remove)}</p>{remove.local&&<small>Essa cópia não poderá ser recuperada pelo aplicativo.</small>}{error&&<p role="alert">{error}</p>}
     <div className="ms-line"><button className="btn secondary" disabled={busy} onClick={()=>ask(null)}>Cancelar</button><button disabled={busy} className="btn danger" onClick={drop}>Confirmar</button></div></div></Modal>}
  </>}
 </section>;
}
