import test from 'node:test';
import assert from 'node:assert/strict';
import {preparePaths,projectFrame,paintFrame,inspectPoint} from '../src/visionFrame.js';
import {networkStyles} from '../src/networks.js';

const matrix=[1,0,0,0,1,0,0,0,1];
const screen=paths=>projectFrame(preparePaths(paths),matrix,800,480);
function drawing(frame,options={}){
  const lights=[],strokes=[],labels=[],dashes=[],cleared=[];
  const ctx={
    save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},arc(){},fill(){},fillRect(){},
    clearRect(...rect){cleared.push(rect);},
    stroke(){strokes.push(this.strokeStyle);},
    setLineDash(d){if(d.length)dashes.push(d);},
    createLinearGradient(...direction){
      lights.push(direction);
      return {addColorStop(){}};
    },
    fillText(text){labels.push(text);},
    measureText(text){return {width:7*text.length};}
  };
  paintFrame(ctx,frame,{tubes:true,labels:false,...options});
  return {lights,strokes,labels,dashes,cleared};
}

test('a luz segue a normal em tela e mantém as cores, os traçados de revisão e o toque nas redes',()=>{
  const paths=Object.entries(networkStyles).map(([kind,{bright}],i)=>({
    kind,id:kind,color:bright,points:[[100,30+i*60],[600,30+i*60]],dash:i===0
  }));
  const frame=screen([...paths,{kind:'roads',points:[[300,0],[300,440]],color:'#eee'}]);
  const initial=structuredClone(frame);
  const {lights,strokes,dashes}=drawing(frame);
  assert.equal(lights.length,paths.length);
  for(const [i,path] of paths.entries()){
    assert.ok(strokes.includes(path.color));
    const [x,y,u,v]=lights[i];
    assert.equal(x,u);
    assert.equal((y+v)/2,path.points[0][1]);
    const hit=inspectPoint(frame,[200,path.points[0][1]]);
    assert.equal(hit.item.kind,path.kind);
    assert.equal(hit.offset,0);
  }
  assert.equal(dashes.length,1);
  assert.deepEqual(frame,initial);
  assert.equal(drawing(frame,{tubes:false}).lights.length,0);
});

test('no cruzamento, o dispositivo fictício mantém o ponto de inspeção e o rótulo curto',()=>{
  const line={id:'a',kind:'agua',trialKind:'utility',color:'#32efaf',points:[[120,50],[120,320]]};
  const node={...line,id:'n',marker:true,trialKind:'node',label:'Registro AG08 · fictício',points:[[120,200]]};
  const frame=screen([line,node]);
  const {labels}=drawing(frame,{labels:true});
  assert.deepEqual(labels,['AG08']);
  assert.equal(inspectPoint(frame,[120,200]).item.id,node.id);
  const hidden=screen([]);
  const empty=drawing(hidden,{labels:true});
  assert.deepEqual(empty.cleared,[[0,0,800,480]]);
  assert.equal(empty.strokes.length+empty.labels.length,0);
  assert.equal(inspectPoint(hidden,[120,200]).item,undefined);
});
