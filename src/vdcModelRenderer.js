import {
  Scene,PerspectiveCamera,Vector2,Vector3,Color,ShapeUtils,WebGLRenderer,
  HemisphereLight,DirectionalLight,Mesh,DoubleSide,MeshLambertMaterial,
  Float32BufferAttribute,BufferGeometry,LineSegments,LineBasicMaterial,Raycaster
} from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {colors,stage} from './vdcModel.js';

const cart=(x,y,z)=>new Vector3(x,y,z);
const phases={active:'#f6b33f',done:'#12a880',future:'#798eaa',context:'#8fa4a8'};
const up=cart(0,1,0);
const polar=(radius,a)=>[radius*Math.cos(a),radius*Math.sin(a)];
const shade=(color,scale=1)=>new Color(color).multiplyScalar(scale);
const vtx=(bucket,...points)=>{for(const p of points)bucket.coords.push(p.x,p.y,p.z);};
function link(bucket,a,b){
  for(let i=0;i<a.length;i++){
    const j=(i+1)%a.length;
    vtx(bucket,a[i],b[i],b[j],a[i],b[j],a[j]);
  }
}
function cap(bucket,ring){
  for(let i=1;i+1<ring.length;i++)vtx(bucket,ring[0],ring[i],ring[i+1]);
}
function pathSolid(bucket,points,width,height,tube){
  let last;
  for(let i=0;i<points.length;i++){
    const t=points[Math.min(points.length-1,i+1)].clone().sub(points[Math.max(0,i-1)]).normalize();
    const n=t.clone().cross(up).normalize();
    if(!n.lengthSq())n.set(1,0,0);
    const v=tube?n.clone().cross(t).normalize():up;
    if(!v.lengthSq())v.set(0,0,1);
    const offsets=tube?Array.from({length:10},(_,i)=>polar(width/2,i*Math.PI/5)):
      [[-width/2,0],[width/2,0],[width/2,-height],[-width/2,-height]];
    const ring=offsets.map(([x,y])=>points[i].clone().addScaledVector(n,x).addScaledVector(v,y));
    if(last)link(bucket,last,ring);else cap(bucket,ring);
    last=ring;
  }
  cap(bucket,last);
}
function slab(bucket,points,height){
  const ring=points.slice(0,-1);
  if(ring.length<3)return;
  const base=ring.map(p=>p.clone().addScaledVector(up,-height));
  const faces=ShapeUtils.triangulateShape(ring.map(p=>new Vector2(p.x,p.z)),[]);
  for(const [i,j,k] of faces)vtx(bucket,ring[i],ring[j],ring[k],base[k],base[j],base[i]);
  link(bucket,ring,base);
}
function cylinder(bucket,p,r,h){
  const top=Array.from({length:12},(_,i)=>{
    const [x,z]=polar(r,i*Math.PI/6);return cart(p.x+x,p.y,p.z+z);
  });
  const lower=top.map(t=>t.clone().addScaledVector(up,-h));
  link(bucket,top,lower);cap(bucket,top);cap(bucket,lower);
}
function empty(type){return {type,coords:[],ranges:[]};}
function finish(bucket,item,factor=1){
  const end=bucket.coords.length,start=bucket.ranges.at(-1)?.end||0;
  if(end>start)bucket.ranges.push({item,start,end,factor});
}

function pack(model,visible,toWorld,showSurface){
  const ground=empty('ground'),solid=empty('faces'),edges=empty('line'),traces=empty('trace');
  const items=[],meshLimit=1600000;
  if(showSurface&&model.surface){
    const pts=model.surface.points.map(toWorld);
    for(const face of model.surface.faces)vtx(ground,...face.map(i=>pts[i]));
    finish(ground,null);
  }
  let simplified=0;
  // Keep outlines even if the S6's triangle budget is reached.
  for(const item of visible){
    const points=item.points.map(toWorld),{shape,width,height}=item;
    const utility=shape==='pipe'||shape==='marker'||shape==='survey';
    const wire=utility?traces:edges;
    if(points.length>1){
      for(let i=1;i<points.length;i++)vtx(wire,points[i-1],points[i]);
    }
    if(solid.coords.length>meshLimit||points.length>3500){
      if(points.length===1)vtx(wire,points[0],points[0].clone().addScaledVector(up,.75));
      simplified++;
    }else if(shape==='survey'){
      const p=points.at(-1);
      cylinder(solid,p.clone().addScaledVector(up,1.8),.35,1.8);
      vtx(wire,p,p.clone().addScaledVector(up,2));
    }else if(shape==='marker')cylinder(solid,points[0],width/2,height);
    else if(shape==='shell')slab(solid,points,height);
    else pathSolid(solid,points,width,height,shape==='pipe');
    finish(wire,item,utility?1.24:.5);finish(solid,item);
    items.push({item,points});
  }
  return {buckets:[ground,solid,edges,traces].filter(b=>b.coords.length),items,simplified};
}
function paintFor(item,view,style){
  if(!item)return '#526e66';
  if(item.key===style.selected)return '#ffdb64';
  const linked=view.links.get(item.key)||[];
  if(style.mode==='critical')return linked.some(r=>r.critical)?'#f57050':'#829696';
  if(style.mode==='phase')return phases[stage(linked,style.day)];
  if(item.shape==='survey')return item.record.status==='approved'?'#6bf592':'#ff9c5a';
  return colors[item.kind]||colors.outros;
}
const line=b=>b.type==='trace'||b.type==='line';

function webScene(renderer,scene,camera,packed,xray){
  const objects=[];
  for(const b of packed.buckets){
    const geom=new BufferGeometry();
    geom.setAttribute('position',new Float32BufferAttribute(b.coords,3));
    geom.setAttribute('color',new Float32BufferAttribute(new Float32Array(b.coords.length),3));
    const opts={vertexColors:true,depthTest:b.type!=='trace'||!xray};
    if(!line(b))geom.computeVertexNormals();
    const obj=line(b)?new LineSegments(geom,new LineBasicMaterial(opts)):
      new Mesh(geom,new MeshLambertMaterial({...opts,side:DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:2}));
    obj.renderOrder=b.type==='trace'?5:line(b)?3:1;
    obj.userData.ranges=b.ranges;
    b.obj=obj;objects.push(obj);scene.add(obj);
  }
  return {
    update(){
      for(const b of packed.buckets){
        const attr=b.obj.geometry.attributes.color;
        for(const range of b.ranges){
          const {r,g,b:blue}=shade(range.tint,range.factor);
          for(let j=range.start;j<range.end;j+=3){
            attr.array[j]=r;attr.array[j+1]=g;attr.array[j+2]=blue;
          }
        }
        attr.needsUpdate=true;
      }
    },
    pick(pointer){
      const ray=new Raycaster();
      ray.setFromCamera(pointer,camera);
      const meshes=objects.filter(o=>o.isMesh&&o.userData.ranges[0].item);
      const hit=ray.intersectObjects(meshes,false)[0];
      return hit?.object.userData.ranges.find(r=>hit.faceIndex*9<r.end)?.item;
    },
    render(){renderer.render(scene,camera);},
    dispose(){for(const o of objects){scene.remove(o);o.geometry.dispose();o.material.dispose();}}
  };
}

// A software perspective fallback for WebViews without a WebGL 2 context.
// Draw depth-sorted surfaces for small models and outlines for dense drawings.
function softwareScene(ctx,camera,packed,xray){
  const pts=packed.buckets.reduce((sum,b)=>sum+b.coords.length,0);
  const sparse=pts>220000;
  return {
    sparse,
    render(){
      const {width:w,height:h}=ctx.canvas;
      ctx.clearRect(0,0,w,h);
      const paths=[];
      camera.updateMatrixWorld();
      for(const b of packed.buckets){
        if(sparse&&!line(b))continue;
        const segment=line(b)?2:3;
        for(const r of b.ranges){
          const tint=shade(r.tint,r.factor);
          for(let j=r.start;j<r.end;j+=segment*3){
            const vertices=[];
            for(let k=0;k<segment;k++)vertices.push(new Vector3().fromArray(b.coords,j+k*3));
            const light=segment===3?.62+.5*Math.abs(vertices[1].clone().sub(vertices[0]).cross(vertices[2].clone().sub(vertices[0])).normalize().dot(up)):1;
            vertices.forEach(p=>p.project(camera));
            if(vertices.some(p=>p.z>1||p.z< -1))continue;
            paths.push({depth:b.type==='trace'&&xray?-2:vertices.reduce((s,p)=>s+p.z,0)/segment+(b.type==='ground'?1:line(b)?-.01:0),
              vertices,color:tint.clone().multiplyScalar(light).getStyle(),trace:b.type==='trace'});
          }
        }
      }
      paths.sort((a,b)=>b.depth-a.depth);
      for(const path of paths){
        ctx.beginPath();
        path.vertices.forEach((p,i)=>ctx[i?'lineTo':'moveTo']((p.x+1)*w/2,(1-p.y)*h/2));
        if(path.vertices.length===3){ctx.closePath();ctx.fillStyle=path.color;ctx.fill();}
        else{ctx.lineWidth=path.trace?2:1;ctx.strokeStyle=path.color;ctx.stroke();}
      }
    },
    update(){},dispose(){},pick(){}
  };
}

export function createViewer(host,model,select,lose,forceCanvas=false){
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-label','Modelo tridimensional interativo da obra');
  host.appendChild(canvas);
  let renderer;
  if(!forceCanvas)try{
    const ctx=canvas.getContext('webgl2',{antialias:true,alpha:true});
    if(ctx)renderer=new WebGLRenderer({canvas,context:ctx,alpha:true,antialias:true});
  }catch{/* The software renderer below shares the same camera. */}
  if(!renderer&&canvas.getContext('2d')===null){canvas.remove();if(forceCanvas)throw Error('Este dispositivo não tem suporte à visualização 3D.');return createViewer(host,model,select,lose,true);}
  if(renderer)renderer.setPixelRatio(Math.min(1.6,window.devicePixelRatio||1));
  const scene=new Scene(),camera=new PerspectiveCamera(42,1,.03,1e6);
  scene.add(new HemisphereLight(0xffffff,0xaabfc7,2));
  const sun=new DirectionalLight(0xfff4d9,2.15);sun.position.set(40,80,30);scene.add(sun);
  const controls=new OrbitControls(camera,canvas);
  controls.enableDamping=false;controls.maxPolarAngle=Math.PI*.495;controls.minDistance=.25;
  const [x,y,u,v]=model.bounds;
  const pivot=[(x+u)/2,(y+v)/2,model.datum];
  const local=([e,n,z])=>cart(e-pivot[0],z-pivot[2],pivot[1]-n);
  let engine,packed,frame,press,selectedKey,scale=1,first=true;
  function render(){
    if(!engine||frame)return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      // Preserve centimetric depth resolution at site scale on mobile GPUs.
      camera.near=Math.max(.002,camera.position.distanceTo(controls.target)/30);
      camera.updateProjectionMatrix();
      engine?.render();
    });
  }
  controls.addEventListener('change',render);
  function resize(){
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
    if(renderer)renderer.setSize(w,h,false);else{canvas.width=w;canvas.height=h;}
    camera.aspect=w/h;camera.updateProjectionMatrix();render();
  }
  const observer=new ResizeObserver(resize);observer.observe(host);resize();
  function look(kind='perspective'){
    const one=kind==='item'&&packed.items.find(e=>e.item.key===selectedKey);
    const items=one?[one]:packed.items;
    let min=cart(Infinity,Infinity,Infinity),max=cart(-Infinity,-Infinity,-Infinity);
    for(const r of items)for(const p of r.points){min.min(p);max.max(p);}
    if(!items.length){min=cart(-2,0,-2);max=cart(2,0,2);}
    const size=max.clone().sub(min),mid=min.clone().lerp(max,.5);
    const vertical=kind==='top',width=Math.max(6,size.x),depth=Math.max(6,size.z);
    const angle=Math.tan(camera.fov*Math.PI/360);
    const distance=(Math.max((width+depth*(vertical?0:.27))/camera.aspect,depth*(vertical?1:.76)+size.y*.78)/angle+
      (vertical?size.y:depth*.76+width*.27))*.54;
    if(!vertical)mid.z+=depth*.10;
    controls.target.copy(mid);
    camera.position.copy(mid).addScaledVector(vertical?cart(0,1,.0001):cart(.3,.94,1).normalize(),distance);
    camera.near=Math.min(.25,Math.max(.002,distance/16000));camera.far=Math.max(distance*40,model.span*20,500);
    controls.maxDistance=Math.max(model.span*6,distance*3);
    camera.updateProjectionMatrix();controls.update();render();
  }
  function recolor(view,style){
    selectedKey=style.selected;
    for(const b of packed.buckets)for(const r of b.ranges)r.tint=paintFor(r.item,view,style);
    engine.update();render();
  }
  function load(items,options,view,style){
    engine?.dispose();
    scale=options.scale;
    packed=pack(model,items,p=>{const point=local(p);point.y*=scale;return point;},options.surface);
    engine=renderer?webScene(renderer,scene,camera,packed,options.xray):softwareScene(canvas.getContext('2d'),camera,packed,options.xray);
    recolor(view,style);
    if(first){look();first=false;}
    return {software:!renderer,sparse:engine.sparse,simplified:packed.simplified};
  }
  function down(e){press=e.isPrimary?[e.clientX,e.clientY]:null;}
  function upAt(e){
    if(!press||Math.hypot(press[0]-e.clientX,press[1]-e.clientY)>5||!engine)return;
    const rect=canvas.getBoundingClientRect(),x=e.clientX-rect.left,y=e.clientY-rect.top;
    const pointer=new Vector2(2*x/rect.width-1,1-2*y/rect.height);
    const exact=engine.pick(pointer);
    let nearest,dist=11;
    const v=new Vector3();
    for(const r of packed.items){
      let prior;
      for(const pt of r.points){
        v.copy(pt).project(camera);
        if(v.z< -1||v.z>1){prior=null;continue;}
        const a=(1+v.x)*rect.width/2,b=(1-v.y)*rect.height/2;
        const dx=(prior?.[0]??a)-a,dy=(prior?.[1]??b)-b;
        const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
        const delta=Math.hypot(x-a-t*dx,y-b-t*dy);
        if(delta<dist){dist=delta;nearest=r.item;}
        prior=[a,b];
      }
    }
    const hit=nearest||exact;if(hit)select(hit.key);
  }
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointerup',upAt);
  canvas.addEventListener('webglcontextlost',lose);
  return {load,recolor,look,zoom:k=>{
    const offset=camera.position.clone().sub(controls.target).multiplyScalar(k);
    camera.position.copy(controls.target).add(offset);controls.update();render();
  },dispose(){
    canvas.removeEventListener('webglcontextlost',lose);canvas.removeEventListener('pointerdown',down);canvas.removeEventListener('pointerup',upAt);
    observer.disconnect();controls.dispose();engine?.dispose();engine=null;
    renderer?.dispose();renderer?.forceContextLoss();canvas.remove();if(frame)cancelAnimationFrame(frame);
  }};
}
