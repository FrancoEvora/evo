// Ground-space clipping before perspective division. This lets a pipe that
// crosses the camera plane be drawn without connecting it across the sky.
export function preparePaths(layers){
  return layers.map(item=>{
    const bounds=[Infinity,Infinity,-Infinity,-Infinity];
    for(const [x,y] of item.points){
      if(x<bounds[0])bounds[0]=x;
      if(y<bounds[1])bounds[1]=y;
      if(x>bounds[2])bounds[2]=x;
      if(y>bounds[3])bounds[3]=y;
    }
    return {...item,bounds};
  });
}

export function planView(paths,width,height){
  let left=Infinity,bottom=Infinity,right=-Infinity,top=-Infinity;
  for(const {bounds:[a,b,c,d]} of paths){
    left=Math.min(left,a);bottom=Math.min(bottom,b);right=Math.max(right,c);top=Math.max(top,d);
  }
  if(!Number.isFinite(left))return null;
  const scale=.86*Math.min(width/Math.max(1,right-left),height/Math.max(1,top-bottom));
  return [scale,0,width/2-scale*(left+right)/2,0,-scale,height/2+scale*(bottom+top)/2,0,0,1];
}

export function hullPlanes(hull,margin=0){
  const [x,y]=hull.reduce(([a,b],[e,n])=>[a+e/hull.length,b+n/hull.length],[0,0]);
  const planes=[];
  for(const [i,[ax,ay]] of hull.entries()){
    const [bx,by]=hull[(i+1)%hull.length],dx=bx-ax,dy=by-ay;
    if(!dx&&!dy)continue;
    const factor=Math.sign(dx*(y-ay)-dy*(x-ax))/Math.hypot(dx,dy);
    planes.push([-dy*factor,dx*factor,(dy*ax-dx*ay)*factor+margin]);
  }
  return planes;
}

export function cameraPlanes(h,width,height,range){
  const [a,b,c,d,e,f,g,k,l]=h;
  const planes=[[g,k,l-(range?.fix ? 0.15 : 1e-4)],[a,b,c],[d,e,f],
    [width*g-a,width*k-b,width*l-c],[height*g-d,height*k-e,height*l-f]];
  if(range?.hull)planes.push(...hullPlanes(range.hull,range.margin||0));
  if(range?.fix){
    const {easting,northing}=range.fix;
    for(let i=0;i<16;i++){
      const x=Math.cos(Math.PI*i/8),y=Math.sin(Math.PI*i/8);
      planes.push([x,y,range.radius*Math.cos(Math.PI/16)-x*easting-y*northing]);
    }
  }
  return planes;
}

export function groundPoint(h,[u,v],planes=[]){
  const a=h[0]-u*h[6],b=h[1]-u*h[7],c=u*h[8]-h[2];
  const d=h[3]-v*h[6],e=h[4]-v*h[7],f=v*h[8]-h[5];
  const det=a*e-b*d;
  if(!Number.isFinite(det)||Math.abs(det)<1e-13)return null;
  const x=(c*e-b*f)/det,y=(a*f-c*d)/det;
  if(!Number.isFinite(x+y)||h[6]*x+h[7]*y+h[8]<=0)return null;
  return contains([x,y],planes)?[x,y]:null;
}

// Round both endpoint distances consistently. Otherwise cancellation at UTM
// magnitudes can erase an edge that lies exactly on the control boundary.
const tolerance=1e-6;
const snap=d=>Math.abs(d)<=tolerance?0:d;
export function clipLine([x,y],[x1,y1],planes){
  let lo=0,hi=1;
  const dx=x1-x,dy=y1-y;
  if(!dx&&!dy)return null;
  for(const [a,b,c] of planes){
    const s=snap(a*x+b*y+c),t=snap(a*x1+b*y1+c);
    if(s<0&&t<0)return null;
    if(s<0)lo=Math.max(lo,s/(s-t));
    else if(t<0)hi=Math.min(hi,s/(s-t));
    if(lo>hi)return null;
  }
  return [[x+dx*lo,y+dy*lo],[x+dx*hi,y+dy*hi]];
}

const contains=([x,y],planes)=>planes.every(([p,q,r])=>p*x+q*y+r>=-tolerance);
function outside([left,bottom,right,top],planes){
  for(const [a,b,c] of planes)
    if(a*(a>0?right:left)+b*(b>0?top:bottom)+c < -tolerance)return true;
  return false;
}
function pixel(h,[x,y]){
  const w=h[6]*x+h[7]*y+h[8];
  return [(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w];
}

export function projectFrame(paths,h,width,height,range){
  const planes=cameraPlanes(h,width,height,range),objects=[];
  for(const item of paths){
    if(outside(item.bounds,planes))continue;
    const {points,closed}=item,lines=[];
    let point;
    if(points.length===1&&contains(points[0],planes))point=pixel(h,points[0]);
    for(let i=closed?0:1;i<points.length;i++){
      const p=points[i?i-1:points.length-1],q=points[i];
      const segment=clipLine(p,q,planes);
      if(segment)lines.push([pixel(h,segment[0]),pixel(h,segment[1])]);
    }
    if(point||lines.length)objects.push({item,point,lines});
  }
  return {objects,h,planes,width,height};
}

function closest([x,y],[a,b],[c,d]){
  const dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
  const u=a+t*dx,v=b+t*dy;
  return [Math.hypot(u-x,v-y),[u,v]];
}

export function inspectPoint(frame,tap){
  const {h,planes,objects}=frame;
  const ground=groundPoint(h,tap,planes);
  if(!ground)return null;
  let dist=Infinity,selected;
  for(const object of objects){
    const check=(p,q)=>{
      const [px]=closest(tap,p,q);
      if(px<dist){dist=px;selected=object.item;}
    };
    if(object.point)check(object.point,object.point);
    else for(const line of object.lines)check(...line);
  }
  if(!selected)return {ground};
  const {points,closed}=selected;
  if(points.length===1){
    const [offset,nearest]=closest(ground,points[0],points[0]);
    return {ground,item:selected,offset,nearest,px:dist};
  }
  // Measure in ground space but only against the visible part of the item.
  // Hidden branches of the same polyline can be closer behind the camera.
  let offset=Infinity,nearest;
  for(let i=closed?0:1;i<points.length;i++){
    const segment=clipLine(points[i?i-1:points.length-1],points[i],planes);
    if(!segment)continue;
    const [value,pt]=closest(ground,...segment);
    if(value<offset){offset=value;nearest=pt;}
  }
  return {ground,item:selected,offset,nearest,px:dist};
}

function tag(ctx,[u,v],name,color,unit,width,height,occupied){
  const text=name.length>35?name.slice(0,33)+'…':name;
  const w=ctx.measureText(text).width+15*unit,h=23*unit;
  const x=Math.min(width-w-3,Math.max(3,u-w/2)),y=Math.min(height-h-2,Math.max(2,v-h-7*unit));
  if(w>width||occupied.some(([l,t,r,b])=>x<=r&&x+w>=l&&y<=b&&y+h>=t))return;
  occupied.push([x-4,y-3,x+w+4,y+h+3]);
  ctx.fillStyle='rgba(6,21,32,.88)';ctx.fillRect(x,y,w,h);
  ctx.fillStyle=color;ctx.fillRect(x,y,3*unit,h);
  ctx.fillStyle='white';ctx.fillText(text,x+8*unit,y+h/2);
}

// Canvas coordinates are always raw image pixels. Unit only affects styling.
export function paintFrame(ctx,frame,{unit=1,opacity=1,labels=true,focus=null,pairs=[],active=null,hull}={}){
  const {objects,width,height,h}=frame;
  ctx.save();ctx.clearRect(0,0,width,height);
  ctx.lineJoin='round';ctx.lineCap='round';ctx.globalAlpha=opacity;
  const tags=[];
  for(const {item,lines,point} of objects){
    const chosen=focus?.item?.id===item.id;
    const sw=(chosen?4:item.kind==='lots'?1.5:2.5)*unit;
    ctx.beginPath();
    if(point)ctx.arc(...point,5*unit,0,2*Math.PI);
    let length=0,anchor=point;
    for(const [[a,b],[c,d]] of lines){
      ctx.moveTo(a,b);ctx.lineTo(c,d);
      const len=Math.hypot(a-c,b-d);
      if(len>length){anchor=[(a+c)/2,(b+d)/2];length=len;}
    }
    if(point){ctx.fillStyle=item.color;ctx.fill();}
    ctx.lineWidth=sw+2*unit;ctx.strokeStyle='rgba(3,15,25,.7)';ctx.stroke();
    ctx.lineWidth=sw;ctx.strokeStyle=chosen?'#ffffff':item.color;
    if(item.dash)ctx.setLineDash([7*unit,5*unit]);
    ctx.stroke();ctx.setLineDash([]);
    if(labels&&anchor&&(chosen||length>62*unit||point))tags.push({anchor,item,weight:chosen?Infinity:length});
  }
  ctx.globalAlpha=1;
  ctx.font='600 '+(12*unit)+'px system-ui';ctx.textBaseline='middle';
  const occupied=[];
  for(const {anchor,item} of tags.sort((a,b)=>b.weight-a.weight).slice(0,60)){
    tag(ctx,anchor,item.status?item.label+' · '+item.status:item.label,item.color,unit,width,height,occupied);
    if(occupied.length>=7)break;
  }
  if(hull&&h){
    ctx.beginPath();
    for(const [i,p] of hull.entries()){
      const edge=clipLine(p,hull[(i+1)%hull.length],frame.planes);
      if(!edge)continue;
      ctx.moveTo(...pixel(h,edge[0]));ctx.lineTo(...pixel(h,edge[1]));
    }
    ctx.strokeStyle='#ffffff';ctx.lineWidth=1.3*unit;
    ctx.setLineDash([5*unit,5*unit]);ctx.stroke();ctx.setLineDash([]);
  }
  if(focus&&h&&contains(focus.ground,frame.planes)){
    const [u,v]=pixel(h,focus.ground);
    if(focus.nearest&&contains(focus.nearest,frame.planes)){
      ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(...pixel(h,focus.nearest));
      ctx.strokeStyle='#feae41';ctx.lineWidth=3*unit;ctx.stroke();
    }
    ctx.beginPath();ctx.arc(u,v,8*unit,0,2*Math.PI);
    ctx.lineWidth=3*unit;ctx.strokeStyle='#fff';ctx.stroke();
    ctx.fillStyle='#d85227';ctx.fill();
  }
  for(const [i,p] of pairs.entries()){
    const color=p.check?'#ffd568':'#4cffd2';
    ctx.beginPath();ctx.arc(p.x,p.y,9*unit,0,Math.PI*2);
    ctx.fillStyle='#082d37aa';ctx.fill();ctx.strokeStyle=color;ctx.lineWidth=(active===p.id?3:1.5)*unit;ctx.stroke();
    ctx.beginPath();ctx.moveTo(p.x-unit*13,p.y);ctx.lineTo(p.x+unit*13,p.y);ctx.moveTo(p.x,p.y-unit*13);ctx.lineTo(p.x,p.y+unit*13);ctx.lineWidth=unit;ctx.stroke();
    tag(ctx,[p.x,p.y-6*unit],(i+1)+' · '+p.name,color,unit,width,height,[]);
  }
  ctx.restore();
}
