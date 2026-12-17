import React,{useState,useRef,useLayoutEffect,useEffect} from 'react';
import {Eye,EyeOff,ImagePlus,Unlink,Check} from 'lucide-react';
import {prepareDiaryFile,uploadDiaryFiles,retrieveDiaryFile} from './diaryFiles.js';
import {resolveCRS} from './geoReference.js';
import {checkImageSize,checkOrthoCRS,readWorld,worldFromBounds,orthoMatrix,validateOrthophoto} from './ortho.js';
import './ortho.css';

const boundsLabels=['Oeste · E mínimo','Sul · N mínimo','Leste · E máximo','Norte · N máximo'];
const isTiff=file=>/\.tiff?$/i.test(file?.name);

async function imageSize(blob) {
  const url=URL.createObjectURL(blob);
  try {
    const image=new Image();
    image.src=url;
    try { await image.decode(); }
    catch { throw Error('Não foi possível ler a ortofoto. Confira o arquivo original.'); }
    const width=image.naturalWidth,height=image.naturalHeight;
    checkImageSize(width,height);
    return {width,height};
  } finally { URL.revokeObjectURL(url); }
}

async function prepare(file,position,mode,bounds,ref,extent) {
  const crs=resolveCRS(ref).code;
  let source=mode,sourceCrs,world;
  if (isTiff(file)) {
    const {decodeOrthoTiff}=await import('./orthoTiff.js');
    const tiff=await decodeOrthoTiff(file);
    sourceCrs=tiff.epsg;
    checkOrthoCRS(crs,sourceCrs);
    file=tiff.file;
    world=tiff.world;
    source='geotiff';
  }
  if (!/\.(jpe?g|png|webp)$/i.test(file?.name)) throw Error('Escolha uma imagem JPG, PNG, WebP ou GeoTIFF RGB.');
  const attachment=await prepareDiaryFile(file);
  const blob=file.slice(0,file.size,attachment.mime);
  const {width,height}=await imageSize(blob);
  if (!world) world=mode==='bounds'?worldFromBounds(bounds,width,height):await readWorld(position);
  const meta={width,height,world,crs,source,...(sourceCrs?{sourceCrs}:{})};
  orthoMatrix(meta,ref,extent);
  return {file,blob,meta};
}

export default function OrthoControls(props) {
  const {mapReference:ref,sourceExtent,orthophoto}=props.data;
  const extent=sourceExtent??ref?.sourceExtent;
  // Invalidate local previews and confirmations on project or calibration change.
  const scope=JSON.stringify([props.context?.owner,props.context?.project,ref,extent,orthophoto]);
  return <OrthoPanel key={scope} {...props} mapRef={ref} extent={extent}/>;
}

function OrthoPanel({data,mapRef:ref,extent:box,context,onLayer,onSave}) {
  // The parent key changes whenever the calibration or attachment changes.
  const [{mapRef,extent,saved}]=useState(()=>({mapRef:ref,extent:box,saved:data.orthophoto}));
  const {client,owner,project}=context||{};
  const crs=resolveCRS(mapRef);
  const [open,setOpen]=useState(false),[visible,setVisible]=useState(true),[opacity,setOpacity]=useState(45);
  const [file,setFile]=useState(null),[mode,setMode]=useState('world');
  const positionInput=useRef(null);
  const [bounds,setBounds]=useState(['','','','']),[confirmed,setConfirmed]=useState(false);
  const [preview,setPreview]=useState(null),[loaded,setLoaded]=useState(null),[failure,setFailure]=useState('');
  const [busy,setBusy]=useState(''),[error,setError]=useState(''),[retry,setRetry]=useState(0);
  const current=useRef(),emit=useRef(onLayer);
  const attached=!!(client?.storage&&owner&&project&&onSave);
  const compatible=!!(crs&&mapRef.coordinateMode==='meters'&&extent);
  useLayoutEffect(()=>{
    current.current=data;
    emit.current=onLayer;
    return ()=>{ current.current=null; };
  },[data,onLayer]);

  useEffect(()=>{
    if (!saved||loaded||preview||!visible) return;
    let active=true;
    setFailure('');
    (async()=>{
      validateOrthophoto(saved);
      orthoMatrix(saved,mapRef,extent);
      const blob=await retrieveDiaryFile({client,owner,project},saved.file);
      if (!active) return;
      const {width,height}=await imageSize(blob);
      if (width!==saved.width||height!==saved.height)
        throw Error('As dimensões do arquivo divergem da calibração salva.');
      if (active) setLoaded(blob);
    })().catch(e=>{ if (active) setFailure(e.message); });
    return ()=>{ active=false; };
  },[saved,mapRef,extent,client,owner,project,preview,retry,visible,loaded]);

  const blob=preview?.blob??loaded,meta=preview?.meta??saved;
  const [url,setUrl]=useState(null);
  useLayoutEffect(()=>{
    if (!blob) { setUrl(null); return; }
    const href=URL.createObjectURL(blob);
    setUrl({href,blob});
    return ()=>URL.revokeObjectURL(href);
  },[blob]);
  useLayoutEffect(()=>{
    if (url?.blob===blob&&blob&&visible&&meta) {
      const matrix=orthoMatrix(meta,mapRef,extent);
      emit.current(<image href={url.href} width={meta.width} height={meta.height} x={0} y={0}
        transform={'matrix('+matrix.join(' ')+')'} preserveAspectRatio="none"
        opacity={opacity/100} pointerEvents="none" aria-hidden="true"/>);
    } else emit.current(null);
    return ()=>emit.current(null);
  },[url,blob,meta,mapRef,extent,visible,opacity]);

  function reset() {
    setPreview(null); setConfirmed(false); setError(''); setFile(null);
    setBounds(['','','','']); setOpen(false);
  }

  async function run(action) {
    if (busy) return;
    setBusy(action); setError('');
    try {
      if (action==='preview') {
        const next=await prepare(file,positionInput.current?.files[0],mode,bounds,mapRef,extent);
        if (!current.current) return;
        setPreview(next); setVisible(true); setConfirmed(false);
      } else {
        let next={...data};
        if (action==='save') {
          if (!confirmed) throw Error('Confirme a referência e o alinhamento da ortofoto.');
          const [file]=await uploadDiaryFiles(context,[{file:preview.file,kind:'Foto'}]);
          if (current.current!==data) throw Error('A planta mudou. Confira a prévia e tente novamente.');
          next.orthophoto=validateOrthophoto({...preview.meta,file});
        } else {
          if (!window.confirm('Remover o vínculo da ortofoto desta planta? O arquivo privado será preservado.')) return;
          delete next.orthophoto;
        }
        await onSave(next,action==='save'?'Vinculou ortofoto à planta':'Desvinculou ortofoto da planta');
        reset();
      }
    } catch (e) { setError(e.message||'Não foi possível atualizar a ortofoto.'); }
    finally { setBusy(''); }
  }

  const name=preview?.file.name??saved?.file.name;
  const canShow=!!(preview||saved);
  return <div className="ortho">
    <div className="ortho-bar">
      <button type="button" className="btn secondary" disabled={!!busy} aria-expanded={open}
        onClick={()=>open?reset():setOpen(true)}><ImagePlus size={16}/>Ortofoto</button>
      {canShow&&<>
        <button type="button" className="ortho-eye" aria-label={visible?'Ocultar ortofoto':'Mostrar ortofoto'}
          aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?<Eye size={18}/>:<EyeOff size={18}/>}</button>
        <label>Opacidade <input type="range" min="5" max="100" step="5" value={opacity}
          onChange={e=>setOpacity(+e.target.value)}/><output>{opacity}%</output></label>
        <span>{preview?'Prévia · ':!loaded&&visible&&!failure?'Carregando · ':''}{name}</span>
      </>}
    </div>
    {failure&&!preview&&visible&&<div role="alert">{failure} <button type="button" onClick={()=>setRetry(retry+1)}>Tentar novamente</button></div>}
    {open&&<div className="ortho-body">
      {!compatible?<p>Importe uma planta em metros e confirme o sistema UTM para posicionar a ortofoto.</p>:
        <><strong>{crs.label} · {crs.code}</strong>
        {crs.epochUnknown&&<p>A base não informa a época do SIRGAS. Confira a compatibilidade com o levantamento antes de vincular. O Manny não corrige diferenças de época.</p>}
        {!attached&&<p>Prévia local. Entre na conta e abra o empreendimento para salvar e sincronizar.</p>}
        <fieldset hidden={!!preview} disabled={!!busy||!!preview}>
          <p>Use um mosaico ortorretificado no mesmo sistema da planta. Fotos comuns de drone não servem para medir. Até 10 MB e 12 MP.</p>
          <div className="ortho-fields">
            <label>Imagem · JPG, PNG, WebP ou GeoTIFF RGB
              <input type="file" accept=".jpg,.jpeg,.png,.webp,.tif,.tiff,image/jpeg,image/png,image/webp,image/tiff"
                onChange={e=>{setFile(e.target.files[0]);setError('');}}/></label>
            {isTiff(file)?<p>GeoTIFF RGB de 8 bits. A imagem será convertida em PNG privado de até 10 MB.</p>:
              <label>Posicionamento<select value={mode} onChange={e=>{setMode(e.target.value);setError('');}}>
                <option value="world">Arquivo de posição</option><option value="bounds">Limites UTM em metros</option>
              </select></label>}
            {!isTiff(file)&&(mode==='world'?<label>Posição · JGW, PGW, TFW ou WLD
              <input key={file?.name} type="file" accept=".jgw,.jpgw,.pgw,.pngw,.tfw,.wld,.webpw,text/plain,application/octet-stream"
                ref={positionInput} onChange={()=>setError('')}/></label>:<>
              <p>Use as bordas externas da imagem com o norte para cima, sem rotação.</p>
              {boundsLabels.map((text,i)=><label key={text}>{text}
                <input inputMode="decimal" value={bounds[i]} onChange={e=>setBounds(bounds.map((n,j)=>i===j?e.target.value:n))}/></label>)}
            </>)}
          </div>
        </fieldset>
        {preview&&<>
          <p>{meta.width} × {meta.height} px · {(100*Math.hypot(...meta.world.slice(0,2))).toLocaleString('pt-BR',{maximumFractionDigits:3})} cm/px
            {meta.sourceCrs&&' · GeoTIFF '+meta.sourceCrs}. Confira as vias e os limites na planta antes de salvar.</p>
          <label className="ortho-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
            Confirmei a ortorretificação, o datum, a época, o fuso e o alinhamento com a planta.</label>
        </>}
        </>}
      <div className="ortho-actions">
        {compatible&&!preview&&<button type="button" className="btn primary" disabled={!!busy||!file}
          onClick={()=>run('preview')}>{busy==='preview'?'Lendo imagem…':'Ver na planta'}</button>}
        {preview&&attached&&<button type="button" className="btn primary" disabled={!!busy||!confirmed}
          onClick={()=>run('save')}><Check size={16}/>{busy==='save'?'Salvando…':saved?'Substituir ortofoto':'Salvar ortofoto'}</button>}
        {preview&&<button type="button" className="btn secondary" disabled={!!busy} onClick={()=>{setPreview(null);setError('');}}>Ajustar</button>}
        <button type="button" className="btn secondary" disabled={!!busy} onClick={reset}>Cancelar</button>
        {saved&&!preview&&attached&&<button type="button" className="btn secondary" disabled={!!busy} onClick={()=>run('remove')}><Unlink size={15}/>Desvincular</button>}
      </div>
      {error&&<div role="alert">{error}</div>}
    </div>}
  </div>;
}
