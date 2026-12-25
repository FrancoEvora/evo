import {paintFlowMarks} from './flowMarks.js';
import {tubeSurface,drawTube} from './visionCylinder.js';
import {networkKinds} from './networks.js';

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
    // Keep the circular constraint separate from the linear ones. Using an
    // inscribed polygon here hid drawings near the requested radius.
    planes.disk={easting,northing,radius:range.radius};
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
  if(planes.disk){
    // Closest point of the line to the GPS fix and half the chord, both
    // expressed as fractions of the original segment. Work in local metres.
    const {easting,northing,radius}=planes.disk;
    const ex=easting-x,ey=northing-y,len2=dx*dx+dy*dy;
    const half2=radius*radius-(dx*ey-dy*ex)**2/len2;
    if(half2 < -tolerance)return null;
    const mid=(dx*ex+dy*ey)/len2,span=Math.sqrt(Math.max(0,half2)/len2);
    lo=Math.max(lo,mid-span);hi=Math.min(hi,mid+span);
    if(lo>hi)return null;
  }
  return [[x+dx*lo,y+dy*lo],[x+dx*hi,y+dy*hi]];
}

const contains=([x,y],planes)=>planes.every(([p,q,r])=>p*x+q*y+r>=-tolerance)&&
  (!planes.disk||Math.hypot(x-planes.disk.easting,y-planes.disk.northing)<=planes.disk.radius+tolerance);
function outside([left,bottom,right,top],planes){
  if(planes.disk){
    const {easting,northing,radius}=planes.disk;
    const dx=Math.max(0,left-easting,easting-right),dy=Math.max(0,bottom-northing,northing-top);
    if(dx*dx+dy*dy>(radius+tolerance)**2)return true;
  }
  for(const [a,b,c] of planes)
    if(a*(a>0?right:left)+b*(b>0?top:bottom)+c < -tolerance)return true;
  return false;
}
function pixel(h,[x,y]){
  const w=h[6]*x+h[7]*y+h[8];
  return [(h[0]*x+h[1]*y+h[2])/w,(h[3]*x+h[4]*y+h[5])/w];
}

function insideRing([x,y],points){
  let inside=false;
  for(let i=0,j=points.length-1;i<points.length;j=i++){
    const [ax,ay]=points[i],[bx,by]=points[j];
    if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)inside=!inside;
  }
  return inside;
}

// If the camera is entirely inside a road or lot, its true boundaries may
// all be outside the view. Tint only the ground in range, never the sky.
// Arc tessellation affects the tint alone, not clipping or measurements.
function groundCover(h,planes,range){
  let region=range?.hull;
  if(planes.disk){
    const {easting,northing,radius}=planes.disk;
    region=Array.from({length:96},(_,i)=>{
      const a=i*Math.PI/48;
      return [easting+radius*Math.cos(a),northing+radius*Math.sin(a)];
    });
  }
  if(!region?.length)return null;
  // Stay within the surveyed hull even if extrapolated edges are enabled.
  for(const [a,b,c] of planes.slice(0,5)){
    const clipped=[];
    let p=region.at(-1),s=snap(a*p[0]+b*p[1]+c);
    for(const q of region){
      const t=snap(a*q[0]+b*q[1]+c);
      if((s<0)!==(t<0)){
        const k=s/(s-t);
        clipped.push([p[0]+k*(q[0]-p[0]),p[1]+k*(q[1]-p[1])]);
      }
      if(t>=0)clipped.push(q);
      p=q;s=t;
    }
    if(clipped.length<3)return null;
    region=clipped;
  }
  // Place the label at the area centroid in the image, not on its horizon.
  const pixels=region.map(p=>pixel(h,p));
  let area=0,u=0,v=0;
  for(let i=0,j=pixels.length-1;i<pixels.length;j=i++){
    const [x,y]=pixels[j],[xx,yy]=pixels[i];
    const d=x*yy-xx*y;
    area+=d;u+=(x+xx)*d;v+=(y+yy)*d;
  }
  if(Math.abs(area)<2)return null;
  const anchor=[u/(3*area),v/(3*area)],ground=groundPoint(h,anchor,planes);
  return ground?{ground,anchor,pixels}:null;
}

export function projectFrame(paths,h,width,height,range){
  const planes=cameraPlanes(h,width,height,range),objects=[];
  let cover,surfaceBudget=256;
  for(const item of paths){
    if(outside(item.bounds,planes))continue;
    const {points,closed}=item,lines=[];
    const metric=range?.fix&&Number.isFinite(range.eyeHeight)&&!closed&&networkKinds.has(item.kind)&&
      Number.isFinite(item.diameterMeters)&&item.diameterMeters>0;
    let point,surfaces;
    if(points.length===1&&contains(points[0],planes))point=pixel(h,points[0]);
    for(let i=closed?0:1;i<points.length;i++){
      const p=points[i?i-1:points.length-1],q=points[i];
      const segment=clipLine(p,q,planes);
      if(!segment)continue;
      const line=[pixel(h,segment[0]),pixel(h,segment[1])];
      if(metric&&surfaceBudget>0){
        const surface=tubeSurface(h,range,item.diameterMeters,segment,line,width,height);
        if(surface){
          surfaces??=[];
          surfaces[lines.length]=surface;
          surfaceBudget--;
        }
      }
      lines.push(line);
    }
    if(point||lines.length)objects.push({item,point,lines,surfaces});
    else if(closed&&points.length>=3&&range){
      // With no edge crossing the convex viewing region, one interior
      // point suffices. Compute the region only once, on demand.
      if(cover===undefined)cover=groundCover(h,planes,range);
      if(cover&&insideRing(cover.ground,points))objects.push({item,cover,lines});
    }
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
  let dist=Infinity,selected,surfaceItem,surfaceDistance=Infinity;
  for(const object of objects){
    const check=(p,q,surface)=>{
      const [px]=closest(tap,p,q);
      if(surface&&px<surfaceDistance&&insideRing(tap,surface)){
        surfaceDistance=px;surfaceItem=object.item;
      }
      if(px<dist||(object.item.pointTarget||object.item.marker)&&px===dist){dist=px;selected=object.item;}
    };
    if(object.point)check(object.point,object.point);
    else for(const [i,[p,q]] of object.lines.entries())check(p,q,object.surfaces?.[i]);
  }
  // The full visible barrel is tappable. Keep nearby crossing axes and
  // device centres accessible, and still measure against the original axis.
  if(surfaceItem&&(selected===surfaceItem||dist>8)){selected=surfaceItem;dist=0;}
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

function tag(ctx,[u,v],name,color,unit,width,height,occupied,marker=false){
  const text=name.length>35?name.slice(0,33)+'…':name;
  const w=ctx.measureText(text).width+15*unit,h=23*unit;
  if(w>width)return;
  const x=Math.min(width-w-3,Math.max(3,u-w/2));
  const positions=marker?[v-h-12*unit,v+12*unit]:[Math.min(height-h-2,Math.max(2,v-h-7*unit))];
  const y=positions.find(y=>y>=2&&y+h<=height-2&&!occupied.some(([l,t,r,b])=>x<=r&&x+w>=l&&y<=b&&y+h>=t));
  if(y==null)return;
  occupied.push([x-4,y-3,x+w+4,y+h+3]);
  ctx.fillStyle='rgba(6,21,32,.88)';ctx.fillRect(x,y,w,h);
  ctx.fillStyle=color;ctx.fillRect(x,y,3*unit,h);
  ctx.fillStyle='white';ctx.fillText(text,x+8*unit,y+h/2);
}

// A screen-space highlight across the projected stroke. No elevation, depth,
// pipe diameter or order at a crossing can be inferred from its appearance.
function tubeLight(ctx,lines,sw,remaining){
  for(const [[x,y],[u,v]] of lines){
    if(!remaining)break;
    const dx=u-x,dy=v-y,length=Math.hypot(dx,dy);
    if(length<sw)continue;
    // Illuminate from the top left regardless of the CAD digitizing direction.
    const k=(dx>dy||dx===dy&&dx>0?1:-1)*sw/(2*length),a=-dy*k,b=dx*k;
    const shine=ctx.createLinearGradient(x-a,y-b,x+a,y+b);
    shine.addColorStop(0,'rgba(0,15,30,.39)');
    shine.addColorStop(.16,'rgba(255,255,255,0)');
    shine.addColorStop(.29,'rgba(255,255,255,.72)');
    shine.addColorStop(.44,'rgba(255,255,255,0)');
    shine.addColorStop(.62,'rgba(0,15,30,0)');
    shine.addColorStop(1,'rgba(0,15,30,.62)');
    ctx.strokeStyle=shine;
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();
    remaining--;
  }
  return remaining;
}

// Canvas coordinates are always raw image pixels. Unit only affects styling.
export function paintFrame(ctx,frame,{unit=1,opacity=1,labels=true,showDestination=true,focus=null,pairs=[],active=null,hull,tubes=false}={}){
  const {objects,width,height,h}=frame;
  ctx.save();ctx.clearRect(0,0,width,height);
  ctx.lineJoin='round';ctx.lineCap='round';ctx.globalAlpha=opacity;
  const tags=[],markers=[];
  const covered=objects.find(obj=>obj.cover);
  if(covered){
    const {cover,item}=covered;
    ctx.beginPath();
    ctx.moveTo(...cover.pixels[0]);
    for(let i=1;i<cover.pixels.length;i++)ctx.lineTo(...cover.pixels[i]);
    ctx.fillStyle=item.color;ctx.globalAlpha=.18*opacity;ctx.fill();ctx.globalAlpha=opacity;
    if(labels)tags.push({anchor:cover.anchor,item,weight:0});
  }
  const strokeUnit=unit*Math.min(1,Math.max(.68,width/(unit*650)));
  // Cap the additional work per camera frame on dense drawings. All strokes
  // are still painted and selectable even when the highlight budget runs out.
  let destination,lights=192;
  for(const {item,lines,point,cover,surfaces} of objects){
    if(cover)continue;
    if(item.pointTarget&&point){if(showDestination)destination={point,item};continue;}
    const chosen=focus?.item?.id===item.id;
    const tube=tubes&&!point&&!item.closed&&networkKinds.has(item.kind);
    const node=tubes&&point&&item.trialKind==='node';
    const sw=tube?(item.trialKind==='pipe'?12:item.trialKind==='utility'?9:item.pipe?8:6)*strokeUnit:
      (chosen||item.trialKind==='pipe'?4:item.kind==='lots'?1.5:2.5)*unit;
    if(tube&&surfaces){
      for(const surface of surfaces)if(surface)drawTube(ctx,surface,item.color,unit,chosen);
    }
    ctx.beginPath();
    if(point)ctx.arc(...point,node?6*strokeUnit:(item.marker?7:5)*unit,0,2*Math.PI);
    let length=0,anchor=point;
    const strokes=tube&&surfaces?lines.filter((_,i)=>!surfaces[i]):lines;
    for(const [[a,b],[c,d]] of strokes){ctx.moveTo(a,b);ctx.lineTo(c,d);}
    for(const [[a,b],[c,d]] of lines){
      const len=Math.hypot(a-c,b-d);
      if(len>length){anchor=[(a+c)/2,(b+d)/2];length=len;}
    }
    if(point){ctx.fillStyle=item.color;ctx.fill();}
    if(tube&&chosen){
      ctx.lineWidth=sw+6*unit;ctx.strokeStyle='white';ctx.stroke();
    }
    ctx.lineWidth=sw+(tube?2.8:2)*unit;ctx.strokeStyle=tube?'rgba(3,15,25,.87)':'rgba(3,15,25,.7)';ctx.stroke();
    ctx.lineWidth=sw;ctx.strokeStyle=chosen&&!tube?'#ffffff':item.color;
    if(item.dash)ctx.setLineDash(tube?[8*unit,sw+3*unit]:[7*unit,5*unit]);
    ctx.stroke();
    if(tube&&lights&&ctx.createLinearGradient)lights=tubeLight(ctx,strokes,sw,lights);
    if(tube&&surfaces&&item.dash){
      ctx.beginPath();
      for(const [i,[p,q]] of lines.entries())if(surfaces[i]){ctx.moveTo(...p);ctx.lineTo(...q);}
      ctx.lineWidth=1.5*unit;ctx.strokeStyle='rgba(2,20,32,.72)';
      ctx.setLineDash([7*unit,6*unit]);ctx.stroke();
    }
    ctx.setLineDash([]);
    if(node){
      ctx.beginPath();ctx.arc(...point,2.8*strokeUnit,0,2*Math.PI);
      ctx.fillStyle='#0a2333';ctx.fill();
    }
    if(labels&&anchor&&(chosen||point||!item.trialKind&&length>62*unit)){
      if(point&&item.marker){
        // Several utilities may converge near the horizon. Reserve the
        // actual device symbols before placing any of the optional labels.
        const [x,y]=point,r=9*unit;
        markers.push([x-r,y-r,x+r,y+r]);
      }
      tags.push({anchor,item,weight:chosen?Infinity:length});
    }
  }
  ctx.globalAlpha=1;
  ctx.font='600 '+(12*unit)+'px system-ui';ctx.textBaseline='middle';
  const occupied=[];
  // Keep the destination visible over dense drawings, including in captures.
  // The centre always stays on the projected coordinate; only the label moves.
  if(destination){
    const {point:[x,y],item}=destination;
    const color=item.color;
    ctx.beginPath();ctx.arc(x,y,13*unit,0,Math.PI*2);
    ctx.strokeStyle='#152832';ctx.lineWidth=6*unit;ctx.stroke();
    ctx.strokeStyle=color;ctx.lineWidth=3*unit;ctx.stroke();
    ctx.beginPath();ctx.arc(x,y,4*unit,0,Math.PI*2);
    ctx.strokeStyle='#152832';ctx.lineWidth=2*unit;ctx.stroke();
    ctx.fillStyle=color;ctx.fill();
    const name=ctx.measureText(item.label).width+16*unit>width?item.pointTarget.label:item.label;
    tag(ctx,[x,y+(y<47*unit?48:-11)*unit],name,color,unit,width,height,occupied);
  }
  occupied.push(...markers);
  for(const {anchor,item} of tags.sort((a,b)=>b.weight-a.weight).slice(0,60)){
    const name=item.trialKind==='node'?item.label.split(' · ')[0].split(' ').at(-1):
      item.trialKind==='utility'?item.label.split(' · ')[0]:item.label;
    tag(ctx,anchor,item.status?name+' · '+item.status:name,item.color,unit,width,height,occupied,item.marker);
    if(occupied.length>=7+markers.length)break;
  }
  if(tubes||labels)paintFlowMarks(ctx,frame,unit,occupied,focus);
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
