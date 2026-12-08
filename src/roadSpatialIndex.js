// Bounding-volume tree: prune disjoint branches without simplifying source geometry.
const EPS = 1e-7;
const overlaps = (a,b) => a.minX <= b.maxX+EPS && b.minX <= a.maxX+EPS && a.minY <= b.maxY+EPS && b.minY <= a.maxY+EPS;
function build(items){
 const bounds={minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity};
 for(const b of items){bounds.minX=Math.min(bounds.minX,b.minX);bounds.minY=Math.min(bounds.minY,b.minY);bounds.maxX=Math.max(bounds.maxX,b.maxX);bounds.maxY=Math.max(bounds.maxY,b.maxY);}
 if(items.length<=8)return {...bounds,items};
 const axis=bounds.maxX-bounds.minX>=bounds.maxY-bounds.minY?'X':'Y';
 items.sort((a,b)=>(a['min'+axis]+a['max'+axis])-(b['min'+axis]+b['max'+axis]));
 const mid=Math.floor(items.length/2);
 return {...bounds,left:build(items.slice(0,mid)),right:build(items.slice(mid))};
}
export function* nearbyEdgePairs(edges){
 if(!edges.length)return;
 const boxes=edges.map((e,index)=>({index,minX:Math.min(e.a[0],e.b[0]),maxX:Math.max(e.a[0],e.b[0]),minY:Math.min(e.a[1],e.b[1]),maxY:Math.max(e.a[1],e.b[1])}));
 const root=build(boxes.slice());
 for(const box of boxes){
  const stack=[root];
  while(stack.length){const node=stack.pop();if(!overlaps(box,node))continue;
   if(node.items){for(const other of node.items)if(other.index>box.index&&overlaps(box,other))yield [box.index,other.index];}
   else stack.push(node.left,node.right);
  }
 }
}
