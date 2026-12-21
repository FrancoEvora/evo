import test from 'node:test';
import assert from 'node:assert/strict';
import {drainExportFile,drainExportOptions,selectDrainPoints} from '../src/drainExport.js';

const inlet={kind:'GRELHA',label:'BL-002',fileId:'A',objectId:'F1',slot:'insert',title:'Inserção do bloco',
  xy:[486345.1234,7831234.5677],crsCode:'SA-SIR-23S',crs:'SIRGAS / UTM 23S',latitude:-19.123456789,longitude:-45.123456789};
const center={...inlet,slot:'center',title:'Centro gráfico',xy:[486345.6234,7831234.5677]};
const pipe={...inlet,kind:'TUBO',label:'C2.5',objectId:'B1+B2',slot:'start',title:'Lado PV5'};
const end={...pipe,slot:'end',title:'Lado CP7',xy:[486338.234,7831251.0001]};
const projectName='Obra de referência';

test('A ficha mantém o ponto escolhido e o lote oferece as duas referências da BL',()=>{
  assert.deepEqual(drainExportOptions([center]),[]);
  const points=[inlet,center,pipe,end];
  assert.deepEqual(drainExportOptions(points),['insert','center','all']);
  assert.deepEqual(selectDrainPoints(points,'center'),[center,pipe,end]);
  assert.deepEqual(selectDrainPoints(points,'insert'),[inlet,pipe,end]);
  assert.deepEqual(selectDrainPoints(points,'all'),points);
  const mixed=[...points,{...inlet,fileId:'B'}];
  assert.deepEqual(drainExportOptions(mixed),['insert','all']);
  assert.throws(()=>selectDrainPoints(mixed,'center'),/boca de lobo/);
});
test('TXT sem cabeçalho mantém a ordem pedida, ponto decimal, referência, sequência e nenhuma cota',()=>{
  const en=drainExportFile([center],{format:'pend',projectName});
  assert.equal(en.content,'1,486345.623,7831234.568,BL-002_CENTRO_F1\r\n');
  assert.match(en.mime,/^text\/plain/);
  assert.match(en.name,/Obra_de_referencia-BL-002_CENTRO_F1-SA-SIR-23S-PEND.txt$/);
  assert.equal(en.crs.epochUnknown,true);
  const ne=drainExportFile([pipe,end],{format:'pned',first:101,projectName});
  assert.equal(ne.content,'101,7831234.568,486345.123,C2.5_INICIO_B1_B2\r\n102,7831251.000,486338.234,C2.5_FIM_B1_B2\r\n');
  assert.equal(ne.preview,ne.content.split('\r\n')[0]);
});
test('CSV mantém valores numéricos com sinal e neutraliza comandos vindos de nomes CAD',()=>{
  const d={...inlet,label:'  =TEST',sourceName:'\t+1,2\r\nteste.dwg'};
  const csv=drainExportFile([d],{projectName:'@Local; "A"',first:7});
  assert.equal(csv.content[0],'\uFEFF');
  const lines=csv.content.trim().split('\r\n');
  assert.equal(lines.length,2);
  assert.match(lines[1],/^7;"'@Local; ""A"""/);
  assert.ok(lines[1].includes("\"'=TEST\""));
  assert.ok(lines[1].includes("\"'+1,2  teste.dwg\""));
  assert.match(lines[1],/;486345,123;7831234,568;-19,12345679;-45,12345679;/);
  assert.match(lines[1],/SA-SIR-23S/);
  assert.doesNotMatch(csv.content,/31983|altitude/i);
  const txt=drainExportFile([d],{format:'pend'});
  assert.equal(txt.content,'1,486345.123,7831234.568,TEST_INS_F1\r\n');
});
test('Sem UTM válida ou com referências mistas, só o CSV de conferência é permitido',()=>{
  for(const p of [{...inlet,crs:null,crsCode:null},{...inlet,xy:[-1,20]}]){
    const file=drainExportFile([p]);
    assert.equal(file.crs,null);
    assert.match(file.content,/;;;"Referência UTM não validada"/);
    assert.doesNotMatch(file.content,/-19,12345679/);
    assert.throws(()=>drainExportFile([p],{format:'pend'}),/UTM/);
  }
  assert.throws(()=>drainExportFile([center,{...inlet,crsCode:'EPSG:31983',crs:'SIRGAS 2000 / UTM 23S'}],{format:'pned'}),/UTM/);
  assert.equal(drainExportFile([{...inlet,crsCode:null}],{format:'pend'}).crs.code,'SA-SIR-23S');
});
test('Não exporta seleção vazia, coordenadas inválidas nem sequência fora da faixa',()=>{
  assert.throws(()=>drainExportFile([]),/ponto/);
  for(const first of [0,1.5,2147483647])assert.throws(()=>drainExportFile([inlet,pipe],{first}),/número inicial/);
  assert.throws(()=>drainExportFile([inlet,{xy:[NaN,3]}]),/inválidas/);
  assert.throws(()=>drainExportFile([inlet],{format:'xyz'}),/formato/);
});
