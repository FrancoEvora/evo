import test from 'node:test';
import assert from 'node:assert/strict';
import {networkKind,projectNetworks,readNetworks,updateNetworks,pathShown} from '../src/networks.js';
import {planCatalog} from '../src/planCad.js';
import {visionLayers} from '../src/visionLayers.js';
import {classifyCadFeature} from '../src/cadIntelligence.js';
import {trialScene,virtualObserver,trialAim} from '../src/streetTrial.js';
import {createStreetTrial} from '../scripts/streetTrialProject.js';
import {withTrialNetworks} from '../src/trialNetworks.js';
import {manualPose,gpsMatrix} from '../src/visionPose.js';
import {projectFrame,inspectPoint} from '../src/visionFrame.js';
import {remoteProject,remoteContext} from '../src/visionRemote.js';

const data=createStreetTrial({name:'Teste',street:'Rua piloto',crs:'EPSG:32723',coordinates:[[-45.001,-15],[-44.999,-15]]});
const drawing=withTrialNetworks(data);
const all=['drenagem','agua','esgoto','energia','telecom'];

test('a seleção segue a mesma disciplina na planta, na projeção e no cenário da via',()=>{
  assert.deepEqual(projectNetworks(drawing),all);
  assert.deepEqual(projectNetworks(data),['drenagem']);
  const cad=planCatalog(drawing.roads,drawing.lots,drawing.cadDetails);
  const {paths,route}=trialScene(drawing);
  assert.deepEqual(new Set(paths.filter(p=>p.trialKind==='utility').map(p=>p.kind)),new Set(all.slice(1)));
  const fix=virtualObserver(route),{sight}=trialAim(route,fix,null);
  const h=gpsMatrix({...fix,width:1280,height:720,fov:65,eyeHeight:1.6,pose:manualPose(sight.heading,sight.pitch)});
  const camera=visionLayers(drawing,'project',{pipeAxes:true});
  for(const kind of all){
    const visible=updateNetworks(all,[kind],true);
    const show=k=>!visible.has(k);
    const planItems=cad.entries.filter(e=>show(e.kind)&&e.kind!=='roads');
    assert.ok(planItems.length>1&&planItems.every(e=>e.kind===kind));
    const ar=camera.filter(p=>p.kind!=='roads'&&pathShown(p,show));
    assert.ok(ar.length>1&&ar.every(p=>p.kind===kind));
    const scene=projectFrame(paths.filter(p=>show(p.kind)),h,1280,720,{fix,radius:55});
    const active=scene.objects.filter(o=>o.item.kind);
    assert.ok(active.length>0&&active.every(o=>o.item.kind===kind));
    const [a,b]=active.find(o=>o.lines.length).lines[0];
    const hit=inspectPoint(scene,[(a[0]+b[0])/2,(a[1]+b[1])/2]);
    assert.equal(hit.item.kind,kind);
  }
});

test('um tubo com duas bordas válidas é desenhado uma única vez e mantém o quantitativo',()=>{
  const raw=visionLayers(data,'project');
  const count=data.cadDetails.filter(d=>d.drainage.kind==='TUBO').length/2;
  const guide=visionLayers(data,'guide').filter(p=>p.pipe);
  assert.ok(count>1);
  assert.equal(guide.length,count);
  for(const mode of ['project','underground','inspection']){
    const paths=visionLayers(data,mode,{pipeAxes:true});
    assert.deepEqual(paths.filter(p=>p.pipe),guide);
    assert.ok(paths.every(p=>p.layer!=='TUBO'||p.pipe));
  }
  const {paths,context}=remoteProject(data);
  const backdrop=remoteContext(context,paths,guide[0]);
  assert.equal(backdrop.filter(p=>p.pipe).length,count-1);
  assert.equal(raw.filter(p=>p.layer==='TUBO').length,count*2);
  assert.deepEqual(visionLayers(data,'project'),raw);
});

test('preferências são locais e toleram armazenamento indisponível, inválido ou antigo',()=>{
  const values={a:'["esgoto","telecom","forasteira","sections"]',b:'[]',c:'}'};
  const storage={getItem:key=>values[key]};
  const saved=readNetworks(storage,'a');
  assert.deepEqual(saved,new Set(['esgoto','telecom']));
  const next=updateNetworks(saved,['esgoto'],true);
  assert.deepEqual(next,new Set(['telecom']));
  assert.equal(saved.size,2);
  for(const key of ['b','c','d'])assert.equal(readNetworks(storage,key).size,0);
  assert.equal(readNetworks(null,'a').size,0);
  assert.deepEqual(updateNetworks(all,all,true),new Set());
});

test('a lista não sugere redes com base em divisas, revisões antigas ou linhas ignoradas',()=>{
  const details=[
    {source:{discipline:'drenagem',classification:{role:'reference'}}},
    {semantic:'esgoto',source:{classification:{role:'ignore'}}},
    {semantic:'agua',source:{fileId:'a',revision:1}},
    {semantic:'energia',source:{supersededBy:'e'}},
    {source:{sourceType:'pipe'},properties:{networkType:'sanitary'}}
  ].map(item=>({...item,points:[[1,2],[2,3]]}));
  assert.deepEqual(projectNetworks({cadDetails:details,cadSources:[{fileId:'a',revision:2}]}),['esgoto']);
  assert.equal(networkKind({semantic:'rede',layer:'REDES DIVERSAS'}),'rede');
  for(const layer of ['REDE_TELECOM','Telecomunicações','CABOS FIBRA ÓPTICA','FTTH']){
    const {semantic}=classifyCadFeature({kind:'drawing',layer},'dxf');
    assert.equal(networkKind({semantic,layer}),'telecom');
  }
  assert.equal(networkKind({semantic:'energia',layer:'SUBESTAÇÃO'}),'energia');
});

test('trechos com várias disciplinas e destinos fixados têm visibilidade independente',()=>{
  const show=k=>!['drenagem','agua'].includes(k);
  assert.equal(pathShown({kind:'trecho',discipline:'Drenagem · Água'},show),false);
  assert.equal(pathShown({kind:'trecho',discipline:'Drenagem · Energia'},show),true);
  assert.equal(pathShown({kind:'trecho',discipline:'Sistema viário'},show),true);
  assert.equal(pathShown({kind:'drenagem',pointTarget:{}},show),true);
});
