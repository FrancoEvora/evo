import {rotateCalibration} from './visionPose.js';

// Small, local image correction for a stationary viewpoint. IMU rotation
// predicts where each patch should be. Use only spatially distributed matches
// that agree on a small residual. Never estimate walking distance from pixels.
const radius=3,search=4,area=(2*radius+1)**2;
const identity=[1,0,0,0,1,0,0,0,1];
const median=values=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)];

function corner(gray,w,i){
  let xx=0,xy=0,yy=0;
  for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
    const k=i+y*w+x,dx=gray[k+1]-gray[k-1],dy=gray[k+w]-gray[k-w];
    xx+=dx*dx;xy+=dx*dy;yy+=dy*dy;
  }
  return (xx*yy-xy*xy)/(xx+yy+1);
}
export function landmarks(gray,w,h){
  const features=[];
  for(let row=0;row<4;row++)for(let col=0;col<5;col++){
    let score=3500,point;
    for(let y=Math.ceil((row+.12)*h/4);y<(row+.88)*h/4;y+=2)
      for(let x=Math.ceil((col+.12)*w/5);x<(col+.88)*w/5;x+=2){
        if(x<4||x>=w-4||y<4||y>=h-4)continue;
        const s=corner(gray,w,y*w+x);
        if(s>score){score=s;point={x,y};}
      }
    if(!point)continue;
    const patch=[];
    for(let j=-radius;j<=radius;j++)for(let i=-radius;i<=radius;i++)
      patch.push(gray[(point.y+j)*w+point.x+i]);
    const mean=patch.reduce((a,b)=>a+b,0)/area;
    const norm=Math.sqrt(patch.reduce((a,b)=>a+(b-mean)**2,0));
    if(norm>60)features.push({...point,patch:patch.map(v=>(v-mean)/norm)});
  }
  return features;
}

function match(gray,w,x,y,patch){
  let sum=0,squares=0,product=0,index=0;
  for(let j=-radius;j<=radius;j++){
    const offset=(y+j)*w+x;
    for(let i=-radius;i<=radius;i++){
      const v=gray[offset+i];sum+=v;squares+=v*v;product+=v*patch[index++];
    }
  }
  return product/Math.sqrt(Math.max(1,squares-sum*sum/area));
}

export function residual(features,gray,w,h,H=identity){
  const votes=[],pad=radius+search;
  for(const {x,y,patch} of features){
    const z=H[6]*x+H[7]*y+H[8];
    if(!(z>.6&&z<1.5))continue;
    const u=(H[0]*x+H[1]*y+H[2])/z,v=(H[3]*x+H[4]*y+H[5])/z;
    const a=Math.round(u),b=Math.round(v);
    if(a<pad||b<pad||a>=w-pad||b>=h-pad)continue;
    let best=.82,second=0,dx,dy;
    for(let j=-search;j<=search;j++)for(let i=-search;i<=search;i++){
      const score=match(gray,w,a+i,b+j,patch);
      if(score>best){second=best;best=score;dx=a+i-u;dy=b+j-v;}
      else second=Math.max(second,score);
    }
    if(dx!==undefined&&best-second>.035)votes.push({x,y,dx,dy});
  }
  if(votes.length<5)return null;
  const dx=median(votes.map(p=>p.dx)),dy=median(votes.map(p=>p.dy));
  const stable=votes.filter(p=>Math.hypot(p.dx-dx,p.dy-dy)<1.35);
  if(stable.length<Math.max(5,.7*votes.length)||Math.hypot(dx,dy)>search)return null;
  const xs=stable.map(p=>p.x),ys=stable.map(p=>p.y);
  if(Math.max(...xs)-Math.min(...xs)<.3*w||Math.max(...ys)-Math.min(...ys)<.14*h)return null;
  return [dx,dy];
}

export function fixedView(width,height,fov){
  const scale=208/Math.max(width,height),w=Math.round(width*scale),h=Math.round(height*scale);
  let context,features,anchor,last=-Infinity,shift,failed=false;
  // Work on a small luminance image at most 10 times per second. Frames
  // never leave the device. Disable gracefully if pixels are unavailable.
  function sample(video,pose){
    if(!context){
      const c=document.createElement('canvas');c.width=w;c.height=h;
      context=c.getContext('2d',{willReadFrequently:true});
    }
    context.drawImage(video,0,0,w,h);
    const rgba=context.getImageData(0,0,w,h).data,gray=new Uint8Array(w*h);
    for(let i=0;i<gray.length;i++)gray[i]=(rgba[4*i]+2*rgba[4*i+1]+rgba[4*i+2])>>2;
    if(!anchor){
      features=landmarks(gray,w,h);anchor=pose;
      if(features.length<5)failed=true;
      return null;
    }
    const H=rotateCalibration({matrix:identity,width:w,height:h,fov,anchor,pose});
    return residual(features,gray,w,h,H);
  }
  return (matrix,video,pose,now)=>{
    if(failed||!video||video.readyState<2||!pose)return matrix;
    if(now-last>=100){
      last=now;
      try{shift=sample(video,pose);}
      catch{failed=true;shift=null;}
    }
    if(!shift)return matrix;
    return matrix.map((v,i)=>i>=6?v:v+matrix[6+i%3]*shift[Math.floor(i/3)]/scale);
  };
}
