import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyVisionPosition as classify} from '../src/visionLocation.js';
import {gpsLocation,validateGeo} from '../src/geoRecords.js';
import {projectGPS,unprojectGPS} from '../src/geoReference.js';

const now=Date.UTC(2026,11,20,18);
const ref={coordinateMode:'meters',minX:236400,minY:7924900,scale:2,ratio:1,metersPerUnit:.5,crs:'SA-SIR-23S'};
const site={mapReference:ref,sourceExtent:[236400,7924900,236500,7925000]};
const read=(coords={},age=0)=>({coords:{latitude:-18.75,longitude:-47.5,accuracy:4,...coords},timestamp:now-age});
const office={latitude:-18.91,longitude:-48.26};
const edge=(dist,accuracy=4)=>read({...unprojectGPS(ref,[236400-dist,7924950]),accuracy});
const result=(position,data=site,prior='')=>classify(data,position,{now,prior});

test('Uberlândia, no fuso 22S, abre simulação da obra 23S sem disponibilizar uma posição de campo',()=>{
 const copy=structuredClone(site);
 for(const accuracy of [4,75,1500]){
   const position=read({...office,accuracy});
   const r=result(position);
   assert.equal(r.mode,'remote');
   assert.equal(r.zone,'22S');
   assert.ok(!('fix' in r)&&!('latitude' in r)&&!('longitude' in r)&&!('distance' in r));
   assert.throws(()=>gpsLocation(site,position,now),/fuso/);
 }
 assert.deepEqual(site,copy);
});
test('Na obra o guia recebe uma leitura real sujeita às validações normais do diário',()=>{
 const position=read({accuracy:15});
 const r=result(position);
 assert.equal(r.mode,'field');assert.equal(r.zone,'23S');assert.equal(r.distance,0);
 assert.deepEqual(validateGeo(r.fix),gpsLocation(site,position,now));
 assert.equal(r.fix.source,'gps');
 assert.equal(result(edge(200)).mode,'field');
 assert.equal(result(read({accuracy:15.01})).mode,'uncertain');
 const confirmed={...site,mapReference:{...ref,crs:null,fieldCrs:'EPSG:31983'}};
 assert.equal(result(position,confirmed).fix.crs,'EPSG:31983');
});
test('O raio de precisão participa do teste de 250 m e há margem para não oscilar na transição',()=>{
 assert.equal(result(edge(240)).mode,'field');
 assert.equal(result(edge(240),site,'remote').mode,'uncertain');
 assert.equal(result(edge(220),site,'remote').mode,'field');
 for(const m of [247,250,253])assert.equal(result(edge(m)).mode,'uncertain');
 assert.equal(result(edge(270,25)).mode,'uncertain');
 const far=result(edge(260));assert.equal(far.mode,'remote');assert.ok(Math.abs(far.distance-260)<.001);
 assert.equal(result(edge(260),site,'field').mode,'uncertain');
 assert.equal(result(edge(300),site,'field').mode,'remote');
 const diagonal=read(unprojectGPS(ref,[236200,7924700]));
 assert.equal(result(diagonal).mode,'remote');assert.equal(result(diagonal).fix,undefined);
});
test('Um ponto logo do outro lado do meridiano não é por si só evidência de estar longe',()=>{
 const [e,n]=projectGPS(ref,{latitude:-18.75,longitude:-47.9998});
 const border={mapReference:{...ref,minX:e,minY:n},sourceExtent:[e,n,e+50,n+50]};
 const near=result(read({longitude:-48.0002}),border);
 assert.equal(near.mode,'uncertain');assert.equal(near.fix,undefined);
 assert.equal(result(read({longitude:-48.01}),border).mode,'remote');
 assert.equal(result(read({longitude:-47.9997}),border).mode,'field');
});
test('Posições vencidas, incompletas e incertezas extremas não habilitam campo nem simulam distância',()=>{
 for(const bad of [null,{},read(office,10001),read({},-2001),read({longitude:181}),
  read({latitude:-92}),read({latitude:null}),read({longitude:NaN}),read({accuracy:0}),read({accuracy:Infinity}),
  read({latitude:0,longitude:0}),read({...office,accuracy:6000}),{...read(),timestamp:'1234'}]){
   const r=result(bad);
   assert.equal(r.mode,'uncertain');assert.equal(r.fix,undefined);
   assert.ok(r.reason);
 }
});
test('Sem origem, projeção ou limites válidos, não há classificação automática mesmo em Uberlândia',()=>{
 for(const data of [{},{mapReference:{...ref,crs:null}},{mapReference:{...ref,minX:0}},
    {...site,sourceExtent:[200,300,800,1000]},{...site,sourceExtent:[0,1,2,0]},
    {...site,mapReference:{...ref,metersPerUnit:200}}]){
   assert.equal(result(read(office),data).mode,'uncertain');
 }
 assert.equal(result(read(),{mapReference:ref}).mode,'field');
});
