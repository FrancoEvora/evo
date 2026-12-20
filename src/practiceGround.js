// An offline illustration, never a stored field photograph. Ground objects
// and the engineering overlay share the same camera and horizontal plane.
export function practiceGround(ctx,route,{width:w,height:h,fov,turn}){
  const rad=Math.PI/180,pitch=route.pitch*rad,yaw=(route.bearing+turn-route.heading)*rad;
  const c=Math.cos(yaw),s=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch);
  const f=w/(2*Math.tan(fov*rad/2)),horizon=h/2+f*Math.tan(pitch);
  const walk=route.walk||0;
  const scale=Math.min(h,w)/720;
  let seed=123;
  const rng=()=>((seed=1664525*seed+1013904223>>>0)/4294967296);
  function pixel([x,z,y=0]){
    x+=route.shift;y-=route.eyeHeight;
    const ahead=s*x+c*z;
    const depth=cp*ahead+sp*y;
    return [w/2+f*(c*x-s*z)/Math.max(.05,depth),h/2+f*(sp*ahead-cp*y)/Math.max(.05,depth),depth];
  }
  function paint(pts,color){
    ctx.beginPath();
    for(const [x,y] of pts)ctx.lineTo(x,y);
    ctx.closePath();ctx.fillStyle=color;ctx.fill();
  }
  function plane(pts,color){
    const space=pts.map(pixel);
    if(space.some(p=>p[2]>.05))paint(space,color);
  }
  function strip(a,b,color){
    // Clip lateral bands at the camera plane before projection.
    const points=[[a,230],[b,230],[b,-9],[a,-9]];
    const polygon=[];
    for(const [i,p] of points.entries()){
      const q=points[(i+1)%4],d=pixel(p)[2]-.1,t=pixel(q)[2]-.1;
      if(d>=0)polygon.push(p);
      if((d>=0)!==(t>=0))polygon.push([p[0]+(q[0]-p[0])*d/(d-t),p[1]+(q[1]-p[1])*d/(d-t)]);
    }
    paint(polygon.map(pixel),color);
  }
  function ellipse(x,y,rx,ry,color){
    ctx.fillStyle=color;ctx.beginPath();ctx.ellipse(x,y,rx,ry,0,0,2*Math.PI);ctx.fill();
  }
  function gradient(y0,y1,colors){
    const g=ctx.createLinearGradient(0,y0,0,y1);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  ctx.save();
  ctx.fillStyle=gradient(0,horizon,['#70b6dc','#b6dbed','#fff0cc']);
  ctx.fillRect(0,0,w,h);
  const sunX=w*.8-yaw*f*.85,sunY=horizon-.14*f;
  const glow=ctx.createRadialGradient(sunX,sunY,0,sunX,sunY,.34*f);
  glow.addColorStop(0,'#fff7d8d9');glow.addColorStop(1,'#fffad100');
  ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
  ellipse(sunX,sunY,.023*f,.023*f,'#fff9e5');
  for(let i=0;i<26;i++){
    const x=w*(rng()*3-1)-yaw*f*.8,y=horizon-(.05+.3*rng())*f;
    for(let j=0;j<4;j++)ellipse(x+rng()*.13*f,y+rng()*.02*f,f*.055,f*(.007+.008*rng()),'#ffffff38');
  }
  for(let j=0;j<2;j++){
    const edge=[[0,horizon+4]];
    for(let x=0;x<w+8;x+=6){
      const v=x/f+yaw;
      edge.push([x,horizon-f*(.035-j*.019+.009*Math.sin(12*v+j)+.006*Math.cos(21*v)+.003*rng())]);
    }
    paint([...edge,[w,horizon+4]],j?'#668576':'#96a99a');
  }
  ctx.fillStyle=gradient(horizon,h,['#acb872','#829654','#677941']);
  ctx.fillRect(0,horizon,w,h-horizon);
  for(let i=0;i<330;i++){
    const x=3*rng()*w-w-yaw*f*.7,y=horizon+.005*f,k=(.008+.03*rng())*f;
    ellipse(x,y-k*.53,k*.81,k*.65,i%2?'#4f7156':'#527451');
  }
  for(const side of [-1,1])for(let i=0;i<12;i++){
    seed=960+side*30+i-Math.floor(walk/8);
    const x=(8+rng()*6)*side,z=105-i*8-walk%8,ht=3+rng()*3;
    const [cx,y,depth]=pixel([x,z]),sy=pixel([x,z,ht])[1];
    if(depth<=1||cx<-w*.5||cx>w*1.5)continue;
    const k=(y-sy)*.46;
    if(k<=0)continue;
    ellipse(cx-k*.35,y,k*.95,k*.09,'#293e303b');
    ctx.fillStyle='#56503e';ctx.fillRect(cx-k*.055,sy,.11*k,y-sy);
    for(let j=0;j<8;j++){
      ellipse(cx+(rng()-.5)*k*1.5,sy+rng()*.76*k,k*.62,k*.69,j<3?'#35594a':j<6?'#4d754f':'#618552');
    }
  }
  strip(-5,5,'#cfaa73');
  strip(-4.5,4.5,gradient(horizon,h,['#dba66f','#bd8052','#9b5f3f']));
  for(const side of [-1,1]){
    strip(4.34*side,4.5*side,'#945f40');
    for(const x of [.88,2.6]){
      strip(x*side,(x+.36)*side,'#4d372020');
      strip(x*side,(x+.035)*side,'#ffdfae3d');
    }
  }
  // Seed the gravel pattern for consistent scenery when the heading changes.
  seed=73;
  for(let i=0;i<2300;i++){
    const x=15*(rng()-.5),z=1+((rng()*40-walk)%40+40)%40;
    const [u,v,d]=pixel([x,z]);
    if(u<0||u>w||v<0||v>h||d<=0)continue;
    const size=Math.max(.8*scale,f*.018/d);
    ellipse(u,v,size*1.3,size*.53,i%3?'#422f2133':'#ffedbd42');
  }
  for(let z=75-walk%5;z>=1;z-=5)for(const x of [-4,4]){
    const [u,v,d]=pixel([x,z]);
    if(d<1||u<-50||u>w+50)continue;
    const k=f/d;
    const y=pixel([x,z,.7])[1];
    plane([[x-.16,z-.18],[x+.2,z-.2],[x+.15,z+.14],[x-.95,z+.34]],'#36201750');
    ellipse(u,v,k*.22,k*.05,'#3b392d');
    const cone=(p,q,color)=>{
      const p1=v+(y-v)*p,p2=v+(y-v)*q,a=k*(.164-.123*p),b=k*(.164-.123*q);
      paint([[u-a,p1],[u-b,p2],[u+b,p2],[u+a,p1]],color);
    };
    cone(0,1,'#e45b18');cone(.35,.51,'#fff1d1');cone(.67,.8,'#fff3d7');
  }
  ctx.restore();
}
