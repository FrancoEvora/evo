import test from 'node:test';
import assert from 'node:assert/strict';
import {hydraulicIndex,flowSummary} from '../src/hydraulics.js';
import {drainRecords,pipeGuideId} from '../src/drainage.js';
import {emptyProject,validateData} from '../src/model.js';
import {createStreetTrial} from '../scripts/streetTrialProject.js';
import {withTrialNetworks} from '../src/trialNetworks.js';
import {unprojectGPS} from '../src/geoReference.js';

const project=(...cadDetails)=>({...emptyProject('Ensaio'),cadDetails,
  mapReference:{coordinateMode:'meters',minX:0,minY:0,scale:1,metersPerUnit:1,ratio:1}});
const item=(id,semantic,points=[[100,200],[150,200]],drainage)=>({
  id,name:id,semantic,points,drainage,
  source:{fileId:'f',objectId:id,format:'dwg',sourceType:points.length===1?'structure':'drawing',revision:1}
});
const guide=data=>pipeGuideId(drainRecords(data.cadDetails.map(item=>({item}))).find(r=>r.d.kind==='TUBO'));
const values=({flow,fall,grade})=>[flow,fall,grade];

function pair(){
  const d={kind:'TUBO',label:'C1.1',pairId:'A+B',objectIds:['A','B'],diameterMm:600,lengthMeters:50,
    profileFrom:'PV1',profileTo:'PV2',from:'PV1',to:'PV2',fromObjectId:'P',toObjectId:'Q',slope:.02};
  return project(
    item('P','drenagem',[[100,200]],{kind:'PV',label:'PV1'}),
    item('Q','drenagem',[[150,200]],{kind:'PV',label:'PV2'}),
    item('A','drenagem',[[100,200.3],[150,200.3]],{...d}),
    item('B','drenagem',[[150,199.7],[100,199.7]],{...d})
  );
}

test('bordas opostas e eixo da guia mantêm o mesmo sentido físico do perfil',()=>{
  for(const reversed of [false,true]){
    const data=pair();
    if(reversed)data.cadDetails.reverse();
    const original=structuredClone(data);
    const index=hydraulicIndex(data),axis=index.get(guide(data));
    assert.deepEqual(values(index.get('A')),[1,1,.02]);
    assert.deepEqual(values(index.get('B')),[-1,-1,.02]);
    assert.deepEqual(values(axis),[1,1,.02]);
    assert.deepEqual([axis.first,axis.last],['PV1','PV2']);
    assert.equal(flowSummary(index.get('B')),flowSummary(axis));
    assert.deepEqual(data,original);
  }
});

test('perfil divergente ou declividades incompatíveis entre bordas pedem conferência',()=>{
  for(const patch of [
    ([,,a,b])=>{a.drainage.profileTo=b.drainage.profileTo='PV3';},
    ([,,,b])=>{b.drainage.slope=.03;}
  ]){
    const data=pair();
    patch(data.cadDetails);
    const index=hydraulicIndex(data);
    for(const id of ['A','B',guide(data)]){
      const info=index.get(id);
      assert.equal(info.conflict,true);
      assert.equal(info.flow,0);
      assert.equal(info.fall,0);
    }
  }
});

test('divergência do percentual entre perfil e planta preserva o sentido confirmado e oculta o valor',()=>{
  const data=pair();
  for(const edge of data.cadDetails.slice(2))edge.drainage.profileSlope=.01;
  const axis=hydraulicIndex(data).get(guide(data));
  assert.equal(axis.conflict,true);
  assert.deepEqual(values(axis),[1,1,null]);
  assert.doesNotMatch(flowSummary(axis),/%/);
});

test('destinos indistinguíveis na planta impedem escolher uma orientação pelo desenho',()=>{
  const data=pair();
  data.cadDetails[1].points=[[100,200]];
  const info=hydraulicIndex(data).get(guide(data));
  assert.equal(info.flow,0);
  assert.equal(info.fall,0);
});

test('detalhe típico de um ramal entre boca de lobo e poço não define sua declividade',()=>{
  const data=project(
    item('BL','drenagem',[[100,195]],{kind:'GRELHA',label:'BL-001'}),
    item('P','drenagem',[[100,200]],{kind:'PV',label:'PV1'}),
    item('R','drenagem',[[100,195],[100,200]],{kind:'RAMAL',from:'BL-001',to:'PV1',
      fromObjectId:'BL',toObjectId:'P',typical:{slope:.03,diameterMm:400}})
  );
  assert.deepEqual(values(hydraulicIndex(data).get('R')),[0,0,null]);
});

test('água e esgoto guardam fluxo e queda independentes só na geometria e revisão confirmadas',()=>{
  const data=project(item('A','agua'),item('B','esgoto',[[100,210],[150,210]]));
  const index=hydraulicIndex(data);
  data.networkFlows={};
  for(const id of ['A','B']){
    const info=index.get(id);
    assert.deepEqual(values(info),[0,0,null]);
    assert.ok(info.editKey);
    data.networkFlows[info.editKey]={flow:1,fall:-1,grade:.005};
  }
  assert.equal(Object.keys(data.networkFlows).length,2);
  const saved=validateData(JSON.parse(JSON.stringify(data)));
  for(const id of ['A','B'])assert.deepEqual(values(hydraulicIndex(saved).get(id)),[1,-1,.005]);
  saved.cadDetails[0].points[1][0]+=2;
  saved.cadDetails[1].source.revision++;
  for(const id of ['A','B'])assert.deepEqual(values(hydraulicIndex(saved).get(id)),[0,0,null]);
});

test('outras redes, pontos, contornos e arquivos substituídos ficam fora do índice',()=>{
  const data=project(...['energia','rede','telecom','viario'].map(k=>item(k,k)),
    item('PV','esgoto',[[110,200]]),{...item('contorno','agua',[[0,0],[1,0],[1,1],[0,0]]),closed:true},
    item('antiga','agua'));
  data.cadDetails.at(-1).source.supersededBy='nova';
  assert.equal(hydraulicIndex(data).size,0);
});

test('teste de rua mostra sentidos simulados apenas nas redes hidráulicas',()=>{
  const crs='EPSG:32728',coordinates=[500000,500080].map(e=>{
    const {longitude,latitude}=unprojectGPS(crs,[e,9000000]);
    return [longitude,latitude];
  });
  const data=withTrialNetworks(createStreetTrial({name:'Ensaio',street:'Via fictícia',coordinates,crs}));
  const index=hydraulicIndex(data);
  for(const semantic of ['agua','esgoto','drenagem']){
    const line=data.cadDetails.find(o=>o.semantic===semantic&&o.points.length>1&&o.drainage?.kind!=='RAMAL');
    const info=index.get(line.id);
    assert.equal(info.simulated,true);
    assert.equal(info.flow,semantic==='agua'?-1:1);
    assert.equal(info.fall,1);
    assert.ok(info.grade>0);
  }
  for(const item of data.cadDetails.filter(o=>['energia','rede'].includes(o.semantic)))assert.equal(index.has(item.id),false);
});

test('LandXML de água conserva fluxo contrário à queda e não deduz fluxo pelas cotas',()=>{
  const network={network:'Adutora',networkType:'water'};
  function part(id,points,props){
    const row=item(id,'agua',points);
    row.properties={...network,...props};
    row.source.format='landxml';
    return row;
  }
  const a={refPipe:'T',elevationMeters:10,flowDir:'in'},b={refPipe:'T',elevationMeters:9,flowDir:'out'};
  const tube=part('T',[[100,200],[150,200]],{refStart:'A',refEnd:'B'});
  Object.assign(tube.source,{sourceType:'pipe',sourceLengthMeters:50});
  const data=project(part('A',[[100,200]],{inverts:[a]}),part('B',[[150,200]],{inverts:[b]}),tube);
  const info=hydraulicIndex(data).get('T');
  assert.deepEqual(values(info),[-1,1,.02]);
  assert.match(flowSummary(info),/Fluxo B → A.*Queda A → B.*2,00%/);
  delete a.flowDir;
  delete b.flowDir;
  assert.deepEqual(values(hydraulicIndex(data).get('T')),[0,1,.02]);
});

test('um dispositivo duplicado ou com nome incompatível impede uma seta de projeto',()=>{
  for(const duplicate of [true,false]){
    const data=pair();
    if(duplicate)data.cadDetails.push({...data.cadDetails[0],id:'outro'});
    else data.cadDetails[0].drainage.label='PV99';
    const info=hydraulicIndex(data).get(guide(data));
    assert.ok(info.conflict);
    assert.equal(info.flow,0);
  }
});
