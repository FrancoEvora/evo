import test from 'node:test';
import assert from 'node:assert/strict';
import {canLocateSection,nearbyInfrastructure} from '../src/cadLinks.js';
import {byProximity,takeoffInventory} from '../src/takeoff.js';
import {emptyProject} from '../src/model.js';
import {addAreaService,createWorkArea} from '../src/workAreas.js';

function project(){
  const item=(id,points,closed=false)=>({
    id,name:id,points,closed,semantic:closed?'pavimentacao':'drenagem',
    source:{fileId:'base',sha256:'hash',revision:1,objectId:id,layer:closed?'POLIGONO-RUAS':'REDE',
      sourceType:closed?'drawing':points.length===1?'structure':'pipe'}
  });
  const area=(id,x)=>item(id,[[x,0],[x+10,0],[x+10,10],[x,10],[x,0]],true);
  const data={...emptyProject('Obra'),mapReference:{coordinateMode:'meters',minX:0,minY:0,ratio:1,scale:.5,metersPerUnit:2},
    cadDetails:[area('A',0),area('B',30),item('PV',[[5,5]]),item('dentro',[[34,4],[38,4]]),
      item('intervalo',[[20,0]]),item('fora',[[41,5]]),item('cruza',[[25,7],[45,7]])]};
  const next=createWorkArea(data,{name:'Norte',discipline:'Pavimentação',withService:true},{ids:['A','B'],reviewed:true});
  return addAreaService(next,next.workAreas[0].id,{discipline:'Drenagem',confirmed:true,quantity:40,unit:'m'});
}

test('A proximidade respeita o interior e a separação dos contornos, sem ambiguidade entre serviços',()=>{
  const data=project(),before=structuredClone(data);
  for(const s of data.sections){
    assert.ok(canLocateSection(data,s));
    const links=nearbyInfrastructure(data,s,2);
    assert.deepEqual(links.map(l=>[l.detail.id,l.distanceMeters,l.sharedWith]),[
      ['PV',0,null],['dentro',0,null],['cruza',0,null],['fora',2,null]
    ]);
    const rows=takeoffInventory(data).rows;
    assert.deepEqual(byProximity(data,s,rows.filter(r=>r.unit==='un'),0).map(r=>r.id),['PV']);
    assert.deepEqual(byProximity(data,s,rows.filter(r=>r.unit==='m²'),0).map(r=>r.id),['A','B']);
  }
  assert.deepEqual(data,before);
});

test('Outro trecho pode compartilhar proximidade, mas seleção incompleta ou de outra revisão é indisponível',()=>{
  const data=project(),s=data.sections[0];
  data.sections.push({name:'Sul',id:'south',points:[[0,5],[7,5]]});
  const links=nearbyInfrastructure(data,s,0);
  assert.equal(links.find(l=>l.detail.id==='PV').sharedWith,'Sul');
  data.cadDetails[0].source.revision=2;
  assert.equal(canLocateSection(data,s),false);
  data.cadDetails.shift();
  assert.deepEqual(nearbyInfrastructure(data,s,2),[]);
});
