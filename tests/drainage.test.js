import test from 'node:test';
import assert from 'node:assert/strict';
import {drainRecords,drainSearch,drainLabels,drainFacts,drainSize} from '../src/drainage.js';

function item(handle,points,kind,label,annotation={},fileId='base'){
 return {item:{id:fileId+'-'+handle,points,source:{objectId:handle,fileId},drainage:{kind,label,...annotation}}};
}
const segment={pairId:'A+B',diameterMm:600,from:'PV1',to:'CP1',fromObjectId:'P',toObjectId:'C',lengthMeters:50,slope:.008};
const typical={diameterMm:400,slope:.03};
const entries=[
 item('P',[[200,200]],'PV','PV-1'),item('C',[[250,200]],'CP','CP1'),
 item('A',[[200,201],[250,201]],'TUBO','C1.1',segment),
 item('B',[[250,199],[200,199]],'TUBO','C1.1',segment),
 item('D',[[240,196]],'GRELHA','BL-001',{localLabel:true,typical}),
 item('E',[[240,196],[250,200]],'RAMAL',null,{from:'BL-001',to:'CP1',fromObjectId:'D',toObjectId:'C',typical}),
 item('F',[[200,200]],'PV','PV-1',{duplicateOf:'P'}),
 item('G',[[208,202]],'GRELHA','BL-010',{localLabel:true,typical})
];
test('A planta acompanha a BL até a caixa e une as duas bordas de cada manilha uma vez',()=>{
 const records=drainRecords(entries);
 assert.equal(records.length,6);
 const bl=drainSearch(records,'BL1')[0];
 const [ramal]=bl.links;
 const cp=ramal.links.find(o=>o.d.kind==='CP');
 assert.equal(cp.links.length,2);
 const tube=cp.links.find(o=>o.d.kind==='TUBO');
 assert.deepEqual(tube.indices,[2,3]);
 assert.deepEqual(tube.points,[[200,200],[250,200]]);
 assert.deepEqual(tube.links.map(l=>l.d.label),['PV-1','CP1']);
 assert.equal(drainSearch(records,'pv1').length,1);
 assert.equal(drainSearch(records,'CP-1').length,1);
});
test('O detalhe típico não cria diâmetro individual ou quantidade de projeto no ramal',()=>{
 const records=drainRecords(entries);
 assert.equal(drainSearch(records,'Ø400').length,0);
 assert.equal(drainSearch(records,'DN 600 mm').length,1);
 assert.equal(drainSearch(records,'','600').length,1);
 assert.equal(drainSearch(records,'BLD').length,2);
 assert.equal(drainSearch(records,'BL-001').length,1);
 assert.equal(drainSearch(records,'boca de lobo').length,2);
 assert.equal(drainSize(drainSearch(records,'','RAMAL')[0].d),'Diâmetro a confirmar');
 assert.equal(drainFacts({...segment,kind:'TUBO'}).find(([k])=>k==='Declividade')[1],'0,80% · 0,0080 m/m');
});
test('IDs CAD de arquivos diferentes e revisões substituídas permanecem isolados',()=>{
 const other=item('P',[[5,10]],'PV','PV-1',{},'other');
 const records=drainRecords([...entries,other]);
 assert.equal(records.find(r=>r.file==='other').links.length,0);
 other.item.source.supersededBy='new';
 assert.equal(drainRecords([other]).length,0);
});
test('Destaque das bocas de lobo dá prioridade aos códigos locais mesmo com a planta afastada',()=>{
 const records=drainRecords(entries);
 const labels=drainLabels(records,{width:1200,height:800},{x:0,y:0},1,null,'GRELHA');
 assert.ok(labels.length>0);
 assert.ok(labels.every(l=>l.text.startsWith('BL-')));
});
test('Códigos repetidos na planta mantêm as duas ligações e admitem busca pelo perfil',()=>{
 const alt=item('H',[[245,210],[280,205]],'TUBO','C1.1',{pairId:'H+I',profileCode:'C1.2',diameterMm:1200});
 const records=drainRecords([...entries,alt]);
 assert.equal(drainSearch(records,'C1.1').length,2);
 assert.equal(drainSearch(records,'C1.2')[0].d.diameterMm,1200);
});
