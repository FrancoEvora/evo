import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {ArrowLeft,ChevronLeft,ChevronRight,Minus,Plus,RotateCw,Search,Scan,X,Loader2,FileWarning} from 'lucide-react';
import {getDocument,GlobalWorkerOptions} from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import {home,layout,anchored,clamp,toPage,visibleCrop,findOnPage,normalizeQuery} from './sheetReader.js';
import './sheetReader.css';

GlobalWorkerOptions.workerSrc=workerUrl;
const resources=new URL('/pdf-assets/',location.origin).href;
const full={x:0,y:0,w:1,h:1};
const percent=n=>n*100+'%';
const valid=p=>p&&Number.isFinite(p.x)&&Number.isFinite(p.y);

function Button({label,icon:Icon,...props}){
  return <button {...props} title={label} aria-label={label} type="button"><Icon size={18} aria-hidden/></button>;
}

// Keep a fitted image visible at all times. At high zoom draw only the visible
// region into a second bounded canvas, never a 64x full drawing on the tablet.
function paint(layer,source,area,crop,done){
  const canvas=document.createElement('canvas');
  const width=area.width*crop.w,height=area.height*crop.h;
  const ratio=Math.min(2,window.devicePixelRatio||1,3500/Math.max(width,height),Math.sqrt(3000000/(width*height)));
  canvas.width=Math.ceil(width*ratio);canvas.height=Math.ceil(height*ratio);
  Object.assign(canvas.style,{left:percent(crop.x),top:percent(crop.y),width:percent(crop.w),height:percent(crop.h)});
  const viewport=source.getViewport({scale:area.scale*ratio});
  const context=canvas.getContext('2d',{alpha:false});
  let live=true;
  const task=source.render({canvasContext:context,viewport,transform:[1,0,0,1,-crop.x*viewport.width,-crop.y*viewport.height]});
  task.promise.then(()=>{
    if(!live)return;
    layer.replaceChildren(canvas);done(true);
  },()=>{if(live)done(false);});
  return ()=>{live=false;task.cancel();};
}

async function resolveLink(doc,dest){
  const target=typeof dest==='string'?await doc.getDestination(dest):dest;
  if(!Array.isArray(target)||!target.length)return;
  const n=Number.isInteger(target[0])?target[0]:await doc.getPageIndex(target[0]);
  return n+1;
}

function Reader({bytes,page,onPage,onReady,onPageCount,onViewport,marks=[],onMark,pickMode,onPick,focusPoint,overlay}){
  const [local,changeLocal]=useState(1);
  const [pdf,setPdf]=useState(null),[source,show]=useState(null);
  const [box,measure]=useState({width:0,height:0}),[view,update]=useState(home);
  const [problem,fail]=useState(''),[state,message]=useState('Abrindo PDF…'),[detail,refine]=useState('');
  const [links,setLinks]=useState([]),[returnTo,remember]=useState([]);
  const [editPage,edit]=useState(null),[search,openSearch]=useState(false),[query,input]=useState('');
  const [results,list]=useState([]),[selected,select]=useState(0),[reading,status]=useState('');
  const stage=useRef(),back=useRef(),sharp=useRef(),pointers=useRef(new Map()),gesture=useRef(null);
  const lastTap=useRef(null),searchId=useRef(0),callbacks=useRef(),focus=useRef(null);
  callbacks.current={onPage,onReady,onPageCount,onViewport};
  const num=clamp(Math.trunc(Number(page??local))||1,1,pdf?.numPages||Infinity);
  const device=source?.pageNumber===num?source:null;
  const dimensions=device?.getViewport({scale:1});
  const area=dimensions&&box.width>20&&box.height>20?layout(view,box,dimensions):null;
  const total=pdf?.numPages||0;
  const hit=results[selected];

  useLayoutEffect(()=>{
    const host=stage.current;
    const size=()=>measure(prev=>prev.width===host.clientWidth&&prev.height===host.clientHeight?prev:{width:host.clientWidth,height:host.clientHeight});
    const observer=new ResizeObserver(size);observer.observe(host);size();
    return ()=>observer.disconnect();
  },[]);

  useEffect(()=>{
    let alive=true,task;
    setPdf(null);show(null);fail('');message('Abrindo PDF…');list([]);remember([]);focus.current=null;
    try{
      // The worker takes ownership of this copy. Keep the caller's buffer intact.
      const data=bytes instanceof ArrayBuffer?new Uint8Array(bytes.slice(0)):new Uint8Array(bytes);
      if(!data.length)throw Error('PDF vazio.');
      task=getDocument({data,isEvalSupported:false,useWasm:!globalThis.MannyAndroid,
        cMapUrl:resources+'cmaps/',cMapPacked:true,standardFontDataUrl:resources+'standard_fonts/',
        wasmUrl:resources+'wasm/',canvasMaxAreaInBytes:32*1024*1024,enableXfa:false});
      task.promise.then(doc=>{
        if(!alive)return;
        setPdf(doc);callbacks.current.onPageCount?.(doc.numPages);
      },e=>{
        if(!alive)return;
        fail(e?.name==='PasswordException'?'PDF protegido por senha. Escolha uma cópia desbloqueada.':'Não foi possível abrir o documento. Confira se é um PDF válido e se terminou de baixar.');
        message('');
      });
    }catch{fail('Não foi possível ler este PDF.');message('');}
    return ()=>{alive=false;searchId.current++;task?.destroy().catch(()=>{});};
  },[bytes]);

  useEffect(()=>{
    if(total&&page!=null&&num!==Number(page))callbacks.current.onPage?.(num);
  },[num,page,total]);

  useLayoutEffect(()=>{
    if(!pdf)return;
    let alive=true,previous;
    pointers.current.clear();gesture.current=null;lastTap.current=null;
    edit(null);show(null);update(home);fail('');message('Abrindo página '+num+'…');refine('');setLinks([]);
    back.current.replaceChildren();sharp.current.replaceChildren();
    pdf.getPage(num).then(async p=>{
      if(!alive)return;
      previous=p;
      const viewport=p.getViewport({scale:1});
      show(p);
      callbacks.current.onReady?.({page:num,numPages:pdf.numPages,width:viewport.width,height:viewport.height});
      try{
        const annotations=await p.getAnnotations({intent:'display'});
        if(!alive)return;
        // Never activate JS actions, file references or remote URLs in a sheet.
        const active=annotations.filter(a=>a.subtype==='Link'&&a.dest!=null&&a.rect&&!a.url);
        setLinks(active.map(a=>{
          const [x,y,r,b]=viewport.convertToViewportRectangle(a.rect);
          return {x:Math.min(x,r)/viewport.width,y:Math.min(y,b)/viewport.height,
            w:Math.abs(r-x)/viewport.width,h:Math.abs(b-y)/viewport.height,dest:a.dest};
        }));
      }catch{/* An invalid link must not hide an otherwise readable sheet. */}
    },()=>{if(alive){fail('Página indisponível. Confira outra folha.');message('');}});
    return ()=>{alive=false;previous?.cleanup();};
  },[pdf,num]);

  useEffect(()=>{
    if(!device||!area)return;
    try{
      return paint(back.current,device,layout(home,box,dimensions),full,ok=>{
        message('');if(!ok)fail('Não foi possível desenhar esta página.');
      });
    }catch{message('');fail('Erro ao desenhar o PDF.');}
  },[device,box]);

  useEffect(()=>{
    if(!device||!area||state)return;
    if(area.scale<=layout(home,box,dimensions).scale*1.05){
      sharp.current.replaceChildren();refine('');return;
    }
    let stop;
    refine('');
    const timer=setTimeout(()=>{
      const error='Detalhe indisponível. Reduza o zoom.';
      refine('Aprimorando detalhe…');
      try{stop=paint(sharp.current,device,area,visibleCrop(area,box),ok=>refine(ok?'':error));}
      catch{refine(error);}
    },220);
    return ()=>{clearTimeout(timer);stop?.();};
  },[device,box,view,state]);

  useEffect(()=>{
    if(!area)return;
    const {x,y,width,height,zoom,rotation}=area;
    callbacks.current.onViewport?.({x,y,width,height,zoom,rotation,page:num});
  },[num,box,view,device]);

  useEffect(()=>{
    if(!valid(focusPoint)||!area||focusPoint.page&&focusPoint.page!==num)return;
    const id=[focusPoint.key,focusPoint.id,focusPoint.x,focusPoint.y,focusPoint.zoom,num].join('/');
    if(id===focus.current)return;
    focus.current=id;
    update(v=>({...v,x:focusPoint.x,y:focusPoint.y,zoom:clamp(focusPoint.zoom||Math.max(v.zoom,3),1,64)}));
  },[device,!!area,focusPoint?.key,focusPoint?.id,focusPoint?.page,focusPoint?.x,focusPoint?.y,focusPoint?.zoom,num]);

  function change(n,save=true){
    if(pickMode||!total||!Number.isFinite(n))return;
    const target=clamp(Math.trunc(n),1,total);
    edit(null);
    if(target===num)return;
    if(save)remember(old=>[...old.slice(-39),num]);
    changeLocal(target);callbacks.current.onPage?.(target);
  }
  function commit(){
    if(editPage?.trim())change(Number(editPage));else edit(null);
  }
  async function follow(link){
    if(!link||pickMode)return;
    try{
      const n=await resolveLink(pdf,link.dest);
      if(Number.isInteger(n)&&n>0&&n<=total)change(n);
    }catch{refine('O destino deste link está indisponível.');}
  }

  function find(index,hits=results){
    const i=(index+hits.length)%hits.length,row=hits[i];
    if(!row)return;
    select(i);change(row.page,false);
  }
  useEffect(()=>{
    if(device&&hit&&hit.page===num)update(v=>hit.bookmark?home:{...v,x:hit.x,y:hit.y,zoom:clamp(.55/Math.max(hit.width,hit.height),1.6,6)});
  },[device,hit,num]);
  function clear(){
    searchId.current++;list([]);select(0);status('');
  }
  async function runSearch(e){
    e.preventDefault();
    const term=normalizeQuery(query);clear();
    if(!term||!pdf)return;
    const id=searchId.current,all=[];
    // An exact PDF bookmark (e.g. PV24) can open its drawing immediately,
    // even when most of the labels were converted to vector paths.
    status('Localizando…');
    try{
      const queue=[...(await pdf.getOutline()||[])];
      for(let i=0;i<queue.length&&i<10000;i++){
        const item=queue[i];
        if(item.dest!=null&&normalizeQuery(item.title||'')===term){
          const number=await resolveLink(pdf,item.dest);
          if(id!==searchId.current)return;
          if(number>=1&&number<=total){
            const row={page:number,bookmark:true};
            all.push(row);list([row]);find(0,all);break;
          }
        }
        if(item.items?.length)queue.push(...item.items.slice(0,10000));
      }
    }catch{/* Keep text search available in a PDF with a damaged outline. */}
    let text=false,skipped=0;
    for(let n=1;n<=total&&all.length<250;n++){
      if(id!==searchId.current)return;
      status('Buscando · '+n+' de '+total);
      try{
        const p=await pdf.getPage(n);
        if(id!==searchId.current)return;
        const {items}=await p.getTextContent();
        if(id!==searchId.current)return;
        const found=findOnPage(items,p.getViewport({scale:1}),term,250-all.length);
        text=text||found.hasText;
        const first=!all.length;
        if(found.hits.length){
          all.push(...found.hits.map(h=>({...h,page:n})));
          list([...all]);if(first)find(0,all);
        }
        if(p!==device)p.cleanup();
      }catch{skipped++;}
    }
    if(id!==searchId.current)return;
    if(all.length)status('');
    else status(skipped?'Nenhum resultado nas páginas legíveis.':text?'Nenhum resultado.':'Esta prancha não contém texto pesquisável.');
  }

  function zoom(factor,point={x:box.width/2,y:box.height/2}){
    if(!area)return;
    update(anchored(area,box,toPage(point,area),point,view.zoom*factor));
  }
  const wheelAction=useRef();
  wheelAction.current=e=>{
    if(!area)return;
    e.preventDefault();
    zoom(Math.exp(-clamp(e.deltaY,-120,120)*.0025),relative(e));
  };
  useEffect(()=>{
    const host=stage.current,listener=e=>wheelAction.current(e);
    host.addEventListener('wheel',listener,{passive:false});
    return ()=>host.removeEventListener('wheel',listener);
  },[]);

  useEffect(()=>{
    if(pickMode){clear();openSearch(false);}
  },[!!pickMode]);

  function relative(e){
    const bounds=stage.current.getBoundingClientRect();
    return {x:e.clientX-bounds.left,y:e.clientY-bounds.top};
  }
  function measureGesture(){
    const [a,b]=pointers.current.values();
    return b?{x:(a.x+b.x)/2,y:(a.y+b.y)/2,length:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}:{...a,length:1};
  }
  function begin(allowTap){
    const start=measureGesture();
    gesture.current={start,area,anchor:toPage(start,area),allowTap};
  }
  function down(e){
    if(!area||state||problem||e.button!==0||e.target.closest('[data-mark]'))return;
    stage.current.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId,relative(e));begin(pointers.current.size===1);
  }
  function move(e){
    if(!pointers.current.has(e.pointerId)||!gesture.current)return;
    pointers.current.set(e.pointerId,relative(e));
    const g=gesture.current,now=measureGesture();
    if(g.allowTap&&Math.hypot(g.start.x-now.x,g.start.y-now.y)<5)return;
    g.allowTap=false;lastTap.current=null;
    update(anchored(g.area,box,g.anchor,now,g.area.zoom*now.length/g.start.length));
  }
  function up(e){
    if(!pointers.current.delete(e.pointerId))return;
    if(pointers.current.size){if(area)begin(false);return;}
    const g=gesture.current;gesture.current=null;
    if(!g?.allowTap||!area||e.type!=='pointerup')return;
    const point=relative(e),{x,y}=toPage(point,area);
    if(x<0||x>1||y<0||y>1)return;
    if(pickMode){onPick?.({x,y,page:num});return;}
    const link=links.find(l=>x>=l.x&&x<=l.x+l.w&&y>=l.y&&y<=l.y+l.h);
    if(link){follow(link);return;}
    const prev=lastTap.current;
    if(prev&&e.timeStamp-prev.at<350&&Math.hypot(point.x-prev.x,point.y-prev.y)<24){
      lastTap.current=null;
      if(view.zoom>=2.4)update({...home,rotation:view.rotation});else zoom(2.5,point);
    }else lastTap.current={...point,at:e.timeStamp};
  }
  function keyboard(e){
    if(e.target!==stage.current||!area)return;
    if(e.key==='+'||e.key==='=')zoom(1.5);
    else if(e.key==='-')zoom(1/1.5);
    else if(e.key==='0')update(home);
    else if(e.key==='PageDown')change(num+1);
    else if(e.key==='PageUp')change(num-1);
    else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      const dx=e.key==='ArrowLeft'?-70:e.key==='ArrowRight'?70:0,dy=e.key==='ArrowUp'?-70:e.key==='ArrowDown'?70:0;
      update({...view,...toPage({x:box.width/2+dx,y:box.height/2+dy},area)});
    }else return;
    e.preventDefault();
  }
  const props=area&&{width:area.width,height:area.height,zoom:view.zoom,rotation:view.rotation,page:num};
  return <div className="shr">
    <div className="shr-bar">
      <div className="shr-group">
        {!!returnTo.length&&<Button label="Voltar à página anterior" icon={ArrowLeft} disabled={!!pickMode} onClick={()=>{change(returnTo.at(-1),false);remember(old=>old.slice(0,-1));}}/>}
        <Button label="Página anterior" icon={ChevronLeft} disabled={!!pickMode||num<=1} onClick={()=>change(num-1)}/>
        <input aria-label="Página do PDF" inputMode="numeric" autoComplete="off" value={editPage??num}
          disabled={!!pickMode||!total} onFocus={e=>e.target.select()} onChange={e=>edit(e.target.value.replace(/[^0-9]/g,'').slice(0,6))}
          onBlur={commit} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur();}if(e.key==='Escape')edit(null);}}/>
        <span>de {total||'—'}</span>
        <Button label="Próxima página" icon={ChevronRight} disabled={!!pickMode||num>=total} onClick={()=>change(num+1)}/>
      </div>
      <div className="shr-group">
        <Button label="Reduzir zoom" icon={Minus} disabled={!area||view.zoom<=1} onClick={()=>zoom(1/1.5)}/>
        <button type="button" title="Ajustar à tela" disabled={!area} className="shr-fit" onClick={()=>update({...home,rotation:view.rotation})}>
          <Scan size={17}/>{Math.round(view.zoom*100)}%
        </button>
        <Button label="Ampliar PDF" icon={Plus} disabled={!area||view.zoom>=64} onClick={()=>zoom(1.5)}/>
        <Button label="Girar página" icon={RotateCw} disabled={!area} onClick={()=>update({...view,rotation:(view.rotation+90)%360})}/>
        <Button label="Buscar no PDF" icon={Search} aria-pressed={search} disabled={!!pickMode||!total} onClick={()=>{clear();openSearch(!search);}}/>
      </div>
    </div>
    {search&&!pickMode&&<form className="shr-search" onSubmit={runSearch}>
      <input aria-label="Texto a buscar" autoFocus placeholder="Buscar texto no PDF" value={query} maxLength={150} onChange={e=>{clear();input(e.target.value);}}/>
      <button type="submit" disabled={!query.trim()}>Buscar</button>
      {!!results.length&&<>
        <span>{selected+1} / {results.length}{results.length===250?'+':''}</span>
        <Button label="Resultado anterior" icon={ChevronLeft} onClick={()=>find(selected-1)}/>
        <Button label="Próximo resultado" icon={ChevronRight} onClick={()=>find(selected+1)}/>
      </>}
      <Button label="Fechar busca" icon={X} onClick={()=>{clear();openSearch(false);}}/>
      {reading&&<small role="status">{reading}</small>}
    </form>}
    <div ref={stage} className={'shr-stage'+(pickMode?' shr-picking':'')} tabIndex={0} aria-label="Prancha PDF" role="region"
      onKeyDown={keyboard} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <div className="shr-page" style={area?{left:area.x+(area.outerWidth-area.width)/2,top:area.y+(area.outerHeight-area.height)/2,
        width:area.width,height:area.height,transform:'rotate('+view.rotation+'deg)'}:{display:'none'}}>
        <div className="shr-pixels" ref={back}/><div className="shr-pixels" ref={sharp}/>
        {area&&<>
          {!pickMode&&links.map((link,i)=><button type="button" className="shr-link" aria-label={'Abrir link interno '+(i+1)} key={i}
            onClick={e=>{if(!e.detail)follow(link);}} style={{left:percent(link.x),top:percent(link.y),width:percent(link.w),height:percent(link.h)}}/>)}
          {!hit?.bookmark&&hit?.page===num&&<span className="shr-hit" style={{left:percent(hit.x-hit.width/2),top:percent(hit.y-hit.height/2),width:percent(hit.width),height:percent(hit.height)}}/>}
          {overlay&&<svg className="shr-overlay" viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">
            {typeof overlay==='function'?overlay(props):overlay}
          </svg>}
          {marks.filter(p=>valid(p)&&(!p.page||p.page===num)).map((p,i)=><button key={p.id??i} type="button" data-mark=""
            aria-label={p.label||'Anotação '+(i+1)} title={p.label} className="shr-mark"
            onClick={()=>onMark?.(p)} style={{left:percent(p.x),top:percent(p.y),transform:'translate(-50%,-50%) rotate(-'+view.rotation+'deg)',
              '--shr-color':p.color||'#006955'}}>{p.label||String(i+1)}</button>)}
        </>}
      </div>
      {problem?<div role="alert" className="shr-warning"><FileWarning size={20}/>{problem}</div>:
        (state||detail)&&<div role="status" className="shr-status">{(state||detail).endsWith('…')&&<Loader2 size={15}/>}{state||detail}</div>}
    </div>
  </div>;
}

export default function SheetReader(props){
  return <Reader key={props.fileKey} {...props}/>;
}
