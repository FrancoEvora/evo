import test from 'node:test';
import {routeLine,locateRoute} from '../src/visionNavigation.js';
import assert from 'node:assert/strict';
import {firstGuideObject,monitorVision} from '../src/visionAuto.js';
import {classifyVisionPosition} from '../src/visionLocation.js';
import {metersToPlan,unprojectGPS} from '../src/geoReference.js';

const mapReference={coordinateMode:'meters',minX:236400,minY:7924900,scale:2,ratio:1,metersPerUnit:.5,crs:'SA-SIR-23S'};
const site={mapReference,sourceExtent:[236400,7924900,236500,7925000]};
const gps=(at,accuracy=3,age=0)=>({timestamp:Date.now()-age,coords:{
  ...(at==='site'?{latitude:-18.75,longitude:-47.50}:{latitude:-18.91,longitude:-48.26}),accuracy
}});
function harness(data=site){
  const win=new EventTarget(),doc=new EventTarget(),watch=new Map(),timers=new Map(),events=[];
  let seq=0;
  Object.assign(win,{document:doc,navigator:{geolocation:{
    watchPosition(on,error,options){
      assert.equal(options.maximumAge,0);assert.ok(options.enableHighAccuracy);
      const id=seq++;watch.set(id,{on,error});return id;
    },
    clearWatch:id=>watch.delete(id)
  }},setTimeout:(fn,ms)=>{const id=seq++;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)});
  const close=monitorVision(data,msg=>events.push(msg),win);
  return {win,doc,watch,events,close,timers,latest:()=>events.at(-1),sensor:()=>[...watch.values()][0]};
}

test('Troca automática em ambos os sentidos, GPS antigo e sinal fraco em campo',()=>{
 const h=harness(),w=h.sensor();assert.equal(h.latest().mode,'waiting');
 w.on(gps('office'));assert.equal(h.latest().mode,'remote');assert.equal(h.latest().fix,undefined);
 w.on(gps('site'));assert.equal(h.latest().mode,'field');assert.ok(h.latest().fix);
 w.on(gps('office',5,5000));assert.equal(h.latest().mode,'field');
 w.on(gps('site',45));assert.equal(h.latest().mode,'field');assert.equal(h.latest().fix,undefined);
 w.on(gps('site'));assert.ok(h.latest().fix);
 const expiry=[...h.timers.values()][0];assert.ok(expiry.ms<=10001);expiry.fn();
 assert.equal(h.latest().mode,'field');assert.ok(!h.latest().fix);
 w.on(gps('office'));assert.equal(h.latest().mode,'remote');assert.ok(!h.latest().fix);
 h.close();assert.equal(h.watch.size,0);
});
test('Não acessa sensores fora da tela, retoma uma vez e ignora respostas tardias',()=>{
 const h=harness(),old=h.sensor();old.on(gps('site'));
 h.win.dispatchEvent(new Event('manny-background'));
 assert.equal(h.watch.size,0);assert.equal(h.timers.size,0);assert.equal(h.latest().fix,undefined);
 old.on(gps('office'));assert.equal(h.latest().mode,'field');
 h.win.dispatchEvent(new Event('manny-foreground'));h.doc.dispatchEvent(new Event('visibilitychange'));
 assert.equal(h.watch.size,1);assert.notEqual(old,h.sensor());
 old.error({code:1});h.sensor().on(gps('site'));assert.ok(h.latest().fix);
 h.doc.hidden=true;h.doc.dispatchEvent(new Event('visibilitychange'));assert.equal(h.watch.size,0);
 h.close();h.doc.hidden=false;h.win.dispatchEvent(new Event('pageshow'));assert.equal(h.watch.size,0);
});
test('Sem permissão ou referência, simulação explícita sem marcar o usuário fora da obra',()=>{
 const h=harness();h.sensor().error({code:1});
 assert.equal(h.latest().mode,'remote');assert.equal(h.latest().unverified,true);
 assert.match(h.latest().reason,/não autorizada/);assert.equal(h.watch.size,0);h.close();
 const empty=harness({});assert.equal(empty.watch.size,0);assert.equal(empty.latest().mode,'remote');empty.close();
 const slow=harness();[...slow.timers.values()][0].fn();assert.equal(slow.latest().mode,'remote');
 slow.sensor().on(gps('site'));assert.equal(slow.latest().mode,'field');slow.close();
});
test('Escolhe o traçado mais próximo e respeita a escolha explícita de uma ordem',()=>{
 const items=[{id:'a',serviceId:'1',points:[[50,49],[50,100]]},{id:'b',serviceId:'1',points:[[9,0],[9,45]]},{id:'c',serviceId:'2',points:[[1,1],[1,20]]}];
 const fix={easting:1,northing:5};
 assert.equal(firstGuideObject(items,{},fix).id,'c');
 assert.equal(firstGuideObject(items,{sectionId:'1'},fix).id,'b');
 assert.equal(firstGuideObject(items,{navTarget:'a'},fix).id,'a');
 assert.equal(firstGuideObject(items,{sectionId:'inativo'},fix),undefined);
});
test('O espaço vazio entre pranchas afastadas não abre a câmera',()=>{
 const boxes={mapReference,sourceExtent:[236400,7924900,239400,7925000],
   roads:[236400,239400].map(x=>({points:[[x,7924900],[x,7925000]].map(p=>metersToPlan(mapReference,p))}))};
 const point=x=>({coords:{...unprojectGPS(mapReference,[x,7924950]),accuracy:3},timestamp:Date.now()});
 assert.equal(classifyVisionPosition(boxes,point(237900)).mode,'remote');
 assert.equal(classifyVisionPosition(boxes,point(239370)).mode,'field');
});
test('No início de um polígono o GPS não confunde a partida com a chegada',()=>{
 const r=routeLine({points:[[0,0],[100,0],[100,50],[0,50]],closed:true});
 const fix={source:'gps',easting:0,northing:.00002,accuracy:4};
 assert.equal(locateRoute(r,fix).remaining,300);
 assert.equal(locateRoute(r,fix).near,false);
 assert.equal(locateRoute(r,{...fix,easting:1,northing:0},undefined,296).near,true);
 assert.equal(locateRoute(r,{...fix,northing:9}).remaining,9);
});
