import {gpsMatrix,manualPose} from './visionPose.js';
import {cameraPlanes,clipLine} from './visionFrame.js';

// Conceptual landscape for the remote simulator only. All geometry below is
// painted under the guide layer, never added to the project or its quantities.
const radians=Math.PI/180;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));

function sky(ctx,w,h,f,horizon,heading){
  const top=ctx.createLinearGradient(0,Math.min(0,horizon-.42*f),0,horizon+1);
  top.addColorStop(0,'#75afcc');
  top.addColorStop(.67,'#c6dfe5');
  top.addColorStop(1,'#fff0ce');
  ctx.fillStyle=top;
  ctx.fillRect(0,0,w,Math.max(0,horizon+1));
  const sun=-.42-heading;
  if(Math.cos(sun)>.68){
    const u=w/2+Math.tan(sun)*f,v=horizon-.112*f;
    const glow=ctx.createRadialGradient(u,v,0,u,v,f*.31);
    glow.addColorStop(0,'#fff4cf');glow.addColorStop(.14,'#fff2cb9e');glow.addColorStop(1,'#fff5db00');
    ctx.fillStyle=glow;ctx.fillRect(0,0,w,Math.max(0,horizon));
    ctx.beginPath();ctx.arc(u,v,.017*f,0,Math.PI*2);ctx.fillStyle='#ffffef';ctx.fill();
  }
  for(let i=0;i<20;i++){
    const a=i*Math.PI/10-heading;
    if(Math.cos(a)<.62)continue;
    ctx.beginPath();
    for(let j=-5;j<=5;j++){
      const u=w/2+f*Math.tan(a+j*.018);
      const v=horizon-(.25+.125*Math.cos(i*3)+.01*Math.sin(7*j+i))*f;
      ctx.moveTo(u,v);ctx.ellipse(u,v,f*.031,f*(.025-.0035*Math.abs(j)),0,0,Math.PI*2);
    }
    ctx.fillStyle='#ffffff4a';ctx.fill();
  }
  // A continuous distant tree line fixed by azimuth, including a 360° turn.
  for(let i=0;i<3;i++){
    ctx.beginPath();
    for(let x=0;x<w+6;x+=6){
      const a=heading+Math.atan((x-w*.5)/f);
      const shape=.007*Math.sin(12*a+i)+.004*Math.cos(27*a+i*3)+.002*Math.sin(91*a+i);
      const leaf=(.003+i*.001)*Math.abs(Math.cos(a*234+i*2)*Math.sin(a*37+i));
      ctx.lineTo(x,horizon-f*(.043-.014*i+shape+leaf));
    }
    ctx.lineTo(w,horizon+1);ctx.lineTo(0,horizon+1);
    ctx.fillStyle=['#a7bbae','#819e8b','#627e67'][i];ctx.fill();
  }
  // Irregular silhouettes on the horizon instead of terrain elevations.
  for(let layer=0;layer<2;layer++){
    ctx.beginPath();
    const step=2*Math.PI/540,edge=Math.atan(w*.5/f)+.06;
    for(let n=Math.floor((heading-edge)/step);n*step<heading+edge;n++){
      const a=step*n,r=(.012+.007*Math.cos(15*a+layer)+.004*Math.sin(37*a))*f;
      const u=w/2+f*Math.tan(a-heading),v=horizon-r*.38;
      const ry=r*(.72+.22*Math.sin(193*a))*(1.6-layer*.6);
      ctx.moveTo(u+r,v);ctx.ellipse(u,v,r,ry,0,0,Math.PI*2);
    }
    ctx.fillStyle=layer?'#416957':'#58765d';ctx.fill();
  }
  const g=ctx.createLinearGradient(0,horizon,0,h);
  g.addColorStop(0,'#a9b47e');g.addColorStop(.21,'#a4a770');g.addColorStop(1,'#8e875a');
  ctx.fillStyle=g;ctx.fillRect(0,horizon,w,h-horizon);
}

// Clip an illustrative shoulder at camera depth before dividing, just like
// the guide. A curve can cross the picture more than once.
function band(ctx,matrix,segments,width,color){
  const [a,b,c,d,e,f,g,h,i]=matrix;
  function vertex(x,y){
    return [a*x+b*y+c,d*x+e*y+f,g*x+h*y+i];
  }
  ctx.beginPath();
  for(const {p,q,n,l} of segments){
    const points=[vertex(p[0]+n[0]*width,p[1]+n[1]*width),vertex(q[0]+l[0]*width,q[1]+l[1]*width),
                  vertex(q[0]-l[0]*width,q[1]-l[1]*width),vertex(p[0]-n[0]*width,p[1]-n[1]*width)];
    let u=points[3],first=true;
    function add(x,y,z){
      if(first)ctx.moveTo(x/z,y/z);else ctx.lineTo(x/z,y/z);
      first=false;
    }
    for(const v of points){
      if((u[2]<.2)!==(v[2]<.2)){
        const t=(.2-u[2])/(v[2]-u[2]);
        add(u[0]+t*(v[0]-u[0]),u[1]+t*(v[1]-u[1]),.2);
      }
      if(v[2]>=.2)add(...v);
      u=v;
    }
    if(!first)ctx.closePath();
  }
  ctx.fillStyle=color;ctx.fill();
}

// Adjacent edges share normals at the bend. Do not bridge the ends of a
// disconnected selection or continue along an imaginary straight road.
function normal(s,t){
  if(!t||Math.hypot(s.a[0]-t.b[0],s.a[1]-t.b[1])>1e-5)return [s.dy,-s.dx];
  const k=1+s.dx*t.dx+s.dy*t.dy;
  if(k<.01)return [s.dy,-s.dx];
  return [(s.dy+t.dy)/Math.max(.6,k),-(s.dx+t.dx)/Math.max(.6,k)];
}

export function remoteGround(ctx,route,path,{width:w,height:h,fov,turn=0}){
  const heading=route.bearing+turn,pose=manualPose(heading,route.pitch);
  const matrix=gpsMatrix({width:w,height:h,fov,eyeHeight:route.eyeHeight,...route.station,pose});
  const f=w/(2*Math.tan(fov*radians*.5)),horizon=h/2+f*Math.tan(route.pitch*radians);
  const {easting:x,northing:y}=route.station;
  const [a,b,c,d,e,k,g,j,i]=matrix;
  function pixel(u,v,z=0){
    const depth=g*u+j*v+i+pose.forward[2]*z;
    if(depth<.2)return null;
    return [(a*u+b*v+c+.5*w*pose.forward[2]*z)/depth,
      (d*u+e*v+k+(.5*h*pose.forward[2]-f*pose.up[2])*z)/depth,depth];
  }
  ctx.save();
  sky(ctx,w,h,f,horizon,heading*radians);
  const openRoad=!path.item.closed&&['roads','viario','pavimentacao'].includes(path.item.kind);
  const rim=openRoad?4.4:2.05;
  const planes=cameraPlanes(matrix,w,h,{fix:route.station,radius:110});
  const visible=[],stakes=[],segments=path.segments;
  for(let index=0;index<segments.length;index++){
    const s=segments[index];
    // Fast finite-segment distance test before constructing any render data.
    const near=clamp((x-s.a[0])*s.dx+(y-s.a[1])*s.dy,0,s.len);
    if(Math.hypot(s.a[0]+s.dx*near-x,s.a[1]+s.dy*near-y)>116)continue;
    const prev=segments[index-1]||(path.item.closed?segments.at(-1):null);
    const next=segments[index+1]||(path.item.closed?segments[0]:null);
    visible.push({p:s.a,q:s.b,n:normal(s,prev),l:next?normal(next,s):[s.dy,-s.dx]});
    // Place sparse illustrative bollards independently of viewing direction.
    const start=path.reverse?path.length-s.end:s.start;
    const stop=Math.min(s.len,(path.reverse?s.len-near:near)+65);
    const from=Math.max(0,(path.reverse?s.len-near:near)-65);
    for(let t=Math.ceil((start+from-5)/13)*13+5-start;t<stop;t+=13){
      const dist=path.reverse?s.len-t:t;
      if((dist<rim&&prev&&prev.dx*s.dx+prev.dy*s.dy<.7)||
          (s.len-dist<rim&&next&&next.dx*s.dx+next.dy*s.dy<.7))continue;
      for(const sign of [-1,1]){
        const u=s.a[0]+s.dx*dist+s.dy*sign*rim,v=s.a[1]+s.dy*dist-s.dx*sign*rim;
        const p=pixel(u,v),q=pixel(u,v,.66);
        if(p&&q&&p[2]>1&&p[0]>-24&&p[0]<w+24&&q[1]<h)stakes.push({p,q,u,v});
      }
    }
  }
  if(visible.length){
    function fill(width,color){
      const grad=ctx.createLinearGradient(0,horizon,0,h);
      grad.addColorStop(0,color[0]);grad.addColorStop(1,color[1]);
      band(ctx,matrix,visible,width,grad);
    }
    fill(rim+.3,['#d8c7a0','#aa8c66']);
    fill(rim,['#c9ab82','#916545']);
    fill(rim-.08,['#d6b085','#b4774b']);
  }
  // A fine map grid fixed to the project's east and north coordinates.
  ctx.beginPath();
  for(let step=-65;step<=65;step+=5){
    const E=Math.round(x/5)*5+step,N=Math.round(y/5)*5+step;
    for(const line of [clipLine([E,y-105],[E,y+105],planes),clipLine([x-105,N],[x+105,N],planes)]){
      if(!line)continue;
      const p=pixel(...line[0]),q=pixel(...line[1]);
      if(p&&q){ctx.moveTo(p[0],p[1]);ctx.lineTo(q[0],q[1]);}
    }
  }
  ctx.lineWidth=clamp(w/1300,.7,1.5);
  const grid=ctx.createLinearGradient(0,horizon,0,horizon+f*.09);
  grid.addColorStop(0,'rgba(255,247,214,0)');grid.addColorStop(1,'rgba(255,247,214,.24)');
  ctx.strokeStyle=grid;ctx.stroke();
  // Texture stays at its UTM position as the viewpoint moves.
  for(let layer=0;layer<2;layer++){
    ctx.beginPath();
    for(let r=-11;r<=11;r++)for(let s=-11;s<=11;s++){
      const u=Math.floor(x)+r,v=Math.floor(y)+s;
      let seed=Math.imul(u,73856093)^Math.imul(v,19349663)^(layer*8129);
      for(let n=0;n<3;n++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0;
        const p=pixel(u+(seed&65535)/65536,v+(seed>>>16)/65536);
        if(!p||p[0]<0||p[0]>w||p[1]>h||p[1]<0)continue;
        const size=f*(.003+(seed%7)*.002)/p[2];
        ctx.rect(p[0],p[1],2*size,Math.max(.7,size*.51));
      }
    }
    ctx.fillStyle=layer?'#fff2c71c':'#34372318';ctx.fill();
  }
  stakes.sort((a,b)=>b.p[2]-a.p[2]);
  for(const {p,q,u,v} of stakes){
    const t=f*.09/p[2],height=p[1]-q[1];
    if(height<=0)continue;
    const shadow=pixel(u-.44,v+.19);
    if(shadow){
      ctx.beginPath();ctx.moveTo(p[0],p[1]);ctx.lineTo(shadow[0],shadow[1]);
      ctx.lineWidth=t;ctx.strokeStyle='#392a2238';ctx.stroke();
    }
    ctx.beginPath();ctx.ellipse(p[0],p[1],t*1.2,t*.32,0,0,Math.PI*2);
    ctx.fillStyle='#384135';ctx.fill();
    function section(offset,len,color){
      const px=q[0]+offset*(p[0]-q[0]);
      ctx.fillStyle=color;ctx.fillRect(px-t*.5,q[1]+height*offset,t,len*height+.7);
    }
    section(0,1,'#374446');section(0,.66,'#f9a452');section(.13,.19,'#fff8e0');
  }
  const fade=ctx.createLinearGradient(0,horizon-f*.07,0,horizon+f*.1);
  fade.addColorStop(0,'rgba(251,240,209,0)');fade.addColorStop(.41,'rgba(251,240,209,.33)');fade.addColorStop(1,'rgba(251,240,209,0)');
  ctx.fillStyle=fade;ctx.fillRect(0,0,w,h);
  ctx.restore();
}
