import test from 'node:test';
import assert from 'node:assert/strict';
import {availableControls,controlsCSV,importControls,removeControl,saveControl,validateVisionControls} from '../src/visionControls.js';

const project={name:'Teste',sections:[],mapReference:{
  coordinateMode:'meters',minX:230000,minY:7920000,ratio:1,scale:2,metersPerUnit:0.5,crs:'SA-SIR-23S'}};
const input={name:' P-01 ',easting:'233.328,1804',northing:'7923683.495',elevation:'910,158'};
const local={...project,mapReference:{...project.mapReference,crs:null,minX:0,minY:0}};
const withRef=(data,overrides)=>({...data,mapReference:{...data.mapReference,...overrides}});

test('salvar, corrigir e remover preserva os demais dados da obra, o id e o sistema original',()=>{
  const stored=saveControl(project,input);
  assert.equal(project.visionControls,undefined);
  const [point]=availableControls(stored);
  assert.deepEqual(point,{id:point.id,crs:'SA-SIR-23S',name:'P-01',easting:233328.1804,northing:7923683.495,elevation:910.158});
  const next=saveControl(stored,{...input,elevation:'',easting:'233328,301'},point.id);
  assert.equal(availableControls(next)[0].id,point.id);
  assert.equal(availableControls(next)[0].elevation,null);
  assert.equal(availableControls(next)[0].easting,233328.301);
  assert.equal(availableControls(stored)[0].easting,233328.1804);
  assert.deepEqual(removeControl(next,point.id),{...project,visionControls:[]});
  assert.throws(()=>removeControl(next,'missing'),/removido/);
  assert.throws(()=>saveControl(next,input,'undefined'),/mudou/);
});

test('trocar a projeção não apaga os marcos nem impede abrir a obra atual ou restaurar a original',()=>{
  const stored=saveControl(project,input);
  assert.equal(availableControls(withRef(stored,{minX:237000})).length,1);
  for(const crs of ['EPSG:31982','EPSG:31983',null]){
    const changed=withRef(stored,{crs});
    assert.equal(validateVisionControls(changed),changed);
    assert.deepEqual(availableControls(changed),[]);
    assert.throws(()=>saveControl(changed,input,stored.visionControls[0].id),/mudou/);
  }
  const removed={...stored,mapReference:null};
  assert.equal(validateVisionControls(removed),removed);
  assert.deepEqual(availableControls(removed),[]);
  const canonical=saveControl(withRef(project,{crs:'SIRGAS2000.UTM-23S'}),input);
  assert.equal(availableControls(withRef(canonical,{crs:null,fieldCrs:'EPSG:31983'})).length,1);
});

test('sistema local exige a mesma origem, escala e código e aceita cota nula, negativa ou zero',()=>{
  const stored=saveControl(local,{name:'Marco local',easting:'-3,4',northing:'0',elevation:'-0.07'});
  const [point]=availableControls(stored);
  assert.equal(point.easting,-3.4);
  assert.equal(point.elevation,-0.07);
  for(const patch of [{minX:1},{minY:1},{scale:1,metersPerUnit:1},{crs:'DESCONHECIDO'},{fieldCrs:'EPSG:31983'}]){
    assert.equal(availableControls(withRef(stored,patch)).length,0);
  }
  assert.throws(()=>saveControl({...project,mapReference:null},input),/metros/);
  assert.throws(()=>saveControl(withRef(project,{scale:0}),input),/metros/);
  assert.throws(()=>saveControl(project,point),/UTM/);
});

test('rejeita cabeçalhos errados, números vazios e trocas de fuso antes de qualquer alteração',()=>{
  const stored=saveControl(project,input);
  const initial=JSON.stringify(stored);
  for(const bad of ['','nome;leste;norte','nome;leste;leste\nX;250000;7900000','nome;norte;cota\nX;250000;7900000',
    'nome;leste;norte\nA;255555;7990222\nB;;7923444','nome;leste;norte\nA;255.5.5;7990222',
    'nome;leste;norte;crs\nA;255555;7990222;EPSG:31982',
    'nome;leste;norte\nA;7923683;233328','nome;leste;norte\n"sem fim;255555;7990222',
    'nome;leste;norte\nP-01;255555;7923600','nome;leste;norte\nA;255555;7990222\nZ;255555;7990222']){
    assert.throws(()=>importControls(stored,bad));
    assert.equal(JSON.stringify(stored),initial);
  }
});

test('CSV brasileiro, aspas internas, valores sem cota, ordem de colunas e arquivo exportado conservam as coordenadas',()=>{
  const text='\uFEFFNome;Norte (m);Leste (m);Cota\r\n"Marco ""A"";Via";7923683,495;233328,1804;\r\nPorta;7923685;233328;0\r\n';
  const stored=importControls(project,text);
  const [first,second]=stored.visionControls;
  assert.equal(first.name,'Marco "A";Via');
  assert.equal(first.easting,233328.1804);
  assert.equal(first.northing,7923683.495);
  assert.equal(first.elevation,null);
  assert.equal(second.elevation,0);
  const csv=controlsCSV(availableControls(stored));
  assert.match(csv,/SA-SIR-23S/);
  const read=importControls(project,csv);
  const values=data=>data.visionControls.map(({id,...fields})=>fields);
  assert.deepEqual(values(read),values(stored));
  assert.throws(()=>importControls(local,csv),/sistema/);
  assert.equal(importControls(project,'name,easting,northing\nM1,233328.1804,7923683.495').visionControls[0].easting,first.easting);
});

test('a planilha neutraliza fórmulas de texto e mantém coordenadas numéricas negativas',()=>{
  const points=importControls(local,'nome;leste;norte\n=1+2;-2,55;4,21').visionControls;
  const text=controlsCSV(points);
  assert.match(text,/"'=1\+2";-2,55;4,21/);
  assert.throws(()=>importControls(withRef(local,{minY:5}),text),/sistema/);
});

test('restaurações antigas sem catálogo permanecem válidas e registros adulterados são rejeitados',()=>{
  assert.equal(validateVisionControls(project),project);
  const [point]=saveControl(project,input).visionControls;
  for(const entries of [null,'',{},[null],[point,point],[{...point,name:''}],[{...point,id:null}],
    [{...point,northing:Infinity}],[{...point,crs:null}],[{...point,crs:'EPSG:4326'}],[{...point,elevation:'910'}]]){
    assert.throws(()=>validateVisionControls({...project,visionControls:entries}));
  }
});
