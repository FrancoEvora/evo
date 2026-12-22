import test from 'node:test';
import assert from 'node:assert/strict';
import {createStreetTrial} from '../scripts/streetTrialProject.js';
import {validateData} from '../src/model.js';
import {canLocate} from '../src/geoRecords.js';
import {unprojectGPS,planToMeters} from '../src/geoReference.js';
import {distance} from '../src/roads.js';
import {drawingSources} from '../src/drawingSources.js';
import {planCatalog} from '../src/planCad.js';
import {drainRecords,drainSearch,pipeGuideId} from '../src/drainage.js';
import {drainPoints,validDrainPoint} from '../src/drainPoints.js';
import {calculateTakeoff,takeoffInventory} from '../src/takeoff.js';
import {visionLayers} from '../src/visionLayers.js';

// Invent the entire route in metres, with two bends and unequal spans.
const crs='EPSG:32728';
const axis=[[0,0],[47,0],[47,75],[246,75]].map(([x,y])=>[500000+x,9000000+y]);
const coordinates=axis.map(p=>{
  const {longitude,latitude}=unprojectGPS(crs,p);
  return [longitude,latitude];
});
const input={name:'Ensaio',location:'Ambiente virtual',street:'Via simulada',
  sourceUrl:'https://example.invalid/eixo',coordinates,crs};
const project=()=>validateData(JSON.parse(JSON.stringify(createStreetTrial(input))));
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' ≠ '+b);

test('ensaio preserva o eixo georreferenciado e separa as duas fontes sem criar arquivos ou serviços',()=>{
  const data=project(),[road]=data.roads;
  assert.equal(data.demo,false);
  assert.equal(data.roads.length,1);
  assert.equal(road.name,input.street);
  assert.deepEqual(data.visionTrial,{version:1,roadId:road.id,street:input.street,sourceUrl:input.sourceUrl,width:7});
  for(const key of ['sections','entries','files','resources','expenses','lots'])assert.deepEqual(data[key],[]);
  assert.equal(canLocate(data),true);
  assert.equal(data.mapReference.crs,crs);
  assert.equal(road.points.length,axis.length);
  for(const [i,p] of road.points.entries())near(distance(planToMeters(data.mapReference,p),axis[i]),0);
  assert.deepEqual(drawingSources(data).map(s=>s.discipline),['urbanismo','drenagem']);
  assert.ok(Buffer.byteLength(JSON.stringify(data))<70000);
});

test('quantitativos contam cada par de bordas uma vez e mantêm a extensão total entre curvas',()=>{
  const data=project(),{rows,skipped}=takeoffInventory(data);
  assert.equal(skipped,0);
  const pipes=rows.filter(row=>row.layer==='TUBO');
  assert.equal(pipes.length,13);
  assert.equal(calculateTakeoff(pipes).target,321);
  for(const {item,pair,quantity} of pipes){
    assert.equal(item.drainage.pairId,pair.drainage.pairId);
    assert.equal(item.drainage.diameterMm,600);
    assert.ok(quantity>0&&quantity<=28);
    near(quantity,item.drainage.lengthMeters);
    for(const [i,p] of item.points.entries())near(distance(p,pair.points[i])*data.mapReference.metersPerUnit,.6);
  }
  for(const layer of ['PV','GRELHA','RAMAL']){
    const group=rows.filter(row=>row.layer===layer);
    assert.equal(group.length,14);
    assert.equal(calculateTakeoff(group).target,layer==='RAMAL'?49:14);
  }
});

test('planta, busca e Vision usam os mesmos dispositivos, ligações e alvos GPS',()=>{
  const data=project(),{entries}=planCatalog(data.roads,data.lots,data.cadDetails);
  const records=drainRecords(entries);
  const guide=visionLayers(data,'guide'),underground=visionLayers(data,'underground');
  assert.equal(underground.length,data.cadDetails.length);
  assert.ok(underground.every(p=>p.kind==='drenagem'));
  assert.equal(guide.filter(p=>p.pipe).length,13);
  assert.equal(drainSearch(records,'BL-001').length,1);
  const center=records.filter(r=>r.d.kind==='PV').map(r=>drainPoints(data,r)[0].xy);
  for(const vertex of axis)assert.ok(center.some(p=>distance(p,vertex)<1e-5));
  for(const [i,r] of records.filter(r=>r.d.kind==='RAMAL').entries()){
    assert.deepEqual(r.links.map(l=>l.d.kind),['GRELHA','PV']);
    const [grate,inlet]=drainPoints(data,r);
    near(distance(grate.xy,inlet.xy),3.5);
    near(distance(inlet.xy,center[i]),0);
    const [x,y]=center[i-1]||center[i],[u,v]=center[i+1]||center[i];
    const side=(u-x)*(grate.xy[1]-inlet.xy[1])-(v-y)*(grate.xy[0]-inlet.xy[0]);
    assert.equal(Math.sign(side),i%2?-1:1);
  }
  for(const r of records.filter(r=>r.d.kind==='TUBO')){
    const pipe=guide.find(p=>p.id===pipeGuideId(r));
    const endpoints=drainPoints(data,r);
    assert.equal(r.links.length,2);
    assert.deepEqual(pipe.points,endpoints.map(p=>p.xy));
    for(const [i,p] of endpoints.entries()){
      assert.ok(validDrainPoint(data,p));
      near(distance(p.xy,drainPoints(data,r.links[i])[0].xy),0);
    }
  }
});

test('recusa eixos degenerados ou incompatíveis com o fuso informado',()=>{
  assert.throws(()=>createStreetTrial({...input,coordinates:[coordinates[0],coordinates[0]]}),/distintos/);
  assert.throws(()=>createStreetTrial({...input,crs:'EPSG:32729'}),/fuso/);
  assert.throws(()=>createStreetTrial({...input,crs:'EPSG:4326'}),/UTM/);
});
