import React,{useMemo,useState} from 'react';
import {ArrowDownRight,ArrowUpRight,CalendarDays,ChevronLeft,ChevronRight,Download,Landmark,Plus,Save,SlidersHorizontal,Trash2,TriangleAlert,Wallet} from 'lucide-react';
import {buildCashFlow,cashCsv,validateCash} from './vdcCash.js';
import {download,exactMoney,today,uid} from './model.js';
import {standaloneCost} from './consumption.js';
import './vdcCash.css';

const date=d=>d?.split('-').reverse().join('/')||'—';
const short=d=>date(d).slice(0,5);
const compact=new Intl.NumberFormat('pt-BR',{notation:'compact',maximumFractionDigits:1});
const month=new Intl.DateTimeFormat('pt-BR',{month:'short',year:'2-digit',timeZone:'UTC'});
const label=(row,period)=>period==='week'?short(row.start):month.format(new Date(row.start+'T12:00:00Z')).replace('. de ','/').replace('.','');
const brInput=n=>String(n).replace('.',',');
function asNumber(x){
  if(typeof x==='number')return x;
  let t=String(x).trim();
  if(/^-?\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t))t=t.replaceAll('.','');
  return /^-?\d+([.,]\d{1,2})?$/.test(t)?Number(t.replace(',','.')):NaN;
}
function normalize(form){
  const value={...form,opening:asNumber(form.opening),lag:asNumber(form.lag),
    receipts:form.receipts.map(r=>({...r,name:r.name.trim(),amount:asNumber(r.amount)}))};
  return validateCash(value);
}

function Editor({data,form,set,save,busy,error,discard}){
  const [selected,pick]=useState('');
  const update=patch=>set({...form,...patch});
  const field=(id,patch)=>update({receipts:form.receipts.map(r=>r.id===id?{...r,...patch}:r)});
  const extras=data.entries.filter(e=>e.state==='approved'&&e.kind==='standalone');
  const entry=extras.find(e=>e.id===selected)||extras[0];
  const treatment=entry&&form.settlements.find(x=>x.id===entry.id)?.status;
  const change=status=>update({settlements:[...form.settlements.filter(x=>x.id!==entry.id),...(status?[{id:entry.id,status}]:[])]});
  return <form onSubmit={save} className="cf-panel cf-editor">
    <fieldset disabled={busy}>
      <div className="cf-row"><h3>Condições de caixa</h3><small>Compartilhadas pelos cenários desta obra</small></div>
      <div className="cf-inputs">
        <label>Data de abertura<input required type="date" value={form.start} onChange={e=>update({start:e.target.value})}/></label>
        <label>Saldo inicial (R$)<input required inputMode="decimal" value={form.opening} onChange={e=>update({opening:e.target.value})}/></label>
        <label>Prazo de pagamento (dias)<input required type="number" min="0" max="365" step="1" value={form.lag} onChange={e=>update({lag:e.target.value})}/></label>
      </div>
      <p>Informe o saldo no início da data escolhida, antes dos movimentos desse dia. Pagamentos anteriores e entradas anteriores devem estar incluídos nesse saldo.</p>
      <div className="cf-row"><h3>Receitas e aportes</h3><button type="button" className="btn secondary" disabled={form.receipts.length>=1000}
        onClick={()=>update({receipts:[...form.receipts,{id:uid(),name:'',date:form.start>today()?form.start:today(),amount:''}]})}><Plus size={16}/>Adicionar entrada</button></div>
      {form.receipts.map((r,i)=><div className="cf-receipt" key={r.id}>
        <label>Descrição<input required maxLength={160} value={r.name} onChange={e=>field(r.id,{name:e.target.value})} placeholder="Ex. Aporte da SPE"/></label>
        <label>Recebimento<input required type="date" value={r.date} onChange={e=>field(r.id,{date:e.target.value})}/></label>
        <label>Valor (R$)<input required inputMode="decimal" value={r.amount} onChange={e=>field(r.id,{amount:e.target.value})} placeholder="0,00"/></label>
        <button type="button" aria-label={'Excluir entrada '+(i+1)} className="btn secondary" onClick={()=>update({receipts:form.receipts.filter(x=>x.id!==r.id)})}><Trash2 size={16}/></button>
      </div>)}
      {!form.receipts.length&&<p>Adicione as entradas previstas com as datas em que o dinheiro estará disponível.</p>}
      <h3>Provisões</h3>
      <label className="cf-check"><input type="checkbox" checked={form.includeAccrued} onChange={e=>update({includeAccrued:e.target.checked})}/>Incluir valor aprovado pelo orçamento ainda sem despesa registrada</label>
      <label className="cf-check"><input type="checkbox" checked={form.includeStandalone} onChange={e=>update({includeStandalone:e.target.checked})}/>Incluir avulsas aprovadas como saídas previstas</label>
      {entry&&<>
        <div className="cf-extra">
          <label>Execução avulsa<select value={entry.id} onChange={e=>pick(e.target.value)}>
            {extras.map(e=><option key={e.id} value={e.id}>{date(e.date)} · {e.activity}</option>)}
          </select></label>
          <label>Tratamento no caixa<select value={treatment||''} onChange={e=>change(e.target.value)}>
            <option value="">{form.includeStandalone?'Provisionar':'Não provisionar'}</option>
            <option value="paid">Paga na data da execução</option>
            <option value="covered">Já incluída em uma despesa</option>
          </select></label>
        </div>
        <p>{standaloneCost(entry).amount==null?'Sem preço':exactMoney(standaloneCost(entry).amount)} · Confira cada avulsa antes de somá-la aos pagamentos. A escolha afeta apenas a projeção.</p>
      </>}
      {error&&<div role="alert" className="cf-warning">{error}</div>}
      <div className="cf-row cf-end"><button type="button" className="btn secondary" onClick={discard}>Descartar</button>
        <button className="btn primary" disabled={!!error}><Save size={16}/>{busy?'Salvando…':'Salvar condições'}</button></div>
    </fieldset>
  </form>;
}

function Chart({flow,focus,setFocus}){
  const {rows,period}=flow;
  const page=Math.floor(focus/8)*8;
  const shown=rows.slice(page,page+8);
  const series=shown.flatMap(r=>[r.income,-r.outflow,r.closing,r.baseline??0,r.opening]);
  const max=Math.max(0,...series),min=Math.min(0,...series),span=max-min||1;
  const y=n=>16+(max-n)/span*164;
  const step=590/Math.max(4,shown.length),x=i=>65+step*(i+.5);
  const bars=shown.map((r,i)=>({r,x:x(i),id:page+i}));
  const mark=rows[focus]||rows[0];
  const levels=[max,max-span/2,min,0].filter((v,i,a)=>v>=min&&a.findIndex(x=>Math.abs(x-v)<span*.06)===i);
  const detail=[['Entradas',mark.income],['Pagas',mark.paid],['A pagar',mark.pending],['Avulsas',mark.standalone],['Aprovado a provisionar',mark.accrued],['Execução a provisionar',mark.planned],['Menor saldo',mark.low],['Saldo final',mark.closing]];
  if(flow.baseline)detail.push(['Saldo da base',mark.baseline],['Variação do saldo',mark.closing-mark.baseline]);
  return <section className="cf-panel cf-chart">
    <div className="cf-row">
      <h3>Movimentação e saldo</h3>
      <div className="cf-pages"><button aria-label="Períodos anteriores" disabled={!page} onClick={()=>setFocus(page-8)}><ChevronLeft size={16}/></button>
        <small>{page+1}–{page+shown.length} de {rows.length}</small>
        <button aria-label="Próximos períodos" disabled={page+8>=rows.length} onClick={()=>setFocus(page+8)}><ChevronRight size={16}/></button></div>
    </div>
    <div className="cf-chart-body">
      <div className="cf-plot">
        <div className="cf-legend"><span>Entradas</span><span>Saídas</span><span>Saldo</span>{flow.baseline&&<span>Linha de base</span>}<small>R$</small></div>
        <div className="cf-scroll">
          <svg viewBox="0 0 665 220" aria-label="Entradas, saídas e saldo por período" role="group">
            <rect x={65+(focus-page)*step+2} y="6" width={step-4} height="206" rx="7" fill="#eaf4f3"/>
            {levels.map(v=><g key={v}><text x="57" y={y(v)+3} textAnchor="end">{compact.format(v)}</text>
              <line x1="64" y1={y(v)} x2="659" y2={y(v)} stroke={v===0?'#9db6c1':'#e0e8ea'} strokeDasharray={v===0?'':'3 4'}/></g>)}
            {bars.map(({r,x,id})=><g key={id}>
              {r.income>0&&<rect x={x-16} y={y(r.income)} width="32" height={Math.max(.8,y(0)-y(r.income))} fill="#20a28a" rx="3"/>}
              {r.outflow>0&&<rect x={x-16} y={y(0)} width="32" height={Math.max(.8,y(-r.outflow)-y(0))} fill="#eb9b61" rx="3"/>}
              <text x={x} y="203" textAnchor="middle">{label(r,period)}</text>
            </g>)}
            {flow.baseline&&<polyline fill="none" stroke="#8b76b4" strokeWidth="2.4" strokeDasharray="6 5" points={bars.map(({r,x})=>x+','+y(r.baseline)).join(' ')}/>}
            <polyline fill="none" stroke="#1b4159" strokeWidth="2.8" points={bars.map(({r,x})=>x+','+y(r.closing)).join(' ')}/>
            {bars.map(({r,x,id})=><g key={id}>
              {flow.baseline&&<circle cx={x} cy={y(r.baseline)} r="3.5" fill="#8b76b4"/>}
              <circle cx={x} cy={y(r.closing)} r="4.5" fill="#1b4159" stroke="white" strokeWidth="1.5"/>
              <rect x={x-step/2} y="4" height="212" width={step} fill="transparent" role="button" tabIndex="0"
                aria-label={'Detalhar '+date(r.start)+' a '+date(r.end)} aria-pressed={id===focus}
                onClick={()=>setFocus(id)} onKeyDown={e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();setFocus(id);}}}/>
            </g>)}
          </svg>
        </div>
      </div>
      <div className="cf-detail" aria-live="polite">
        <b><CalendarDays size={15}/>{date(mark.start)} – {date(mark.end)}</b>
        {detail.map(([name,n])=><div key={name}><span>{name}</span><strong className={n<0?'cf-red':''}>{exactMoney(n)}</strong></div>)}
      </div>
    </div>
  </section>;
}

const columns=[['opening','Saldo inicial'],['income','Entradas'],['paid','Pago'],['pending','A pagar'],['standalone','Avulsas'],['accrued','Aprovado¹'],['planned','Planejado¹'],['outflow','Saídas'],['closing','Saldo final']];
function Table({flow,focus,setFocus}){
  const cols=flow.baseline?[...columns,['baseline','Saldo da base']]:columns;
  const page=50*Math.floor(focus/50);
  return <section className="cf-panel cf-table">
    <div className="cf-row"><h3>Fluxo por {flow.period==='week'?'semana':'mês'}</h3>
    {flow.rows.length>50&&<div className="cf-pages">
      <button aria-label="Tabela anterior" disabled={!page} onClick={()=>setFocus(page-50)}><ChevronLeft size={16}/></button>
      <small>{page+1}–{Math.min(flow.rows.length,page+50)} de {flow.rows.length}</small>
      <button aria-label="Próxima tabela" disabled={page+50>=flow.rows.length} onClick={()=>setFocus(page+50)}><ChevronRight size={16}/></button>
    </div>}</div>
    <div className="cf-scroll"><table>
      <thead><tr><th>Período</th>{cols.map(([k,v])=><th key={k}>{v}</th>)}</tr></thead>
      <tbody>{flow.rows.slice(page,page+50).map((r,i)=><tr key={r.start} className={focus===page+i?'cf-selected':''}>
        <th><button onClick={()=>setFocus(page+i)} aria-pressed={focus===page+i}>{short(r.start)} – {date(r.end)}</button></th>
        {cols.map(([k])=><td key={k} className={r[k]<0?'cf-red':''}>{exactMoney(r[k])}</td>)}
      </tr>)}</tbody>
    </table></div>
    <p>¹ Provisões após descontar as despesas lançadas. Selecione a data para conferir o período no gráfico.</p>
  </section>;
}

export default function VdcCash({data,onSave,plan,baseline,onDirty}){
  const [form,edit]=useState(null),[busy,wait]=useState(false),[error,warn]=useState('');
  const [period,group]=useState('week'),[selected,choose]=useState(0);
  const saved=data.vdc?.cash;
  const current=useMemo(()=>{
    try{return {cash:form?normalize(form):saved};}
    catch(e){return {cash:saved,error:e.message};}
  },[saved,form]);
  const flow=useMemo(()=>buildCashFlow(data,plan,{baseline,cash:current.cash,period}),[data,plan,baseline,current,period]);
  const focus=Math.min(flow.rows.length-1,selected);
  const t=flow.totals;
  const set=next=>{edit(next);onDirty?.(!!next);warn('');};
  function open(){
    const cash=flow.settings;
    set({...cash,opening:brInput(cash.opening),receipts:cash.receipts.map(r=>({...r,amount:brInput(r.amount)}))});
  }
  async function save(e){
    e.preventDefault();
    if(busy||current.error)return;
    wait(true);
    try{
      await onSave({...data,vdc:{...data.vdc,cash:current.cash}},'Condições de caixa e entradas previstas atualizadas.');
      set(null);choose(0);
    }catch(err){warn(err.message);}
    finally{wait(false);}
  }
  const alerts=[...flow.alerts];
  if(t.overdue)alerts.push(exactMoney(t.overdue)+' com data estimada já passada. Confira os valores provisionados na abertura ou hoje.');
  if(t.overrun)alerts.push(exactMoney(t.overrun)+' em despesas acima do orçamento de suas atividades.');
  const tiles=[[Landmark,'Saldo inicial',t.opening],[ArrowUpRight,'Entradas previstas',t.income],[ArrowDownRight,'Saídas previstas e pagas',t.outflow],[Wallet,'Saldo final',t.closing]];
  return <div className="cf-root">
    <div className="cf-row">
      <div className="cf-switch">{[['week','Semana'],['month','Mês']].map(([k,v])=><button key={k} aria-pressed={period===k} onClick={()=>{group(k);choose(0);}}>{v}</button>)}</div>
      <div className="cf-row">
        <button className="btn secondary" disabled={busy||!!form} onClick={open}><SlidersHorizontal size={16}/>Condições e entradas</button>
        <button className="btn secondary" disabled={busy||!!current.error} onClick={()=>download('fluxo-caixa-'+period+'-'+today()+'.csv',cashCsv(flow),'text/csv;charset=utf-8')}><Download size={16}/>CSV</button>
      </div>
    </div>
    {form&&<Editor {...{data,form,set,save,busy}} error={current.error} discard={()=>set(null)}/>}
    {error&&<div role="alert" className="cf-warning">{error}</div>}
    <div className="cf-row"><small>{date(flow.settings.start)} – {date(flow.rows.at(-1).end)} · Prazo de {flow.settings.lag} dias · {form?current.error?'Exibindo dados salvos':'Prévia sem salvar':'Dados da obra'}</small>
      {flow.partial&&<strong className="cf-flag">Projeção parcial</strong>}</div>
    <div className="cf-kpis">{tiles.map(([Icon,title,value])=><div key={title}><span><Icon size={16}/>{title}</span><b className={value<0?'cf-red':''}>{exactMoney(value)}</b></div>)}</div>
    {t.need>0?<div className="cf-warning" role="status"><TriangleAlert size={18}/><div><b>Reforço de caixa estimado em {exactMoney(t.need)}</b>
      <p>Primeiro saldo negativo em {date(t.firstNegative)}. Menor saldo em {date(t.lowDate)}, considerando o fechamento de cada dia e a abertura.</p></div>
      <button onClick={()=>choose(Math.max(0,flow.rows.findIndex(r=>r.start<=t.lowDate&&r.end>=t.lowDate)))}>Ver período</button>
    </div>:<div className="cf-good">Menor saldo de {exactMoney(t.low)} em {date(t.lowDate)} na projeção disponível.</div>}
    {flow.baseline&&<div className="cf-info">Na linha de base, o saldo final seria de {exactMoney(flow.baseline.closing)}. Diferença do cenário de {exactMoney(t.closing-flow.baseline.closing)}. Reforço de caixa da base de {exactMoney(flow.baseline.need)}.</div>}
    <Chart {...{flow,focus}} setFocus={choose}/>
    {alerts.length>0&&<ul className="cf-alerts">{alerts.map(a=><li key={a}>{a}</li>)}</ul>}
    <Table {...{flow,focus}} setFocus={choose}/>
    <details className="cf-notes"><summary>Critérios da projeção</summary>
      <p>Pagamentos usam a data da despesa. Antes da abertura, {exactMoney(t.priorPaid)} pagos e {exactMoney(t.priorIncome)} em entradas ficam fora da curva. Contas em aberto e avulsas a provisionar usam a data do lançamento mais o prazo. Vencimentos estimados já passados entram hoje ou na abertura, se posterior.</p>
      <p>O orçamento aprovado sem despesa lançada entra como provisão pela última medição do serviço, acrescida do prazo. As despesas excedentes reduzem o saldo planejado do serviço ou do orçamento compartilhado. O saldo de execução é distribuído pelos dias corridos restantes e deslocado pelo prazo. Mobilização entra no início e espera antes da atividade.</p>
      <p>Para comparar estratégias, a linha de base usa as mesmas entradas, condições e despesas registradas. O cálculo não movimenta o diário ou a contabilidade. Confira preços, recebimentos e datas reais na obra.</p>
    </details>
  </div>;
}
