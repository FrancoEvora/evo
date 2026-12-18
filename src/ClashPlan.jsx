import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {Focus,Maximize2,Minus,Plus} from 'lucide-react';
import {serviceDiscipline} from './drawingSources.js';
import {status,meters} from './projectClashReview.js';

const palette=['#60e3d2','#ffc168'];
const markers={risk:'#ff6b65',plan:'#abd4f5',gap:'#93dc93'};
function bounds(items){
  let x=Infinity,y=Infinity,r=-Infinity,b=-Infinity;
  for(const list of items)for(const item of list)for(const [u,v] of item.points){
    x=Math.min(x,u);y=Math.min(y,v);r=Math.max(r,u);b=Math.max(b,v);
  }
  return Number.isFinite(x)?{x:(x+r)/2,y:(y+b)/2,w:r-x,h:b-y}:{x:0,y:0,w:1,h:1};
}

export default function ClashPlan({items,sources,hits,active,choose,metersPerUnit}){
  const ref=useRef(),drag=useRef();
  const [[w,h],resize]=useState([0,0]);
  const [pan,move]=useState(null);
  const box=useMemo(()=>bounds(items),[items]);
  useLayoutEffect(()=>{
    const node=ref.current;
    const observer=new ResizeObserver(()=>resize([node.clientWidth,node.clientHeight]));
    observer.observe(node);
    return ()=>observer.disconnect();
  },[]);
  const scale=Math.min((w-70)/Math.max(box.w,.01),(h-68)/Math.max(box.h,.01));
  const fit={x:box.x,y:box.y,s:Math.max(.00001,scale)};
  const {x,y,s}=pan||fit;
  const pixel=([a,b])=>[(a-x)*s+w/2,(b-y)*s+h/2];
  const zoom=k=>move({x,y,s:Math.max(fit.s/2,Math.min(1024*fit.s,s*k))});
  const focus=()=>{
    if(!active)return;
    const [u,v]=active.point;
    const distance=Math.hypot(active.pointA[0]-active.pointB[0],active.pointA[1]-active.pointB[1]);
    const span=Math.max(distance*1.8,metersPerUnit?40/metersPerUnit:Math.max(box.w,box.h)/8,.01);
    move({x:u,y:v,s:Math.max(fit.s,Math.min(1024*fit.s,Math.min(w-80,h-50)/span))});
  };
  // On selecting a new crossing, follow its location when zoomed in.
  useLayoutEffect(()=>{
    if(active)move(prev=>prev&&{...prev,x:active.point[0],y:active.point[1]});
  },[active]);
  useLayoutEffect(()=>{
    if(w<1||h<1)return;
    const node=ref.current,r=Math.min(2,window.devicePixelRatio||1);
    node.width=Math.round(w*r);node.height=Math.round(h*r);
    const ctx=node.getContext('2d');
    ctx.scale(r,r);ctx.lineJoin='round';ctx.lineCap='round';
    function paint(list,i,picked=false){
      ctx.lineWidth=picked?3.5:1.4;
      ctx.globalAlpha=picked?1:(active ? .47 : .88);
      ctx.strokeStyle=ctx.fillStyle=palette[i];
      ctx.beginPath();
      for(const item of list){
        for(let j=0;j<item.points.length;j++){
          const [u,v]=pixel(item.points[j]);
          if(item.points.length===1){ctx.moveTo(u+3,v);ctx.arc(u,v,picked?5:3,0,2*Math.PI);}
          else if(!j)ctx.moveTo(u,v);
          else ctx.lineTo(u,v);
        }
        if(item.closed)ctx.closePath();
      }
      ctx.stroke();
    }
    items.forEach((list,i)=>paint(list,i));
    if(active){
      paint([active.a],0,true);paint([active.b],1,true);
      if(active.kind==='near'){
        ctx.lineWidth=1.8;ctx.strokeStyle='#fff';ctx.setLineDash([4,3]);
        ctx.beginPath();ctx.moveTo(...pixel(active.pointA));ctx.lineTo(...pixel(active.pointB));ctx.stroke();ctx.setLineDash([]);
      }
    }
    ctx.globalAlpha=1;
    function mark(hit,picked){
      const [u,v]=pixel(hit.point);
      if(u< -20||u>w+20||v< -20||v>h+20)return;
      if(picked){
        ctx.beginPath();ctx.arc(u,v,14,0,2*Math.PI);ctx.fillStyle='#ff896653';ctx.fill();
        ctx.strokeStyle='#fff';ctx.lineWidth=2;ctx.stroke();
      }
      ctx.beginPath();ctx.arc(u,v,picked?6:4,0,2*Math.PI);
      ctx.fillStyle=markers[status(hit)];ctx.fill();ctx.lineWidth=2;ctx.strokeStyle='#102634';ctx.stroke();
    }
    for(const hit of hits)if(hit!==active)mark(hit,false);
    if(active)mark(active,true);
    if(metersPerUnit){
      const desired=70*metersPerUnit/s,power=10**Math.floor(Math.log10(desired));
      const len=power*([5,2,1].find(v=>v*power<=desired)||1);
      const width=len*s/metersPerUnit;
      ctx.fillStyle='#102634d9';ctx.fillRect(6,h-48,90,42);
      ctx.font='600 12px Inter,sans-serif';ctx.fillStyle='#d8e8ed';ctx.fillText(meters(len),15,h-27);
      ctx.strokeStyle=ctx.fillStyle;ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(15,h-19);
      ctx.lineTo(15,h-14);ctx.lineTo(15+width,h-14);ctx.lineTo(15+width,h-19);ctx.stroke();
    }
  },[x,y,s,w,h,items,hits,active,metersPerUnit]);
  function pointer(e,end){
    const g=drag.current;
    if(!g||g.id!==e.pointerId)return;
    const dx=e.clientX-g.a,dy=e.clientY-g.b;
    if(Math.hypot(dx,dy)>5)g.moved=true;
    if(g.moved)move({x:g.x-dx/s,y:g.y-dy/s,s});
    else if(end){
      const rect=ref.current.getBoundingClientRect();
      let near=null,limit=23;
      for(const hit of hits){
        const [u,v]=pixel(hit.point),dist=Math.hypot(e.clientX-rect.left-u,e.clientY-rect.top-v);
        if(dist<limit){limit=dist;near=hit;}
      }
      if(near){
        // Multiple structures can legitimately occupy one coordinate.
        const [px,py]=pixel(near.point);
        const group=hits.filter(hit=>{
          const [u,v]=pixel(hit.point);
          return Math.hypot(px-u,py-v)<1;
        });
        choose(group[(group.indexOf(active)+1)%group.length]);
      }
    }
    if(end)drag.current=null;
  }
  return <div className="pc-map">
    <div className="pc-legend">{sources.map((source,i)=><span key={source.fileId} title={source.name}>
      <i style={{background:palette[i]}}/>{i?'B':'A'} · {serviceDiscipline(source.discipline)||source.name}
    </span>)}</div>
    <canvas ref={ref} role="img" aria-label="Comparação dos projetos em planta. Toque em um ponto ou selecione na lista."
      onPointerDown={e=>{
        if(!e.isPrimary||e.button!==0)return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current={x,y,id:e.pointerId,a:e.clientX,b:e.clientY};
      }} onPointerMove={e=>pointer(e,false)} onPointerUp={e=>pointer(e,true)} onPointerCancel={()=>{drag.current=null;}}/>
    <div className="pc-tools">
      <button title="Ampliar" aria-label="Ampliar" onClick={()=>zoom(2)}><Plus size={18}/></button>
      <button title="Reduzir" aria-label="Reduzir" onClick={()=>zoom(.5)}><Minus size={18}/></button>
      <button title="Ampliar seleção" aria-label="Ampliar seleção" disabled={!active} onClick={focus}><Focus size={18}/></button>
      <button title="Enquadrar projetos" aria-label="Enquadrar projetos" onClick={()=>move(null)}><Maximize2 size={17}/></button>
    </div>
  </div>;
}
