import assert from 'node:assert/strict';
import test from 'node:test';
import {demoProject} from '../src/demo.js';
import {enhanceDemo} from '../src/demoCoordination.js';
import {seedSchedule} from '../src/schedule.js';
import {practiceRoutes,practiceView} from '../src/visionPractice.js';
import {inspectPoint} from '../src/visionFrame.js';
import {manualPose} from '../src/visionPose.js';
import {canLocate} from '../src/geoRecords.js';

const sample=()=>enhanceDemo(seedSchedule(demoProject(),'2026-12-18'),'2026-12-18');
test('O ensaio só aceita a demonstração e não altera a obra nem atribui coordenadas de GPS',()=>{
  const data=sample(),copy=structuredClone(data);
  assert.deepEqual(practiceRoutes({...data,demo:false}),[]);
  assert.equal(canLocate(data),false);
  const routes=practiceRoutes(data);
  assert.ok(routes.some(r=>r.item.serviceId==='D01'));
  assert.ok(routes.some(r=>r.item.serviceId==='A01'));
  assert.deepEqual(data,copy);
});
test('Cada trecho abre centralizado sobre o traçado da demo em retrato e paisagem, sem rumo ou posição do aparelho',()=>{
  for(const route of practiceRoutes(sample())){
    for(const [width,height,fov] of [[1280,720,65],[720,1280,40],[1280,460,65],[390,580,44]]){
      const frame=practiceView(route,{width,height,fov});
      assert.equal(frame.objects.length,1);
      const hit=inspectPoint(frame,[width/2,height/2]);
      assert.equal(hit.item.id,route.item.id);
      assert.ok(hit.offset<1e-7);
      assert.ok(Math.hypot(hit.ground[0]-route.point[0],hit.ground[1]-route.point[1])<1e-7);
    }
  }
});
test('O giro relativo usa a orientação inicial e funciona sem bússola absoluta',()=>{
  const [route]=practiceRoutes(sample());
  const options={width:1280,height:720,fov:65};
  const anchor={...manualPose(90,-25),absolute:false};
  const turned=practiceView(route,{...options,anchor,pose:{...manualPose(140,-25),absolute:false}});
  const recentered=practiceView(route,{...options,anchor,pose:anchor});
  assert.notDeepEqual(turned.objects,recentered.objects);
  assert.ok(inspectPoint(recentered,[640,360]).offset<1e-7);
  assert.notDeepEqual(practiceView(route,{...options,turn:15}).objects,practiceView(route,options).objects);
});
