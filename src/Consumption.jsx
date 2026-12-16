import React,{useMemo,useState} from 'react';
import {ArrowUpRight,ChevronDown,ChevronUp} from 'lucide-react';
import {exactMoney,quantityText as num} from './model.js';
import {serviceLabel} from './serviceLabel.js';
import {consumptionSummary} from './consumption.js';
import './consumption.css';

const value=cost=>cost.amount==null?'—':exactMoney(cost.amount)+(cost.complete?'':' · parcial');
const quantity=(n,unit)=>n==null?'—':num(n)+' '+(unit||'');
const sources={
  area:'Orçamento do trecho',rate:'Preço do serviço',resources:'Soma dos recursos',
  declared:'Total informado',unknown:'Sem custo informado',review:'Confira a meta',
  unweighted:'Trecho com preço global. Orce os serviços separadamente ou conclua todas as metas para apurar o valor.'
};

function More({count,limit,setLimit}){
  if(count<=limit)return null;
  return <button className="op-open use-more" onClick={()=>setLimit(limit+30)}>
    Mostrar mais · {limit} de {count} <ChevronDown size={14}/>
  </button>;
}

function Usage({items}){
  const [limit,setLimit]=useState(30);
  return <div className="use-grid">
    <div className="use-row use-head"><span>Recurso</span><span>Estimado</span><span>Lançado</span></div>
    {items.slice(0,limit).map(r=><div key={r.key} className="use-row">
      <b>{r.name}</b>
      {[r.estimated,r.used].map((part,i)=><span key={i}>{quantity(part.quantity,r.unit)}
        {part.quantity!=null&&<small>{part.amount==null?'Sem preço':value(part)}</small>}
      </span>)}
    </div>)}
    <More count={items.length} limit={limit} setLimit={setLimit}/>
  </div>;
}

function ItemUsage({items}){
  if(!items.length)return null;
  const used=(n,unit,cost)=>quantity(n,unit)+(n!=null?' · '+(cost==null?'sem preço':exactMoney(cost)):'');
  return <details className="use-items">
    <summary>Recursos ({items.length})</summary>
    {items.map((r,i)=><div key={i}>
      <b>{r.name}</b>
      {!r.standalone&&<small>Estimado · {used(r.estimated,r.unit,r.estimatedCost)}</small>}
      <small>Lançado · {used(r.used,r.unit,r.usedCost)}</small>
    </div>)}
  </details>;
}

function Executions({items,act}){
  const [limit,setLimit]=useState(30);
  return <div className="use-grid">
    {items.slice(0,limit).map(item=>{
      const {entry,area,lines}=item;
      const open=()=>act(entry?{type:'diary',filter:'Aprovados'}:{type:'budget',areaId:area.id});
      return <div key={entry?.id||lines[0].section.id} className="use-line">
        <div>
          {entry?<><b>{entry.activity}</b>
            <small>{[entry.date?.split('-').reverse().join('/'),entry.location,entry.quantity!=null&&quantity(entry.quantity,entry.unit),entry.team].filter(Boolean).join(' · ')}</small>
            <ItemUsage items={item.items}/>
          </>:lines.map(({section,approved,fraction,items})=><div key={section.id}>
            <b>{area.code} · {serviceLabel(section)}</b>
            <small>{num(approved)} de {quantity(section.target,section.unit)}{fraction!=null&&' · '+num(fraction*100)+'%'}</small>
            <ItemUsage items={items}/>
          </div>)}
          <small className={item.complete?'':'use-alert'}>{sources[item.source]}</small>
        </div>
        <div><b>{value(item)}</b>
          <button className="op-open" onClick={open}>{entry?'Diário':'Orçamento'} <ArrowUpRight size={14}/></button>
        </div>
      </div>;
    })}
    <More count={items.length} limit={limit} setLimit={setLimit}/>
  </div>;
}

export default function Consumption({data,estimate,act}){
  const s=useMemo(()=>consumptionSummary(data,estimate),[data,estimate]);
  const [detail,setDetail]=useState(null);
  const {approved,pending,rejected}=s.counts;
  const cards=[
    ['services','Serviços nos trechos',s.serviceCost,'Conforme o avanço aprovado'],
    ['standalone','Execuções avulsas',s.standaloneCost,'Total ou recursos do diário'],
    ['resources','Recursos estimados',s.estimatedResources,'Uso lançado · '+value(s.usedResources)]
  ];
  const active=detail&&s[detail].length?detail:null;
  const difference=s.complete&&data.expenses.length?s.actual-s.amount:null;
  return <section className="op-panel use-panel" aria-label="Consumo e custo da execução">
    <div className="op-title">
      <h2>Consumo e custo da execução</h2>
      <div className="use-status">
        {[[approved,'Aprovados'],[pending,'Aguardando'],[rejected,'Rejeitados']].map(([n,filter])=>
          <button key={filter} className={'op-open'+(n&&filter==='Aguardando'?' use-alert':'')}
            onClick={()=>act({type:'diary',filter})}>{filter} · {n}</button>)}
      </div>
    </div>
    {!approved&&!s.resources.length?<div className="use-guide">
      <span>{pending?'A estimativa será atualizada após a conferência dos registros no diário.':
        'Registre e aprove uma execução no diário para acompanhar o custo e o consumo de recursos.'}</span>
      {!!pending&&<button className="op-open" onClick={()=>act({type:'diary',filter:'Aguardando'})}>
        Conferir registros <ArrowUpRight size={14}/>
      </button>}
    </div>:<div className="use-cards">
      <div>
        <span>Custo estimado até hoje</span>
        <strong>{s.amount==null?'—':exactMoney(s.amount)}</strong>
        <small className={s.incomplete?'use-alert':''}>{!approved?'Sem registros aprovados':
          s.incomplete?(s.amount==null?'Sem custo apurado':'Parcial')+' · '+s.incomplete+' com dados incompletos':'Registros aprovados no diário'}</small>
      </div>
      {cards.map(([key,label,cost,hint])=>{
        const Icon=active===key?ChevronUp:ChevronDown;
        return <button key={key} onClick={()=>setDetail(active===key?null:key)} disabled={!s[key].length} aria-expanded={active===key}>
          <span>{label}{!!s[key].length&&<Icon size={16}/>}</span>
          <strong>{cost.amount==null?(s[key].length&&key!=='resources'?'Sem valor':'—'):exactMoney(cost.amount)}</strong>
          <small>{cost.amount!=null&&!cost.complete&&'Parcial · '}{hint}</small>
        </button>;
      })}
    </div>}
    {active&&<div className="use-detail">
      {active==='resources'?<>
        <div className="use-guide">
          <span>Estimado pela quantidade prevista × avanço aprovado do serviço. O uso lançado reúne o consumo registrado nos serviços e nas avulsas aprovadas. Os recursos já considerados na execução entram uma só vez.</span>
          {!!data.sections.length&&<button className="op-open" onClick={()=>act({type:'resource'})}>Recursos <ArrowUpRight size={14}/></button>}
        </div>
        <Usage items={s.resources}/>
      </>:<>
        <div className="use-guide">{active==='services'?
          'O avanço aprovado incide sobre o orçamento do trecho ou do serviço. No orçamento por serviço, os recursos substituem o preço unitário ausente.':
          'Cada avulsa aprovada usa o total informado no diário. Na falta do total, entram apenas os recursos com preço.'}</div>
        <Executions key={active} items={s[active]} act={act}/>
      </>}
    </div>}
    <div className="op-base">
      <span>Despesas registradas à parte · <b>{exactMoney(s.actual)}</b>
        {!data.expenses.length&&approved>0&&' · Sem lançamentos para comparar'}
        {difference!=null&&<span> · {Math.abs(difference)<.005?'Igual à estimativa':exactMoney(Math.abs(difference))+(difference>0?' acima':' abaixo')+' da estimativa'}</span>}
      </span>
      <button className="op-open" onClick={()=>act(data.sections.length?{type:'costs'}:{type:'diary'})}>
        {data.sections.length?'Ver despesas':'Abrir diário'} <ArrowUpRight size={14}/>
      </button>
    </div>
  </section>;
}
