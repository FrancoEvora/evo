// All persisted points use the page as the PDF author intended it to appear,
// before any user rotation or zoom. The canvas, SVG and hit tests share this map.
export const clamp=(n,low,high)=>Math.min(Math.max(n,low),high);
const rotate=({x,y},r)=>r===90?{x:1-y,y:x}:r===180?{x:1-x,y:1-y}:r===270?{x:y,y:1-x}:{x,y};
export const home={x:.5,y:.5,zoom:1,rotation:0};

export function layout(view,box,dim){
  const {rotation,zoom}=view,swapped=rotation%180!==0;
  const scale=zoom*Math.max(.00001,Math.min((box.width-16)/(swapped?dim.height:dim.width),(box.height-16)/(swapped?dim.width:dim.height)));
  const width=dim.width*scale,height=dim.height*scale;
  const outerWidth=swapped?height:width,outerHeight=swapped?width:height;
  const center=rotate(view,rotation);
  const offset=(size,span,k)=>span<=size?(size-span)/2:clamp(size/2-span*k,size-span,0);
  const x=offset(box.width,outerWidth,center.x),y=offset(box.height,outerHeight,center.y);
  return {x,y,width,height,outerWidth,outerHeight,zoom,rotation,scale};
}

export function toPage({x,y},area){
  return rotate({x:(x-area.x)/area.outerWidth,y:(y-area.y)/area.outerHeight},360-area.rotation);
}

// Keep the chosen anchor under the same finger through both pinch and pan.
export function anchored(area,box,anchor,screen,zoom){
  zoom=clamp(zoom,1,64);
  const ratio=area.zoom/zoom;
  const p=rotate(anchor,area.rotation);
  const center=rotate({
    x:p.x+(box.width/2-screen.x)*ratio/area.outerWidth,
    y:p.y+(box.height/2-screen.y)*ratio/area.outerHeight
  },360-area.rotation);
  return {...center,zoom,rotation:area.rotation};
}

export function visibleCrop(area,box){
  const a=toPage({x:-48,y:-48},area);
  const b=toPage({x:box.width+48,y:box.height+48},area);
  const x=clamp(Math.min(a.x,b.x),0,1),y=clamp(Math.min(a.y,b.y),0,1);
  return {x,y,w:clamp(Math.max(a.x,b.x),0,1)-x,h:clamp(Math.max(a.y,b.y),0,1)-y};
}

export const normalizeQuery=s=>s.normalize('NFD').replace(/[\u0300-\u036f\s]/g,'').toLowerCase();

// PDF text can arrive in separate fragments (even individual glyphs).
// Estimate the bounds in text space, then transform all corners to page space.
export function findOnPage(items,viewport,needle,limit){
  const pieces=[];
  let text='';
  for(const item of items){
    if(!item.str)continue;
    const part=normalizeQuery(item.str);
    if(!part)continue;
    pieces.push({item,start:text.length,end:text.length+part.length});
    text+=part;
  }
  const hits=[];
  if(needle)for(let from=text.indexOf(needle),i=0;from>=0&&hits.length<limit;from=text.indexOf(needle,from+needle.length)){
    const to=from+needle.length;
    while(i<pieces.length&&pieces[i].end<=from)i++;
    let x=1,y=1,right=0,bottom=0;
    for(let j=i;j<pieces.length&&pieces[j].start<to;j++){
      const {item,start,end}=pieces[j];
      const [a,b,,,tx,ty]=item.transform;
      const size=Math.hypot(a,b)||1,h=item.height||size;
      const l=Math.max(from-start,0)/(end-start)*item.width;
      const r=Math.min(end-start,to-start)/(end-start)*item.width;
      for(const t of [l,r])for(const v of [-h*.24,h*.93]){
        const [u,w]=viewport.convertToViewportPoint(tx+(t*a-v*b)/size,ty+(t*b+v*a)/size);
        x=Math.min(x,u/viewport.width);y=Math.min(y,w/viewport.height);
        right=Math.max(right,u/viewport.width);bottom=Math.max(bottom,w/viewport.height);
      }
    }
    const width=right-x,height=bottom-y;
    if(width>0&&height>0)hits.push({x:x+width/2,y:y+height/2,width,height});
  }
  return {hits,hasText:!!text};
}
