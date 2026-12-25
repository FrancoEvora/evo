import {gradeText} from './hydraulics.js';

// Clip in screen space, preserving the vertex order even when both ends
// are outside the viewport. Vision has already clipped the camera plane.
function segment([[x,y],[u,v]],w,h){
 const dx=u-x,dy=v-y,length=Math.hypot(dx,dy);
 if(!(length>0)||!Number.isFinite(length))return;
 let lo=0,hi=1;
 for(const [p,d,max] of [[x,dx,w],[y,dy,h]]){
   if(!d){if(p<0||p>max)return;continue;}
   const a=-p/d,b=(max-p)/d;
   lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
   if(lo>=hi)return;
 }
 return {x:x+dx*lo,y:y+dy*lo,dx:dx/length,dy:dy/length,len:(hi-lo)*length};
}

function arrow(x,y,dx,dy,length,both=false){
 const step=(a,b=0)=>[x+(a*dx-b*dy)*length,y+(a*dy+b*dx)*length];
 return [step(-1),step(1),step(.34,-.6),step(1),step(.34,.6),
    ...(both?[step(1),step(-1),step(-.34,.6),step(-1),step(-.34,-.6)]:[])];
}

// The large arrow sits ON the path. The smaller arrow shares a badge with
// the grade. A pressure main can legitimately have opposing directions.
export function flowMarks(objects,width,height,unit=1,occupied=[],focusId,limit=32){
 const marks=[],candidates=[];
 for(const {item,lines} of objects){
   const info=item.hydraulic;
   if(!info)continue;
   const priority=item.id===focusId;
   const flow=info.bidirectional?1:info.flow;
   const unknown=!flow&&!info.fall&&info.grade==null;
   if(unknown&&!priority&&!info.conflict)continue;
   const parts=[];
   let total=0;
   for(const line of lines){
     const p=segment(line,width,height);
     if(p){parts.push(p);total+=p.len;}
   }
   if(total<(priority?23:42)*unit)continue;
   candidates.push({item,parts,total,priority,flow});
 }
 const free=([x,y,r,b])=>x>1&&y>1&&r<width-1&&b<height-1&&
    !occupied.some(([l,t,u,v])=>x<=u&&r>=l&&y<=v&&b>=t);
 // Keep a percentage off an adjacent main in tightly spaced parallel runs.
 // In that case an in-line badge is clearer than the usual offset badge.
 function crossesOther(item,[l,t,r,b]){
   for(const c of candidates){
     if(c.item===item)continue;
     for(const {x,y,dx,dy,len} of c.parts){
       if(Math.max(x,x+len*dx)<l||Math.min(x,x+len*dx)>r||
          Math.max(y,y+len*dy)<t||Math.min(y,y+len*dy)>b)continue;
       if(Math.abs(dx*(t+b-2*y)-dy*(l+r-2*x))<=Math.abs(dx)*(b-t)+Math.abs(dy)*(r-l))return true;
     }
   }
   return false;
 }
 function place({item,parts,total,priority,flow},target){
   let p;
   for(const part of parts){
     if(target<=part.len){p=part;break;}
     target-=part.len;
   }
   if(!p)return;
   const {dx,dy}=p,x=p.x+dx*target,y=p.y+dy*target;
   const info=item.hydraulic;
   const bounds=(x,y,w,h)=>[x-w*unit,y-h*unit,x+w*unit,y+h*unit];
   const onLine=bounds(x,y,12,12);
   if(!free(onLine))return;
   const shaft=flow&&arrow(x,y,flow*dx,flow*dy,9*unit,info.bidirectional);
   let badge;
   if(priority||total>=62*unit||!shaft){
     const text=info.conflict?'Conferir':info.grade!=null?gradeText(info.grade):info.fall?'Queda':!flow?'Sem dados':'';
     if(text){
       const inset=info.fall?16:0,w=text.length*7+12+inset;
       // Near-horizontal pipes get a badge above/below, steep ones beside.
       const vertical=Math.abs(dy)>.68;
       const offsets=vertical?[[1,0],[-1,0],[0,1],[0,-1]]:[[0,-1],[0,1],[1,0],[-1,0]];
       for(const [a,b] of offsets){
         const cx=x+a*(w/2+13)*unit,cy=y+b*24*unit;
         const box=bounds(cx,cy,w/2+2,11);
         if(!free(box)||crossesOther(item,box))continue;
         badge={x:cx,y:cy,width:w*unit,text,tx:cx+inset*unit/2,
           fall:info.fall&&arrow(cx-(w/2-12)*unit,cy,dx*info.fall,dy*info.fall,6*unit)};
         occupied.push(box);break;
       }
     }
   }
   if(!shaft&&!badge)return;
   occupied.push(onLine);
   marks.push({item,shaft,badge,x,y});
   return true;
 }
 candidates.sort((a,b)=>Number(b.priority)-Number(a.priority)||b.total-a.total);
 for(const c of candidates){
   const n=Math.min(6,Math.max(1,Math.floor(c.total/(245*unit))));
   for(let i=0;i<n;i++){
     for(const t of [.5,.72,.28,.84,.16])if(place(c,c.total*(i+t)/n))break;
     if(marks.length>=limit)return marks;
   }
 }
 return marks;
}

export function paintFlowMarks(ctx,frame,unit,occupied,focus){
 const marks=flowMarks(frame.objects,frame.width,frame.height,unit,occupied,focus?.item?.id,14);
 if(!marks.length)return;
 ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold '+(11*unit)+'px system-ui';
 function stroke(path,color,size){
   ctx.beginPath();ctx.moveTo(...path[0]);
   for(let j=1;j<path.length;j++)ctx.lineTo(...path[j]);
   ctx.strokeStyle=color;ctx.lineWidth=size*unit;ctx.stroke();
 }
 for(const {shaft,badge,item} of marks){
   if(shaft){stroke(shaft,'#092233',6);stroke(shaft,'#fff',3);}
   if(badge){
     const {x,y,width,fall,tx,text}=badge;
     ctx.fillStyle='rgba(6,24,37,.93)';ctx.fillRect(x-width/2,y-10*unit,width,20*unit);
     ctx.fillStyle=item.color;ctx.fillRect(x-width/2,y-10*unit,2*unit,20*unit);
     if(fall)stroke(fall,'#ffcc75',2);
     ctx.fillStyle=item.hydraulic.conflict?'#ffcc75':'white';ctx.fillText(text,tx,y);
   }
 }
 ctx.restore();
}
