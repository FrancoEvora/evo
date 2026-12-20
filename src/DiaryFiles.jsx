import React,{lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Camera,Download,Eye,FileText,Image as ImageIcon,MapPin,Paperclip,X} from 'lucide-react';
import {download} from './model.js';
import {geoLabel} from './geoRecords.js';
import {
  diaryAccept,diaryFileType,diaryKinds,MAX_DIARY_FILES,prepareDiaryFile,retrieveDiaryFile
} from './diaryFiles.js';
import './diaryFiles.css';
import './diaryGeo.css';

const sizeLabel = bytes => {
  const mb=bytes>=1024*1024;
  return (mb?bytes/1048576:Math.max(1,bytes/1024)).toLocaleString('pt-BR',{maximumFractionDigits:1})+(mb?' MB':' KB');
};
const isPhoto = mime=>mime.startsWith('image/');
const previewable = mime => isPhoto(mime) || mime==='application/pdf';
const SheetReader=lazy(()=>import('./SheetReader.jsx'));

function ChooseFiles({icon:Icon,label,disabled,onFiles,...options}) {
  const input=useRef(null);
  return <>
    <input type="file" hidden tabIndex={-1} ref={input} {...options} aria-label={label}
      disabled={disabled} onChange={event=>{
        const files=Array.from(event.target.files);
        event.target.value='';
        if(files.length) onFiles(files);
      }}/>
    <button type="button" className="btn secondary small" disabled={disabled} onClick={()=>input.current.click()}>
      <Icon size={16} aria-hidden/>{label}
    </button>
  </>;
}

function useLocalURL(blob) {
  const [url,setUrl]=useState(null);
  useEffect(()=>{
    if (!blob) return;
    const current=URL.createObjectURL(blob);
    setUrl(current);
    return ()=>URL.revokeObjectURL(current);
  },[blob]);
  return url;
}

// Keep the diary draft available even if the reader chunk cannot be loaded.
class PdfBoundary extends React.Component {
  state={failed:false};
  static getDerivedStateFromError(){return {failed:true};}
  render(){
    return this.state.failed?<p role="alert">Leitor indisponível. Baixe o PDF para abrir em outro aplicativo.</p>:this.props.children;
  }
}

function DiaryPdf({blob,name}) {
  const [page,setPage]=useState(1),[bytes,setBytes]=useState(null),[failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;
    blob.arrayBuffer().then(data=>{if(active)setBytes(data);},()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[blob]);
  if(failed)return <p role="alert">Falha ao ler o PDF. Tente abrir o anexo novamente.</p>;
  const loading=<p role="status">Abrindo PDF…</p>;
  return <PdfBoundary>
    <Suspense fallback={loading}>
      {bytes?<SheetReader bytes={bytes} fileKey={name} page={page} onPage={setPage}/>:loading}
    </Suspense>
  </PdfBoundary>;
}

function Preview({blob,name,close}) {
  const ref=useRef(null);
  const photo=isPhoto(blob.type);
  const url=useLocalURL(photo?blob:null);
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);
  return createPortal(
    <dialog className={photo?'df-dialog':'df-dialog df-pdf'} ref={ref} onCancel={close} aria-label={name}
      onSubmit={event=>event.stopPropagation()}>
      <div className="df-tools">
        <strong>{name}</strong>
        <button type="button" className="btn secondary small" onClick={()=>download(name,blob,blob.type)}>
          <Download size={16}/>Baixar
        </button>
        <button type="button" className="icon-button" aria-label="Fechar visualização" onClick={close}><X size={19}/></button>
      </div>
      {photo?(url&&<img src={url} alt={name}/>):<DiaryPdf blob={blob} name={name}/>}
    </dialog>,document.body
  );
}

export function DiaryLocation({geo,onAction,photo=false}) {
  if(!geo)return null;
  return <div className="log-geo">
    <MapPin size={16} aria-hidden/>
    <span>{photo&&<strong>Ponto associado à foto · </strong>}{geoLabel(geo)}</span>
    {onAction&&<button type="button" className="btn secondary small" onClick={()=>onAction({type:'geoMap',geo})}>
      Ver na planta
    </button>}
  </div>;
}

function NewFile({item,disabled,remove,change,geo}) {
  const {file,kind}=item;
  const [blob,setBlob]=useState(null),[error,setError]=useState(''),[open,setOpen]=useState(false);
  const url=useLocalURL(blob && isPhoto(blob.type)?blob:null);
  useEffect(()=>{
    let active=true;
    prepareDiaryFile(file).then(({mime})=>{
      if (active && previewable(mime)) setBlob(file.slice(0,file.size,mime));
    }).catch(err=>{if(active) setError(err.message);});
    return ()=>{active=false;};
  },[file]);
  return <div className="df-row">
    {blob?<button type="button" className="df-thumb" aria-label={'Visualizar '+file.name} onClick={()=>setOpen(true)}>
      {url?<img src={url} alt=""/>:<Eye size={18}/>}
    </button>:<FileText size={20} aria-hidden/>}
    <div className="df-name">
      <span>{file.name}</span>
      {error?<span className="df-error" role="alert">{error}</span>:<small>{sizeLabel(file.size)}</small>}
    </div>
    <select value={kind} aria-label={'Tipo de registro de '+file.name} disabled={disabled}
      onChange={event=>change({kind:event.target.value,geo:undefined})}>
      {diaryKinds.map(k=><option key={k}>{k}</option>)}
    </select>
    <button type="button" className="icon-button" aria-label={'Remover '+file.name} disabled={disabled} onClick={remove}>
      <X size={18}/>
    </button>
    {kind==='Foto'&&blob&&isPhoto(blob.type)&&(geo||item.geo)&&<div className="df-photo-geo">
      <DiaryLocation geo={item.geo} photo/>
      <button type="button" className="btn secondary small" disabled={disabled}
        onClick={()=>change({geo:item.geo?undefined:geo})}>
        {item.geo?<><X size={16}/>Remover ponto da foto</>:<><MapPin size={16}/>Associar ponto à foto</>}
      </button>
    </div>}
    {open && <Preview blob={blob} name={file.name} close={()=>setOpen(false)}/>}
  </div>;
}

export function DiaryFilePicker({value=[],onChange,disabled=false,canUpload=false,remaining=MAX_DIARY_FILES,geo}) {
  const [error,setError]=useState('');
  const available=Math.max(0,Math.min(MAX_DIARY_FILES,remaining)-value.length);
  const locked=disabled || !canUpload || !available;

  function add(files) {
    if (locked) return;
    try {
      if (files.length>available) throw Error('Selecione no máximo mais '+available+(available===1?' arquivo.':' arquivos.'));
      const pending=files.map(file=>{
        const {mime}=diaryFileType(file);
        return {file,kind:isPhoto(mime)?'Foto':'Documento',key:crypto.randomUUID()};
      });
      setError('');
      onChange([...value,...pending]);
    } catch(err) { setError(err.message); }
  }

  return <section className="df-picker" aria-label="Anexos do diário">
    <div className="df-title"><strong>Anexos</strong>
      {canUpload && <span aria-live="polite">{MAX_DIARY_FILES-available} / {MAX_DIARY_FILES}</span>}
    </div>
    {canUpload?<div className="df-tools">
      <ChooseFiles icon={Camera} label="Tirar foto" disabled={locked} onFiles={add} accept="image/*" capture="environment"/>
      <ChooseFiles icon={ImageIcon} label="Galeria" disabled={locked} onFiles={add} multiple accept="image/jpeg,image/png,image/webp"/>
      <ChooseFiles icon={Paperclip} label="Documento ou ART" disabled={locked} onFiles={add} multiple accept={diaryAccept}/>
    </div>:<small>Acesse sua conta e abra o empreendimento para anexar fotos, ARTs e documentos.</small>}
    {canUpload && <small>{available?'JPG, PNG, WebP, PDF, DOCX, XLSX ou PPTX. Até 10 MB por arquivo.':'Limite de 8 arquivos atingido.'}</small>}
    {error && <div className="df-error" role="alert">{error}</div>}
    {value.some(item=>item.kind==='Foto'&&(geo||item.geo))&&<small>
      Cada foto mantém o ponto que você associar, mesmo se a posição acima mudar.
      Esse ponto pode diferir do local da captura. O arquivo original é preservado.
    </small>}
    {value.map((item,i)=><NewFile key={item.key} item={item} disabled={disabled || !canUpload} geo={geo}
      change={patch=>onChange(value.map((v,j)=>j===i?{...v,...patch}:v))}
      remove={()=>{setError('');onChange(value.filter((_,j)=>j!==i));}}/>)}
  </section>;
}

function StoredFile({item,context,onAction}) {
  const [blob,setBlob]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const active=useRef(true);
  useEffect(()=>{active.current=true;return ()=>{active.current=false;};},[]);
  const disabled=busy || !context?.client || !context.owner || !context.project;
  const {name,mime,kind,size}=item;
  async function access(preview) {
    setBusy(true);
    setError('');
    try {
      const file=await retrieveDiaryFile(context,item);
      if(!active.current) return;
      if(preview) setBlob(file);
      else download(name,file,mime);
    } catch(err) {
      if(active.current) setError(err.message);
    } finally {
      if(active.current) setBusy(false);
    }
  }
  return <div className="df-row" aria-busy={busy}>
    {isPhoto(mime)?<ImageIcon size={17} aria-hidden/>:<FileText size={17} aria-hidden/>}
    <div className="df-name">
      <span>{name}</span>
      <small>{kind} · {sizeLabel(size)}{busy?' · Abrindo…':''}</small>
      {error && <span className="df-error" role="alert">{error}</span>}
    </div>
    {previewable(mime) && <button type="button" className="icon-button" aria-label={'Visualizar '+name}
      title="Visualizar" disabled={disabled} onClick={()=>access(true)}><Eye size={18}/></button>}
    <button type="button" className="icon-button" aria-label={'Baixar '+name}
      title="Baixar" disabled={disabled} onClick={()=>access(false)}><Download size={18}/></button>
    <DiaryLocation geo={item.geo} onAction={onAction} photo/>
    {blob && <Preview blob={blob} name={name} close={()=>setBlob(null)}/>}
  </div>;
}

export function DiaryAttachments({attachments=[],context,onAction}) {
  if (!attachments.length) return null;
  return <div className="df-stored">
    {attachments.map(item=><StoredFile key={[context?.owner,context?.project,item.path,item.sha256].join(':')}
      item={item} context={context} onAction={onAction}/>)}
  </div>;
}
