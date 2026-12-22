// A tube is shown at the reference plane, never at an assumed burial depth.
// In a cross-section normal to the axis, the camera is at (u,z). The two
// lines through it tangent to the circle of radius r meet the ground at s,
// where z²s² = r²(z² + (u-s)²). Project those parallel ground lines with
// the same camera matrix as the centreline, including any roll or yaw.
export function tubeSurface(h,{fix,eyeHeight:z},diameter,segment,line,width,height){
  const [[x,y],[x1,y1]]=segment,[[a,b],[a1,b1]]=line;
  const dx=x1-x,dy=y1-y,len=Math.hypot(dx,dy);
  const du=a1-a,dv=b1-b,pixels=Math.hypot(du,dv),r=diameter/2;
  if(!(len>1e-6&&pixels>1e-4&&z>r&&r>0))return null;
  const nx=-dy/len,ny=dx/len;
  const u=(fix.easting-x)*nx+(fix.northing-y)*ny;
  const den=z*z-r*r,mid=-r*r*u/den,span=r*z*Math.sqrt(den+u*u)/den;
  // Homogeneous image direction shared by both tangent lines.
  const p=h[0]*dx+h[1]*dy,q=h[3]*dx+h[4]*dy,w=h[6]*dx+h[7]*dy;
  // Screen normal points down/right, independent of CAD digitizing order.
  const sign=(du>dv||du===dv&&du>0?1:-1)/pixels,ox=-dv*sign,oy=du*sign;
  function edge(s){
    const e=x+s*nx,n=y+s*ny;
    const X=h[0]*e+h[1]*n+h[2],Y=h[3]*e+h[4]*n+h[5],W=h[6]*e+h[7]*n+h[8];
    const A=Y*w-W*q,B=W*p-X*w,C=X*q-Y*p;
    const k=A*ox+B*oy;
    return [-(A*a+B*b+C)/k,-(A*a1+B*b1+C)/k];
  }
  let left=edge(mid-span),right=edge(mid+span);
  if(left[0]>right[0])[left,right]=[right,left];
  if(![...left,...right].every(Number.isFinite)||left[1]>0||right[1]<0||left[0]>0||right[0]<0)return null;
  // Bound only the rendered width. Geometry and measured offsets remain
  // untouched. Preserve a visible line at the horizon and space for labels.
  const cap=Math.min(width,height)*.075;
  const at=(x,y,d)=>{
    const size=Math.sign(d)*Math.min(cap,Math.max(1.5,Math.abs(d)));
    return [x+ox*size,y+oy*size];
  };
  // When clipping truncated the centreline at the viewport, carry each
  // silhouette edge up to that border too. Limit near-parallel extensions.
  function rim(end,other,[x,y]){
    for(let i=0;i<2;i++){
      const c=i?y:x;
      if(c>1e-4&&c<(i?height:width)-1e-4)continue;
      const k=(c-end[i])/(end[i]-other[i]);
      if(k>0&&k*Math.hypot(end[0]-other[0],end[1]-other[1])<3*cap)
        return end.map((n,j)=>n+k*(n-other[j]));
    }
    return end;
  }
  const A=at(a,b,left[0]),B=at(a1,b1,left[1]),C=at(a1,b1,right[1]),D=at(a,b,right[0]);
  return [rim(A,B,line[0]),rim(B,A,line[1]),rim(C,D,line[1]),rim(D,C,line[0])];
}

// A conical gradient from the vanishing point follows both tangent lines.
// For nearly parallel edges the equivalent linear gradient is more stable.
function highlight(ctx,[a,b,c,d]){
  const u=b[0]-a[0],v=b[1]-a[1],x=c[0]-d[0],y=c[1]-d[1];
  const den=u*y-v*x;
  let gradient,span=1,reverse=false;
  if(ctx.createConicGradient&&Math.abs(den)>.002*Math.hypot(u,v)*Math.hypot(x,y)){
    const k=((d[0]-a[0])*y-(d[1]-a[1])*x)/den;
    const cx=a[0]+u*k,cy=a[1]+v*k;
    // Both near and far endpoints must lie on the same ray.
    if((k<0||k>1)&&((d[0]-cx)*x+(d[1]-cy)*y)*((c[0]-cx)*x+(c[1]-cy)*y)>0){
      const first=Math.atan2(a[1]-cy,a[0]-cx),last=Math.atan2(d[1]-cy,d[0]-cx);
      const angle=Math.atan2(Math.sin(last-first),Math.cos(last-first));
      reverse=angle<0;
      span=Math.abs(angle)/(2*Math.PI);
      gradient=ctx.createConicGradient(reverse?last:first,cx,cy);
    }
  }
  if(!gradient)gradient=ctx.createLinearGradient((a[0]+b[0])/2,(a[1]+b[1])/2,(c[0]+d[0])/2,(c[1]+d[1])/2);
  function stop(t,color){gradient.addColorStop((reverse?1-t:t)*span,color);}
  stop(0,'rgba(0,15,30,.43)');
  stop(.16,'rgba(255,255,255,0)');
  stop(.29,'rgba(255,255,255,.67)');
  stop(.47,'rgba(255,255,255,0)');
  stop(.60,'rgba(0,15,30,0)');
  stop(1,'rgba(0,15,30,.70)');
  return gradient;
}

export function drawTube(ctx,surface,color,unit,chosen){
  ctx.beginPath();ctx.moveTo(...surface[0]);
  for(let i=1;i<=4;i++)ctx.lineTo(...surface[i%4]);
  ctx.fillStyle=color;ctx.fill();
  if(ctx.createLinearGradient){ctx.fillStyle=highlight(ctx,surface);ctx.fill();}
  if(chosen){ctx.lineWidth=5*unit;ctx.strokeStyle='white';ctx.stroke();}
  ctx.lineWidth=1.6*unit;ctx.strokeStyle='rgba(3,15,25,.82)';ctx.stroke();
}
