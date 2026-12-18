import test from 'node:test';
import assert from 'node:assert/strict';
import {applyMatrix,fitCalibration} from '../src/visionCalibration.js';
import {manualPose,gpsMatrix,rotateCalibration} from '../src/visionPose.js';
import {preparePaths,planView,hullPlanes,cameraPlanes,groundPoint,clipLine,projectFrame,inspectPoint,paintFrame} from '../src/visionFrame.js';

// A horizontal camera looking north. u = 100 + 100 E/N, v = 40 + 10/N.
// N is the forward depth. The lower image edge cuts the ground at N=0.10.
const sight=[100,100,0, 0,40,10, 0,1,0];
const flat=[1,0,0,0,-1,100,0,0,1];
const hull=[[20,20],[80,20],[80,80],[20,80]];
const near=(a,b,eps=1e-5)=>assert.ok(Math.abs(a-b)<eps,`${a} difere de ${b}`);
const nearPair=([a,b],[x,y],eps)=>{near(a,x,eps);near(b,y,eps);};
const path=(points,id='A',closed=false)=>({id,points,closed,label:id,color:'#ff0'});
const frameFor=(...items)=>projectFrame(preparePaths(items),sight,200,140);

test('uma via que atravessa o plano da câmera termina no quadro, sem traço no céu',()=>{
  const planes=cameraPlanes(sight,200,140);
  assert.equal(clipLine([-1,-4],[1,-2],planes),null);
  const [a,b]=clipLine([0,-4],[0,5],planes);
  nearPair(a,[0,0.1]);nearPair(b,[0,5]);
  const {objects}=frameFor(path([[0,-4],[0,5]]),path([[0,-1],[0,-2]],'Atrás'),path([[0,0]],'Origem'));
  assert.equal(objects.length,1);
  const [[start,end]]=objects[0].lines;
  nearPair(start,[100,140]);nearPair(end,[100,42]);
  const {objects:reverse}=frameFor(path([[0,5],[0,-4]]));
  nearPair(reverse[0].lines[0][0],end);
  nearPair(reverse[0].lines[0][1],start);
});

test('o modo GPS corta o que está junto à câmera e fora do raio de observação',()=>{
  const fix={easting:0,northing:0};
  const planes=cameraPlanes(sight,200,140,{fix,radius:10});
  const [nearPoint,farPoint]=clipLine([0,-10],[0,40],planes);
  nearPair(nearPoint,[0,0.15]);
  assert.ok(farPoint[1]>9.7&&farPoint[1]<=10);
  assert.equal(groundPoint(sight,[100,130],planes),null);
  assert.equal(groundPoint(sight,[100,40.5],planes),null);
  nearPair(groundPoint(sight,[100,42],planes),[0,5]);
});

test('o recorte mantém interseções com o quadro mesmo com os dois extremos fora',()=>{
  const {objects}=frameFor(
    path([[-20,2],[20,2]]),
    path([[-20,2],[-40,2]],'Esquerda'),
    path([[30,3],[50,2]],'Direita'),
    path([[-2,2]],'Limite'),
    path([[0,0.05]],'Fora')
  );
  assert.deepEqual(objects.map(o=>o.item.id),['A','Limite']);
  const [[left,right]]=objects[0].lines;
  nearPair(left,[0,45]);nearPair(right,[200,45]);
  nearPair(objects[1].point,[0,45]);
  const planes=cameraPlanes(flat,100,100);
  assert.equal(clipLine([-10,40],[-10,80],planes),null);
  const [bottom,top]=clipLine([30,-1],[30,102],planes);
  nearPair(bottom,[30,0]);nearPair(top,[30,100]);
});

test('delimitação do terreno pelos marcos independe do sentido do contorno e respeita a margem',()=>{
  for(const points of [hull,[...hull].reverse()]) {
    const [a,b]=clipLine([0,40],[200,40],hullPlanes(points));
    nearPair(a,[20,40]);nearPair(b,[80,40]);
    const range={hull:points,margin:5};
    const frame=projectFrame(preparePaths([path([[0,40],[200,40]]),path([[10,10]],'Externo')]),flat,100,100,range);
    assert.equal(frame.objects.length,1);
    const [[start,end]]=frame.objects[0].lines;
    nearPair(start,[15,60]);nearPair(end,[85,60]);
    nearPair(inspectPoint(frame,[15,60]).ground,[15,40]);
    assert.equal(inspectPoint(frame,[14,60]),null);
  }
});

test('toque no horizonte, atrás da câmera, fora da tela ou com singularidade não devolve coordenadas',()=>{
  const frame=frameFor();
  for(const tap of [[100,40],[100,30],[-1,42],[201,42],[100,141],[NaN,90]])
    assert.equal(inspectPoint(frame,tap),null);
  assert.equal(groundPoint(new Array(9).fill(0),[100,90]),null);
  const result=inspectPoint(frame,[150,42]);
  nearPair(result.ground,[2.5,5]);
  assert.equal(result.item,undefined);
});

test('inspeção separa proximidade em pixels do afastamento métrico em perspectiva',()=>{
  const frame=frameFor(path([[-1,2],[1,4]],'Tubo'),path([[1.5,2]],'PV'));
  const hit=inspectPoint(frame,[100,45]);
  assert.equal(hit.item.id,'Tubo');
  nearPair(hit.ground,[0,2]);
  nearPair(hit.nearest,[-0.5,2.5]);
  near(hit.offset,Math.sqrt(0.5));
  near(hit.px,125/Math.hypot(75,2.5));
  const pv=inspectPoint(frame,[175,44]);
  assert.equal(pv.item.id,'PV');
  nearPair(pv.nearest,[1.5,2]);
  nearPair(pv.ground,[1.875,2.5]);
  near(pv.offset,0.625);
  near(pv.px,1);
});

test('a aresta de fechamento é inspecionável apenas quando o objeto é fechado',()=>{
  const shape=[[10,20],[60,20],[60,70],[10,70]];
  const closed=projectFrame(preparePaths([path(shape,'Área',true)]),flat,100,100);
  const open=projectFrame(preparePaths([path(shape)]),flat,100,100);
  assert.equal(closed.objects[0].lines.length,4);
  assert.equal(open.objects[0].lines.length,3);
  const target=inspectPoint(closed,[12,50]);
  near(target.offset,2);nearPair(target.nearest,[10,50]);
  near(inspectPoint(open,[12,50]).offset,20);
});

test('visão geral mantém E à direita, N acima e enquadra inclusive um único dispositivo',()=>{
  assert.equal(planView([],800,400),null);
  const points=[[233000,7923000],[233200,7923100]];
  const paths=preparePaths([path(points)]);
  assert.deepEqual(paths[0].bounds,[233000,7923000,233200,7923100]);
  const h=planView(paths,800,400);
  nearPair(applyMatrix(h,points[0]),[56,372]);
  nearPair(applyMatrix(h,points[1]),[744,28]);
  nearPair(groundPoint(h,[400,200]),[233100,7923050]);
  const single=planView(preparePaths([path([points[0]])]),800,400);
  nearPair(applyMatrix(single,points[0]),[400,200]);
});

test('calibração com marcos UTM e giro no mesmo local preserva o ponto topográfico na inspeção',()=>{
  const camera={width:1280,height:720,fov:74,eyeHeight:1.65,easting:233300,northing:7923600};
  const anchor=manualPose(0,-12),pose=manualPose(13,-10,8);
  const raw=gpsMatrix({...camera,pose:anchor});
  const world=(e,n)=>[camera.easting+e,camera.northing+n];
  const controls=[world(-2,4),world(2,4),world(5,20),world(-5,20)].map(([easting,northing],id)=>{
    const [x,y]=applyMatrix(raw,[easting,northing]);
    return {id,x,y,easting,northing};
  });
  const {matrix,hull}=fitCalibration(controls,camera);
  const rotated=rotateCalibration({...camera,matrix,anchor,pose});
  const ground=world(1,9),expected=applyMatrix(gpsMatrix({...camera,pose}),ground);
  const frame=projectFrame(preparePaths([path([ground])]),rotated,1280,720,{hull});
  nearPair(frame.objects[0].point,expected);
  const found=inspectPoint(frame,expected);
  nearPair(found.ground,ground);
  near(found.offset,0);
});

test('arestas UTM inclinadas permanecem no limite do casco, inclusive com vértice de fechamento repetido',()=>{
  const angle=0.82,c=Math.cos(angle),s=Math.sin(angle);
  const ring=[[0,0],[10,0],[10,10],[0,10],[0,0]].map(([e,n])=>[233328.18+e*c-n*s,7923683.495+e*s+n*c]);
  const planes=hullPlanes(ring);
  assert.equal(planes.length,4);
  for(let i=0;i<4;i++){
    const [a,b]=clipLine(ring[i],ring[i+1],planes);
    nearPair(a,ring[i]);nearPair(b,ring[i+1]);
  }
  const paths=preparePaths([path([...ring,ring[0]],'Lote',true)]);
  const frame=projectFrame(paths,planView(paths,800,600),800,600,{hull:ring});
  assert.equal(frame.objects[0].lines.length,4);
});

test('um ramal oculto atrás da câmera não reduz o afastamento medido até o ramal visível',()=>{
  const frame=frameFor(path([[0,-0.1],[2,-0.1],[2,3],[0,3]]));
  const result=inspectPoint(frame,[100,90]);
  nearPair(result.ground,[0,0.2]);
  nearPair(result.nearest,[2,2]);
  near(result.offset,Math.hypot(2,1.8));
});

test('o contorno de controle que cruza o plano da câmera só desenha segmentos visíveis',()=>{
  const draw=[];
  const ctx={
    save(){},restore(){},clearRect(){},beginPath(){},setLineDash(){},stroke(){},
    moveTo(x,y){draw.push(['M',x,y]);},
    lineTo(x,y){draw.push(['L',x,y]);}
  };
  const hull=[[-1,0],[1,0],[1,4],[-1,4]];
  const frame=projectFrame([],sight,200,140,{hull});
  paintFrame(ctx,frame,{hull});
  assert.deepEqual(draw.map(d=>d[0]),['M','L','M','L','M','L']);
  for(const [,u,v] of draw) {
    assert.ok(Number.isFinite(u)&&Number.isFinite(v));
    assert.ok(u>=0&&u<=200&&v>40&&v<=140);
  }
  nearPair(draw[0].slice(1),[200,50]);
  nearPair(draw.at(-1).slice(1),[0,50]);
});

test('o raio GPS é circular nos quatro pontos cardeais e nas direções intermediárias',()=>{
  const fix={easting:233328.18,northing:7923683.495};
  const world=(x,y)=>[fix.easting+x,fix.northing+y];
  const area=[1,0,100-fix.easting,0,-1,100+fix.northing,0,0,1];
  const observation={fix,radius:75};
  for(const angle of [0,Math.PI/8,Math.PI/6,Math.PI/2,Math.PI,Math.PI*1.5]){
    const dx=Math.cos(angle),dy=Math.sin(angle),point=r=>world(r*dx,r*dy);
    const frame=projectFrame(preparePaths([path([point(74.8)],'Caixa'),path([point(75.1)],'Fora'),
      path([point(74),point(78)],'Tubo')]),area,200,200,observation);
    assert.deepEqual(frame.objects.map(o=>o.item.id),['Caixa','Tubo']);
    const [p,q]=frame.objects[1].lines[0];
    nearPair(p,applyMatrix(area,point(74)));
    nearPair(q,applyMatrix(area,point(75)));
    nearPair(inspectPoint(frame,q).ground,point(75));
    assert.equal(inspectPoint(frame,applyMatrix(area,point(75.01))),null);
  }
  const planes=cameraPlanes(area,200,200,observation);
  assert.equal(clipLine(world(-80,76),world(80,76),planes),null);
  const [a,b]=clipLine(world(-80,60),world(80,60),planes);
  nearPair(a,world(-45,60));nearPair(b,world(45,60));
});

test('câmera dentro de uma via larga reconhece o chão sem inventar limites ou distâncias',()=>{
  const fix={easting:233328.18,northing:7923683.495};
  const world=(x,y)=>[fix.easting+x,fix.northing+y];
  const area=path([world(-8,-10),world(8,-10),world(8,16),world(-8,16)],'Via',true);
  const open={...area,id:'Linha',closed:false};
  const outside=path([world(-9,9),world(9,9),world(9,18),world(-9,18)],'Externo',true);
  const camera={...fix,width:1280,height:720,fov:67,eyeHeight:1.6,pose:manualPose(0,-65)};
  const h=gpsMatrix(camera),range={fix,radius:75};
  const frame=projectFrame(preparePaths([area,open,outside]),h,1280,720,range);
  assert.deepEqual(frame.objects.map(o=>o.item.id),['Via']);
  const {cover,lines}=frame.objects[0];
  assert.equal(lines.length,0);
  nearPair(cover.anchor,[640,360]);
  const result=inspectPoint(frame,[640,360]);
  nearPair(result.ground,world(0,1.6/Math.tan(65*Math.PI/180)));
  assert.equal(result.offset,undefined);
  assert.equal(result.item,undefined);
  let fills=0,strokes=0;
  const ctx={save(){},restore(){},clearRect(){},beginPath(){},moveTo(){},lineTo(){},
    fill(){fills++;},stroke(){strokes++;}};
  paintFrame(ctx,frame,{labels:false});
  assert.equal(fills,1);assert.equal(strokes,0);
  const line=path([world(-1,1),world(1,1)],'Rede');
  const mixed=projectFrame(preparePaths([area,line]),h,1280,720,range);
  assert.equal(inspectPoint(mixed,[640,360]).item.id,'Rede');
});

test('preenchimento respeita o horizonte, o raio, os marcos e os polígonos côncavos',()=>{
  const area=path([[-90,-90],[90,-90],[90,90],[-90,90]],'Via',true);
  const fix={easting:0,northing:0};
  const frame=projectFrame(preparePaths([area]),sight,200,140,{fix,radius:10});
  const {cover}=frame.objects[0];
  for(const [u,v] of cover.pixels){
    assert.ok(u>=-1e-5&&u<=200.00001&&v>=40.99999&&v<=140.00001);
  }
  assert.equal(inspectPoint(frame,[100,20]),null);
  const concave=path([[-5,-5],[105,-5],[105,105],[90,105],[90,10],[10,10],[10,105],[-5,105]],'Recorte',true);
  const bounded=projectFrame(preparePaths([area,concave]),flat,100,100,{hull});
  assert.deepEqual(bounded.objects.map(o=>o.item.id),['Via']);
  nearPair(bounded.objects[0].cover.anchor,[50,50]);
  assert.equal(bounded.objects[0].cover.pixels.length,4);
  for(const [x,y] of bounded.objects[0].cover.pixels)assert.ok(x>=20&&x<=80&&y>=20&&y<=80);
  const up=gpsMatrix({...fix,width:800,height:600,eyeHeight:1.6,fov:70,pose:manualPose(30,70)});
  assert.equal(projectFrame(preparePaths([area]),up,800,600,{fix,radius:10}).objects.length,0);
});
