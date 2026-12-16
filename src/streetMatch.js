import {normalizeLayer} from './cadIntelligence.js';

// Suggest a street only from one dominant, named road outline. Never change
// section names, stationing or geometry. All distances here use the same XY
// frame as the map, so the ratio is independent of pan, scale and zoom.
const roadName=/^(?:rua|avenida|av\.?|travessa|alameda|rodovia|estrada|via)\s+[\p{L}\d]/iu;
const roadLayer=/\b(?:RUAS?|VIAS?)\b/;
const annotation=/\b(?:TEXTOS?|NOMES?|COTAS?|SIMBOLOS?|LEGENDA|CARIMBO|EIXOS?|LABELS?|DETALHES?|BORDOS?|CALCADAS?|LOTES?|QUADRAS?)\b/;
const eps=1e-9;

function bounds(points){
  if(!Array.isArray(points)||points.length<2||points.length>5000)return null;
  let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity;
  for(const p of points){
    if(!Number.isFinite(p?.[0])||!Number.isFinite(p?.[1]))return null;
    x=Math.min(x,p[0]); y=Math.min(y,p[1]); X=Math.max(X,p[0]); Y=Math.max(Y,p[1]);
  }
  return {x,y,X,Y};
}
const overlaps=(a,b)=>a.x<=b.X&&a.X>=b.x&&a.y<=b.Y&&a.Y>=b.y;

function outline(item){
  if(!item?.closed||item.source?.entityType==='CIRCLE')return null;
  const layer=normalizeLayer(item.layer||item.source?.layer);
  const name=typeof item.name==='string'?item.name.trim().replace(/\s+/g,' '):'';
  if(!roadLayer.test(layer)||annotation.test(layer)||!roadName.test(name)||/[·•]/.test(name))return null;
  const points=item.points,box=bounds(points);
  if(!box||points.length<3||box.x===box.X||box.y===box.Y)return null;
  return {name,points,box};
}

// A segment may leave and reenter a concave street. Include every crossing
// and every end of a collinear run so that each open interval is uniform.
function splitAtEdges(x,y,dx,dy,ring,cuts){
  const len2=dx*dx+dy*dy;
  const add=t=>{if(t>0&&t<1)cuts.push(t);};
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i],ex=b[0]-a[0],ey=b[1]-a[1];
    const rx=a[0]-x,ry=a[1]-y,det=dx*ey-dy*ex;
    if(det===0){
      if(Math.abs(rx*dy-ry*dx)>eps*Math.sqrt(len2))continue;
      add((rx*dx+ry*dy)/len2);
      add(((rx+ex)*dx+(ry+ey)*dy)/len2);
    }else{
      const u=(rx*dy-ry*dx)/det;
      if(u>=-eps&&u<=1+eps)add((rx*ey-ry*ex)/det);
    }
  }
}

function strictlyInside(x,y,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const a=ring[j],b=ring[i],dx=b[0]-a[0],dy=b[1]-a[1];
    if(x>=Math.min(a[0],b[0])-eps&&x<=Math.max(a[0],b[0])+eps&&
       y>=Math.min(a[1],b[1])-eps&&y<=Math.max(a[1],b[1])+eps&&
       Math.abs((x-a[0])*dy-(y-a[1])*dx)<=eps*(Math.abs(dx)+Math.abs(dy)))return false;
    if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*dx/dy)inside=!inside;
  }
  return inside;
}

export function streetMatches(sections,cadDetails=[]){
  const matches=new Map();
  if(!sections?.length||!cadDetails?.length)return matches;
  const streets=cadDetails.map(outline).filter(Boolean);
  if(!streets.length)return matches;
  // Cap comparisons in dense CAD files. Stop before suggesting a match with
  // only part of a section or part of the competing outlines examined.
  let budget=5_000_000;
  nextSection: for(const s of sections){
    if(s?.id==null||(s.lengthMeters!=null&&(!Number.isFinite(s.lengthMeters)||s.lengthMeters<1)))continue;
    const area=bounds(s.points);
    if(!area)continue;
    if((budget-=streets.length+s.points.length)<0)break;
    const near=streets.filter(p=>overlaps(p.box,area));
    if(!near.length)continue;
    let total=0;
    const lengths=new Map();
    for(let i=1;i<s.points.length;i++){
      const [x,y]=s.points[i-1],[u,v]=s.points[i];
      const dx=u-x,dy=v-y,d=Math.hypot(dx,dy);
      if(d<=eps)continue;
      total+=d;
      const box={x:Math.min(x,u),y:Math.min(y,v),X:Math.max(x,u),Y:Math.max(y,v)};
      if((budget-=near.length)<0)return matches;
      const candidates=near.filter(p=>overlaps(p.box,box));
      if(!candidates.length)continue;
      const cuts=[0,1];
      for(const p of candidates){
        if((budget-=p.points.length)<0)return matches;
        splitAtEdges(x,y,dx,dy,p.points,cuts);
      }
      cuts.sort((a,b)=>a-b);
      for(let k=1;k<cuts.length;k++){
        const span=cuts[k]-cuts[k-1];
        if(span<=eps)continue;
        const t=(cuts[k]+cuts[k-1])/2;
        let owner;
        for(const p of candidates){
          if((budget-=p.points.length)<0)return matches;
          if(!strictlyInside(x+dx*t,y+dy*t,p.points))continue;
          if(owner)continue nextSection;
          owner=p;
        }
        if(owner)lengths.set(owner,(lengths.get(owner)||0)+d*span);
      }
    }
    if(!lengths.size||!Number.isFinite(total))continue;
    const [[street,length],second]=[...lengths].sort((a,b)=>b[1]-a[1]);
    const share=Math.min(1,length/total);
    if(share>=.70&&(!second||second[1]/total<=.20))matches.set(s.id,{name:street.name,share});
  }
  return matches;
}
