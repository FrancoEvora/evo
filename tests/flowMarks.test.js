import {test} from 'node:test';
import assert from 'node:assert/strict';
import {flowMarks} from '../src/flowMarks.js';
import {routeLine,paintRibbon} from '../src/visionNavigation.js';
import {preparePaths,projectFrame} from '../src/visionFrame.js';
import {visionLayers} from '../src/visionLayers.js';
import {emptyProject} from '../src/model.js';
import {hydraulicIndex} from '../src/hydraulics.js';

const trace=(id,flow,fall,y=75)=>({item:{id,hydraulic:{flow,fall,grade:.0072}},lines:[[[-50,y],[300,y]]]});
const sense=arrow=>Math.sign(arrow[1][0]-arrow[0][0]);

test('percentual segue a queda, mesmo quando o fluxo é oposto e a linha está cortada',()=>{
 const [mark]=flowMarks([trace('a',-1,1)],200,150);
 assert.equal(mark.x,100);
 assert.equal(sense(mark.shaft),-1);
 assert.equal(sense(mark.badge.fall),1);
 assert.equal(mark.badge.text,'0,72%');
});

test('a etiqueta acompanha a rede e evita cobrir a linha vizinha e os códigos dos dispositivos',()=>{
 const occupied=[[75,63,125,87]];
 const result=flowMarks([trace('a',1,1),trace('b',1,1,52)],200,150,1,occupied);
 const a=result.find(m=>m.item.id==='a');
 assert.ok(a.x>125||a.x<75);
 assert.notEqual(a.badge.y,52);
 assert.equal(result.length,2);
});

test('sem perfil não há indicação fictícia, uma queda sozinha não cria fluxo',()=>{
 const a=trace('a',0,0);a.item.hydraulic.grade=null;
 assert.deepEqual(flowMarks([a],200,150),[]);
 const [b]=flowMarks([trace('b',0,1)],200,150);
 assert.ok(!b.shaft);
 assert.equal(sense(b.badge.fall),1);
 const level=trace('c',1,0);level.item.hydraulic.grade=0;
 const [c]=flowMarks([level],200,150);
 assert.ok(!c.badge.fall);
 assert.equal(c.badge.text,'0,00%');
});

test('guia em sentido inverso e mudança da perspectiva conservam o fluxo físico cadastrado',()=>{
 const data=emptyProject('Rede');
 data.mapReference={coordinateMode:'meters',minX:0,minY:0,scale:1,metersPerUnit:1,ratio:1};
 data.cadDetails=[{id:'agua',name:'Teste',semantic:'agua',points:[[110,100],[210,100]],source:{fileId:'agua',objectId:'1'}}];
 data.networkFlows={[hydraulicIndex(data).get('agua').editKey]:{flow:1,fall:-1,grade:.01}};
 const paths=preparePaths(visionLayers(data,'guide'));
 const reversed=routeLine(paths[0],true);
 assert.equal(reversed.points[0][0],150);
 assert.equal(paths[0].points[0][0],50);
 for(const sign of [1,-1]){
   const h=[sign,0,sign===1?0:200,0,1,80-paths[0].points[0][1],0,0,1];
   const frame=projectFrame(paths,h,200,160),[mark]=flowMarks(frame.objects,200,160);
   assert.equal(sense(mark.shaft),sign);
   assert.equal(sense(mark.badge.fall),-sign);
   // The navigation ribbon has its own arrows and must never cover a main.
   paintRibbon(null,reversed,frame);
 }
});
