import {today,csvCell} from './model.js';
import {validAreaDate} from './areaSchema.js';
import {standaloneCost} from './consumption.js';

const DAY=86400000;
const index=d=>Date.parse(d+'T00:00:00Z')/DAY;
const iso=n=>new Date(n*DAY).toISOString().slice(0,10);
const cents=n=>Math.round((n+Number.EPSILON*n)*100);
const amount=n=>n/100;
const dateOK=value=>validAreaDate(value)&&value>='1900-01-01'&&value<='9998-12-31';
const moneyOK=n=>Number.isFinite(n)&&Math.abs(n)<=1e12&&Math.abs(cents(n)/100-n)<.0001;
const text=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
const fields=['income','paid','pending','standalone','accrued','planned'];
const seed=()=>Object.fromEntries(fields.map(k=>[k,0]));
const out=v=>v.paid+v.pending+v.standalone+v.accrued+v.planned;
const toReais=v=>Object.fromEntries(Object.entries(v).map(([k,n])=>[k,typeof n==='number'?amount(n):n]));
const groupKey=r=>r.sharedBudget&&r.areaId?'a:'+r.areaId:'s:'+r.id;

export function defaultCash(start=today()){
  return {start,opening:0,lag:0,receipts:[],includeAccrued:true,includeStandalone:true,settlements:[]};
}

export function validateCash(value){
  if(value===undefined)return;
  if(!value||!dateOK(value.start)||!moneyOK(value.opening))
    throw Error('Confira a data de abertura e o saldo inicial com até duas casas decimais.');
  if(!Number.isInteger(value.lag)||value.lag<0||value.lag>365)
    throw Error('O prazo de pagamento deve ser de 0 a 365 dias inteiros.');
  for(const k of ['includeAccrued','includeStandalone'])if(value[k]!==undefined&&typeof value[k]!=='boolean')
    throw Error('Revise as provisões incluídas no caixa.');
  if(!Array.isArray(value.receipts)||value.receipts.length>1000)
    throw Error('Confira as entradas de caixa. São permitidas até 1.000 entradas.');
  const ids=new Set();
  for(const r of value.receipts){
    if(!text(r?.id,200)||ids.has(r.id)||!text(r.name,160)||!dateOK(r.date)||!moneyOK(r.amount)||r.amount<=0)
      throw Error('Cada entrada precisa de identificação única, descrição, data e valor positivo com até duas casas decimais.');
    ids.add(r.id);
  }
  if(value.settlements!==undefined){
    if(!Array.isArray(value.settlements)||value.settlements.length>10000)throw Error('Conferência de avulsas inválida.');
    ids.clear();
    for(const r of value.settlements){
      if(!text(r?.id,200)||ids.has(r.id)||!['paid','covered'].includes(r.status))throw Error('Revise o tratamento das execuções avulsas.');
      ids.add(r.id);
    }
  }
  return value;
}

// Integer cents. Split a single outflow across calendar days using two
// changes of rate, distributing residual cents to the first days only.
function ledger(data,plan,cash,asOf){
  const opening=index(cash.start),now=index(asOf),events=new Map(),rates=new Map();
  const warnings=new Set();
  const warn=msg=>warnings.add(msg);
  let end=opening,priorPaid=0,priorIncome=0,overdue=0,missing=0,overrun=0;
  let partial=!!plan?.partial;
  const until=Math.min(index('9999-12-31'),opening+36600);
  function event(kind,day,value){
    if(!value)return;
    if(day>until){partial=true;warn('Há valores além de 100 anos da abertura. Confira as datas.');return;}
    day=Math.max(day,opening);
    if(!events.has(day))events.set(day,seed());
    events.get(day)[kind]+=value;
    end=Math.max(end,day);
  }
  function rate(day,n){rates.set(day,(rates.get(day)||0)+n);}
  function distribute(start,last,total){
    if(total<=0)return;
    start=Math.max(now,start)+cash.lag;
    last=Math.max(start,last+cash.lag);
    if(last>until){partial=true;warn('Há atividades fora do horizonte máximo de 100 anos da abertura.');return;}
    if(start<opening)warn('Há produção projetada antes da abertura. Confira o saldo inicial.');
    if(last<opening)return;
    end=Math.max(end,last);
    const days=last-start+1,base=Math.floor(total/days),left=total%days;
    rate(Math.max(start,opening),base);
    rate(last+1,-base);
    if(start+left>opening){rate(Math.max(start,opening),1);rate(start+left,-1);}
  }
  function due(day,value){
    if(day<Math.max(now,opening))overdue+=value;
    return Math.max(day,now,opening);
  }
  function paid(day,value){
    if(day<opening)priorPaid+=value;
    else event('paid',day,value);
  }
  for(const r of cash.receipts){
    if(r.date<cash.start)priorIncome+=cents(r.amount);
    else event('income',index(r.date),cents(r.amount));
  }
  const rows=plan?.rows||[];
  const byService=new Map(),groups=new Map(),booked=new Map();
  for(const r of rows){
    const key=groupKey(r);
    if(r.sectionId)byService.set(r.sectionId,key);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(r);
    if(r.partial||!Number.isFinite(r.cost)){partial=true;missing++;}
  }
  for(const e of data.expenses||[]){
    const n=cents(e.amount),valid=dateOK(e.date);
    const date=valid?index(e.date):now;
    if(!valid){partial=true;warn('Despesa sem data válida considerada hoje.');}
    const key=byService.get(e.sectionId);
    if(key)booked.set(key,(booked.get(key)||0)+n);
    else {partial=true;warn('Há despesas sem correspondência no plano comparado.');}
    if(e.paid&&date<=now)paid(date,n);
    else {
      if(e.paid)warn('Despesa futura marcada como paga mantida como compromisso até sua data.');
      event('pending',due(date+(e.paid?0:cash.lag),n),n);
    }
  }
  const settlements=new Map((cash.settlements||[]).map(i=>[i.id,i.status]));
  const approvals=new Map();
  for(const e of data.entries||[]){
    if(e.state!=='approved'||!validAreaDate(e.date)||e.date>asOf)continue;
    const day=index(e.date);
    if(e.kind!=='standalone'){
      const key=byService.get(e.sectionId);
      if(key)approvals.set(key,Math.max(approvals.get(key)??-Infinity,day));
      continue;
    }
    const status=settlements.get(e.id);
    if(status==='covered'||(status!=='paid'&&!cash.includeStandalone))continue;
    const cost=standaloneCost(e);
    if(!cost.complete){partial=true;warn('Há execuções avulsas sem preço completo.');}
    if(cost.amount==null)continue;
    const n=cents(cost.amount);
    if(status==='paid')paid(day,n);
    else event('standalone',due(day+cash.lag,n),n);
  }

  // Offset posted expenses first against approved work, then against the
  // remaining plan. Pool shared area prices before applying that deduction.
  for(const [key,items] of groups){
    const total=items.reduce((n,r)=>n+cents(r.cost||0),0);
    const balance=r=>Math.max(0,cents(r.remainingCost??(r.cost||0)*(1-(r.actualPct||0)/100)));
    const remaining=items.reduce((n,r)=>n+balance(r),0);
    const actual=booked.get(key)||0;
    if(total>0)overrun+=Math.max(0,actual-total);
    const approved=Math.max(0,total-remaining);
    const accrued=Math.max(0,approved-actual);
    if(cash.includeAccrued&&accrued){
      const day=(approvals.get(key)??now)+cash.lag;
      event('accrued',due(day,accrued),accrued);
    }
    let budget=Math.min(remaining,Math.max(0,total-actual)),left=remaining;
    for(const row of items){
      if(!left||!budget)break;
      const weight=balance(row);
      const value=left===weight?budget:Math.min(budget,Math.round(budget*(weight/left)));
      left-=weight;budget-=value;
      if(!value)continue;
      if(!dateOK(row.start)||!dateOK(row.end)||row.end<row.start){
        partial=true;warn('Há serviços sem datas válidas. Os respectivos saldos ficaram fora da curva.');continue;
      }
      const start=index(row.start),last=index(row.end);
      const mobilization=Math.min(value,Math.max(0,cents(row.mobilization||0)));
      const idle=Math.min(value-mobilization,Math.max(0,cents(row.idleCost||0)));
      distribute(start,start,mobilization);
      distribute(start-Math.max(0,row.idleDays||0),Math.max(start-1,start-(row.idleDays||0)),idle);
      distribute(start,last,value-mobilization-idle);
    }
  }
  if(missing||plan?.partial)warn('Orçamento parcial. Revise as atividades sem preço ou com estimativas incompletas.');
  if(!rows.length){warn('Nenhuma atividade no plano. A projeção inclui apenas os lançamentos disponíveis.');partial=true;}
  return {events,rates,end,partial,warnings,priorPaid,priorIncome,overdue,overrun};
}

function lastOfPeriod(day,period){
  const d=new Date(day*DAY);
  if(period==='week')return day+((7-d.getUTCDay())%7);
  return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)/DAY;
}

function summarize(ledger,cash,period,end){
  const rows=[],totals={...seed(),opening:cents(cash.opening)};
  let rate=0,net=totals.opening,low=net,lowDate=cash.start,firstNegative=net<0?cash.start:'';
  const begin=index(cash.start);
  for(let start=begin;start<=end;){
    const last=Math.min(lastOfPeriod(start,period),end);
    const row={...seed(),start:iso(start),end:iso(last),opening:net,low:net};
    for(let day=start;day<=last;day++){
      rate+=ledger.rates.get(day)||0;
      const event=ledger.events.get(day);
      if(event)for(const k of fields)row[k]+=event[k];
      row.planned+=rate;
      net+=(event?event.income-out(event):0)-rate;
      if(net<0&&!firstNegative)firstNegative=iso(day);
      if(net<low){low=net;lowDate=iso(day);}
      row.low=Math.min(row.low,net);
      if(!Number.isSafeInteger(net))throw Error('O total nesta projeção excede o limite de precisão monetária.');
    }
    for(const k of fields)totals[k]+=row[k];
    rows.push(toReais({...row,outflow:out(row),closing:net}));
    start=last+1;
  }
  const {priorPaid,priorIncome,overdue,overrun}=ledger;
  return {rows,totals:toReais({...totals,priorPaid,priorIncome,overdue,overrun,firstNegative,low,lowDate,
    need:Math.max(0,-low),outflow:out(totals),closing:net})};
}

export function buildCashFlow(data,plan,{baseline=null,cash=data.vdc?.cash,period='month',asOf=today()}={}){
  const settings={...defaultCash(asOf),...cash};
  validateCash(settings);
  const active=ledger(data,plan,settings,asOf);
  const reference=baseline?.rows?.length?ledger(data,baseline,settings,asOf):null;
  const end=Math.max(active.end,reference?.end||active.end);
  const current=summarize(active,settings,period,end);
  const comparison=reference?summarize(reference,settings,period,end):null;
  if(comparison)current.rows.forEach((r,i)=>{r.baseline=comparison.rows[i].closing;});
  const alerts=[...active.warnings];
  if(!cash)alerts.push('Saldo inicial e recebimentos ainda não informados. A abertura considera R$ 0,00.');
  if(reference?.partial)alerts.push('A projeção da linha de base também possui lacunas.');
  return {...current,settings,period,baseline:comparison?.totals||null,alerts,partial:active.partial||!cash||!!reference?.partial};
}

export function cashCsv(flow){
  const headings=['Início','Fim','Saldo inicial','Entradas','Pago','A pagar','Avulsas a provisionar','Medição a provisionar',
    'Saldo do plano','Saídas','Saldo final','Menor saldo','Saldo da base','Diferença da base','Cobertura'];
  const asText=n=>typeof n==='number'?n.toFixed(2).replace('.',','):csvCell(n);
  const lines=flow.rows.map(r=>[r.start,r.end,r.opening,r.income,r.paid,r.pending,r.standalone,r.accrued,r.planned,
    r.outflow,r.closing,r.low,r.baseline,r.baseline==null?'':r.closing-r.baseline,flow.partial?'Parcial':'Prevista'].map(asText).join(';'));
  return '\ufeff'+[headings.map(csvCell).join(';'),...lines].join('\r\n');
}
