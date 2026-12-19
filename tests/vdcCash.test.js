import test from 'node:test';
import assert from 'node:assert/strict';
import {buildCashFlow,cashCsv,defaultCash,validateCash} from '../src/vdcCash.js';

const day='2026-12-18';
const row={id:'a',areaId:'north',sectionId:'a',cost:1000,remainingCost:700,start:day,end:'2026-12-24'};
function run({rows=[row],cash={},baseline,entries=[],expenses=[],period='week',asOf=day}={}){
  return buildCashFlow({entries,expenses},{rows},{cash:{...defaultCash(day),...cash},asOf,period,baseline});
}
const exp=(amount,paid=false,date=day,sectionId='a')=>({sectionId,amount,paid,date});
const receipt=(date,amount)=>({id:'fund',date,name:'Capital',amount});
const avulsa={id:'m',kind:'standalone',date:day,state:'approved',amount:200,resources:[{quantity:20,price:1}]};

test('Aberto e pago antes da abertura abatem o orçamento apenas uma vez',()=>{
  const expenses=[exp(100,true,'2026-12-17'),exp(150,false,'2026-12-14')];
  const {totals:t}=run({expenses,cash:{opening:500,receipts:[receipt('2026-12-15',240)]}});
  assert.equal(t.priorPaid,100);assert.equal(t.paid,0);assert.equal(t.priorIncome,240);assert.equal(t.income,0);
  assert.equal(t.pending,150);assert.equal(t.overdue,150);assert.equal(t.accrued,50);
  assert.equal(t.planned,700);assert.equal(t.closing,-400);
});

test('Custo já lançado acima da produção aprovada reduz o saldo futuro e não gera saída dupla',()=>{
  const t=run({expenses:[exp(500,true),exp(160)]}).totals;
  assert.equal(t.paid,500);assert.equal(t.pending,160);assert.equal(t.accrued,0);
  assert.equal(t.planned,340);assert.equal(t.outflow,1000);
  const u=run({expenses:[exp(1200,true)]}).totals;
  assert.equal(u.overrun,200);assert.equal(u.planned,0);assert.equal(u.outflow,1200);
});

test('Orçamento de área compartilhado absorve o que foi lançado em apenas um dos serviços',()=>{
  const rows=[{...row,sharedBudget:true},{...row,id:'b',sectionId:'b',sharedBudget:true}];
  const {totals:t}=run({rows,expenses:[exp(1600)]});
  assert.equal(t.planned,400);assert.equal(t.outflow,2000);assert.equal(t.accrued,0);
});

test('Avulsas usam total declarado prioritariamente e admitem conciliação sem modificar o diário',()=>{
  const entries=[avulsa,{...avulsa,id:'b',amount:null},{...avulsa,id:'c',state:'pending'},{...avulsa,id:'d',state:'rejected'}];
  assert.equal(run({entries}).totals.standalone,220);
  const cash={settlements:[{id:'m',status:'paid'},{id:'b',status:'covered'}]};
  const t=run({entries,cash}).totals;
  assert.equal(t.standalone,0);assert.equal(t.paid,200);
  assert.equal(run({entries,cash:{includeStandalone:false}}).totals.standalone,0);
  assert.equal(run({entries:[{...avulsa,amount:null,resources:[]}]}).partial,true);
  assert.equal(run({cash:{includeAccrued:false}}).totals.accrued,0);
  assert.equal(entries[0],avulsa);
});

test('Aporte tardio no mesmo mês não esconde o pico de déficit diário',()=>{
  const r=run({cash:{opening:200,receipts:[receipt('2026-12-27',1200)]},period:'month'});
  assert.equal(r.rows.length,1);assert.equal(r.totals.closing,400);
  assert.equal(r.totals.firstNegative,day);assert.equal(r.totals.need,800);
  assert.equal(r.totals.lowDate,'2026-12-24');
  assert.equal(r.rows[0].low,-800);
});

test('Prazo em dias desloca pagamentos entre anos. Os centavos não variam com a granularidade',()=>{
  const opts={rows:[{...row,cost:100.03,remainingCost:100.03}],cash:{lag:12},expenses:[exp(9.07)]};
  const w=run(opts),m=run({...opts,period:'month'});
  assert.equal(w.totals.outflow,100.03);assert.equal(m.totals.outflow,100.03);
  assert.equal(w.totals.firstNegative,'2026-12-30');
  assert.equal(m.rows[1].end,'2027-01-05');assert.equal(m.rows[1].opening,m.rows[0].closing);
  assert.equal(w.rows[0].end,'2026-12-20');assert.equal(w.rows[1].start,'2026-12-21');
  assert.equal(m.rows[0].pending,9.07);assert.equal(m.rows[0].planned,26);
});

test('Mobilização e espera usam datas distintas, sem somar extras ao custo total novamente',()=>{
  const r=run({rows:[{...row,cost:1200,remainingCost:1200,idleCost:300,idleDays:3,mobilization:400,start:'2026-12-21'}]});
  assert.equal(r.rows[0].planned,300);assert.equal(r.rows[1].planned,900);
  assert.equal(r.totals.planned,1200);
});

test('Curva comparativa e exportação mantêm datas comuns e a linha de base intacta',()=>{
  const baseline={rows:[{...row,start:'2027-02-01',end:'2027-02-10',cost:900}]};
  const r=run({baseline,period:'month'});
  assert.equal(r.baseline.outflow,900);assert.equal(r.rows.at(-1).baseline,-900);
  assert.equal(r.rows.at(-1).closing,-1000);assert.equal(r.rows.at(-1).end,'2027-02-10');
  assert.match(cashCsv(r),/Saldo da base/);assert.match(cashCsv(r),/-1000,00/);
  assert.equal(baseline.rows[0].cost,900);
});

test('Preços ou datas ausentes geram indicação de projeção parcial e datas extremas não travam',()=>{
  const miss=run({rows:[{...row,start:'',partial:true}]});
  assert.ok(miss.partial);assert.ok(miss.alerts.length);
  assert.equal(run({rows:[]}).partial,true);
  assert.equal(run({rows:[{...row,end:'9998-10-10'}]}).partial,true);
});

test('Validação rejeita saldos com fração de centavo, datas incorretas e entradas repetidas',()=>{
  const cash=defaultCash(day);
  assert.equal(validateCash(undefined),undefined);
  assert.equal(validateCash(cash),cash);
  for(const patch of [{opening:1.003},{lag:-1},{lag:366},{lag:1.5},{start:'2025-02-29'},
    {receipts:[receipt(day,120),receipt(day,140)]},{receipts:[receipt(day,-1)]},{settlements:[{id:'a',status:'x'}]}]){
    assert.throws(()=>validateCash({...cash,...patch}));
  }
});
