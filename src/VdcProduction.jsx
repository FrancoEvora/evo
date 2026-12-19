import React,{useLayoutEffect,useMemo,useRef,useState} from 'react';
import {CalendarDays,ChevronLeft,ChevronRight,Download,Users,Truck,Boxes,Clock,ArrowUpRight} from 'lucide-react';
import {exactMoney,quantityText,download} from './model.js';
import {productionModel,productionPeriod,productionWindow,productionCSV} from './vdcProduction.js';
import './vdcProduction.css';

const num=n=>Number.isFinite(n)?quantityText(n):'—';
const cash=n=>Number.isFinite(n)?exactMoney(n):'—';
const short=d=>d.slice(8)+'/'+d.slice(5,7);
const span=p=>p.start===p.end?short(p.start):short(p.start)+' a '+short(p.end);
const label=r=>[r.code,r.name,r.service||r.discipline].filter((v,i,a)=>v&&(!i||!a.slice(0,i).some(before=>before?.includes(v)))).join(' · ');
const heading={active:'Frentes',fleet:'Equipamentos',stock:'Materiais',waiting:'Espera'};
const weekdays=['dom','seg','ter','qua','qui','sex','sáb'];
const weekday=d=>weekdays[new Date(d+'T12:00:00Z').getUTCDay()];

function Histogram({slices,window,weekly,go,limit}){
  const peak=Math.max(1,limit||0,...slices.map(s=>s.stats.peak));
  const holder=useRef(null);
  useLayoutEffect(()=>{
    const parent=holder.current,child=parent.querySelector('[aria-pressed=true]');
    if(!child)return;
    const left=child.offsetLeft;
    if(left<parent.scrollLeft||left+child.offsetWidth>parent.scrollLeft+parent.clientWidth)
      parent.scrollLeft=Math.max(0,left-(parent.clientWidth-child.offsetWidth)/2);
  },[window.focus,window.prev,weekly]);
  return <div ref={holder} className="vpr-scroll">
    <div className="vpr-chart" style={{minWidth:Math.max(slices.length*44,220)}}>
      {slices.map((p,i)=>{
        const stats=p.stats,excess=stats.overload>0;
        const height=100*stats.peak/peak;
        return <button key={p.start} onClick={()=>go(p.start)} className={excess?'over':''}
          aria-pressed={i===window.focus} aria-label={span(p)+' · pico de '+stats.peak+' equipes'+(excess?' · acima do limite':'')}>
          <span className="vpr-bar"><i style={{height:height+'%'}}><b>{stats.peak}</b></i></span>
          <strong>{short(p.start)}</strong><small>{weekly?'a '+short(p.end):weekday(p.start)}</small>
        </button>;
      })}
      {limit!=null&&<span className="vpr-line" style={{bottom:'calc(52px + '+(limit/peak*95)+'px)'}}/>}
    </div>
  </div>;
}

function Allocation({period,tab,onAction}){
  const go=r=>onAction({type:'vdc',tab:'scenarios',sectionId:r.sectionId,areaId:r.areaId});
  const activity=r=><button type="button" title="Ver no cenário" className="vpr-link" onClick={()=>go(r)}>{label(r)}<ArrowUpRight size={14}/></button>;
  if(!period[tab].length){
    const messages={active:'Sem atividades nesta janela.',stock:'Sem demanda de materiais quantificados neste período.',fleet:'Sem equipamentos dimensionados para estas frentes.',waiting:'Sem espera prevista por dependência no período.'};
    return <div className="vpr-empty">{messages[tab]}</div>;
  }
  return <div className="vpr-scroll">
    <table aria-label={heading[tab]+' de '+span(period)}>
      {tab==='active'&&<>
        <thead><tr><th>Trecho e serviço</th><th>Responsável</th><th>Equipes</th><th>Produção / dia</th><th>Total no período</th></tr></thead>
        <tbody>{period.active.map(({row:r,quantity,rate,days,conflict,capacityExceeded})=><tr key={r.id}>
          <td>{activity(r)}<small>{short(r.start)} a {short(r.end)} · {days} d no período{r.critical?' · Crítico':''}</small>
            {(r.blocked||r.estimated)&&<em>{r.blocked?'Impedimento em aberto':'Duração provisória'}</em>}</td>
          <td>{r.responsible||'A definir'}{conflict&&<em>Frentes simultâneas</em>}</td>
          <td>{r.crews}</td><td>{num(rate)} {r.unit}{capacityExceeded?<em>Acima da capacidade</em>:!r.productivity&&<small>Ritmo a validar</small>}</td>
          <td>{num(quantity)} {r.unit}</td>
        </tr>)}</tbody>
      </>}
      {tab==='fleet'&&<>
        <thead><tr><th>Equipamento</th><th>Demanda total</th><th>Pico diário</th><th>Máquinas no pico</th></tr></thead>
        <tbody>{period.fleet.map((e,i)=><tr key={i}><td>{e.name}</td><td>{num(e.demand)} {e.unit}</td><td>{num(e.peak)} {e.unit}</td>
          <td>{e.units==null?'Sem base horária':num(e.units)+' × '+period.shift+' h'}</td></tr>)}</tbody>
      </>}
      {tab==='stock'&&<>
        <thead><tr><th>Material e serviço</th><th>Demanda</th><th>Disponível</th><th>A comprar</th><th>Compra estimada</th></tr></thead>
        <tbody>{period.stock.map(({row:r,resource:s,demand,available,shortage,cost},i)=><tr key={i}>
          <td><button className="vpr-link" title="Consultar recursos" onClick={()=>onAction({type:'resource',sectionId:r.sectionId})}>{s.name}<ArrowUpRight size={14}/></button>
            <small>{label(r)}</small></td>
          <td>{num(demand)} {s.unit}</td><td>{available==null?'A conferir':num(available)+' '+s.unit}</td>
          <td>{shortage==null?'—':shortage?<em>{num(shortage)} {s.unit}</em>:'Atendido'}</td>
          <td>{cost==null?'A conferir':cash(cost)}</td>
        </tr>)}</tbody>
      </>}
      {tab==='waiting'&&<>
        <thead><tr><th>Serviço dependente</th><th>Início projetado</th><th>Equipes</th><th>Espera no período</th><th>Custo potencial</th></tr></thead>
        <tbody>{period.waiting.map(({row:r,idle,idleCost})=><tr key={r.id}>
          <td>{activity(r)}<small>{r.responsible||'A definir'}</small></td><td>{short(r.start)}</td><td>{r.crews}</td>
          <td>{idle} d</td><td>{r.idleRate?cash(idleCost):'Diária a definir'}</td></tr>)}</tbody>
      </>}
    </table>
  </div>;
}

export default function VdcProduction({data,plan,onAction,initial}){
  const model=useMemo(()=>productionModel(data,plan),[data,plan]);
  const [weekly,change]=useState(false),[shift,hours]=useState(8),[tab,select]=useState('active');
  const [selected,go]=useState(()=>initial?.day||plan.rows.find(r=>r.id===initial?.sectionId||r.areaId===initial?.areaId)?.start||plan.start);
  const window=useMemo(()=>productionWindow(model,selected,weekly),[model,selected,weekly]);
  const slices=useMemo(()=>window.periods.map(p=>productionPeriod(model,p,shift)),[model,window,shift]);
  const period=slices[window.focus];
  if(!period||!model.rows.length)return <div className="vpr vpr-empty">{plan.rows.length?'Sem produção restante no cenário.':'Defina um trecho em Quantitativos para projetar os recursos.'}</div>;
  const {stats}=period;
  const daily=period.start===period.end;
  const unassigned=period.active.filter(x=>!x.row.owner).length;
  const missing=period.active.filter(x=>!x.row.resources.length).length;
  const over=period.active.filter(x=>x.capacityExceeded).length;
  const purchases=period.stock.filter(x=>x.shortage>0).length;
  const cards=[
    ['active',Users,'Equipes em trabalho',stats.peak,stats.overload?stats.overload+' d acima do limite':period.active.length+(period.active.length===1?' frente':' frentes')+' no período',!!stats.overload],
    ['fleet',Truck,'Horas de máquinas',num(stats.hours)+' h','Pico de '+num(stats.peakHours)+' h/dia'],
    ['stock',Boxes,'Compra de materiais',cash(stats.order),stats.partial?'Estimativa parcial':purchases+(purchases===1?' item':' itens')+' a comprar'],
    ['waiting',Clock,'Espera potencial',stats.idleDays+(stats.idleDays===1?' equipe-dia':' equipes-dia'),period.waiting.some(x=>!x.row.idleRate)?'Diárias incompletas':cash(stats.idleCost)]];
  return <section className="vpr">
    <div className="vpr-box">
      <div className="vpr-head">
        <div><h2>Mobilização de equipes</h2>
          <p>{weekly?'Pico em cada semana':'Equipes simultâneas por dia'} · {model.limit==null?'Sem limite definido':'Limite de '+model.limit+' equipes'}</p>
        </div>
        <div className="vpr-mode">
          {['Dia','Semana'].map((name,i)=><button key={name} aria-pressed={weekly===!!i} onClick={()=>change(!!i)}>{name}</button>)}
        </div>
        <div className="vpr-controls">
          <button aria-label="Período anterior" disabled={!window.prev} onClick={()=>go(window.prev)}><ChevronLeft size={16}/></button>
          <label className="vpr-date"><input type="date" lang="pt-BR" key={window.cursor} aria-label="Data de produção" min={plan.start} max={plan.end}
            defaultValue={window.cursor} onChange={e=>{if(e.target.value&&e.target.validity.valid)go(e.target.value);}}
            onBlur={e=>{if(!e.target.validity.valid||!e.target.value)e.target.value=window.cursor;}}/>
            <span aria-hidden="true">{window.cursor.split('-').reverse().join('/')}</span></label>
          <button aria-label="Período seguinte" disabled={!window.next} onClick={()=>go(window.next)}><ChevronRight size={16}/></button>
        </div>
      </div>
      <Histogram {...{slices,window,weekly,go}} limit={model.limit}/>
    </div>
    <div className="vpr-head">
      <h2><CalendarDays size={17}/> {daily?'Dia':'Semana de'} {span(period)} · {period.end.slice(0,4)}</h2>
      <button className="btn secondary" onClick={()=>download('producao-'+period.start+'-'+period.end+'.csv',productionCSV(period),'text/csv;charset=utf-8')}><Download size={15}/>Exportar período</button>
    </div>
    <div className="vpr-cards">
      {cards.map(([id,Icon,title,value,note,warning])=><button key={id} aria-pressed={tab===id} onClick={()=>select(id)}>
        <span><Icon size={16}/>{title}</span><b>{value}</b><small className={warning?'vpr-red':''}>{note}</small>
      </button>)}
    </div>
    {(unassigned>0||stats.conflicts>0||over>0||missing>0)&&<p className="vpr-warn">{[
      stats.conflicts>0&&'Responsáveis em mais de uma frente no mesmo dia ('+stats.conflicts+')',
      unassigned>0&&'Sem responsável ('+unassigned+')',over>0&&'Ritmo acima da capacidade ('+over+')',
      missing>0&&'Sem equipamento ou material dimensionado ('+missing+')'].filter(Boolean).join(' · ')}</p>}
    <div className="vpr-box">
      <div className="vpr-head"><h2>{heading[tab]} · {period[tab].length}</h2>
        {tab==='fleet'&&<label>Jornada por máquina <select value={shift} onChange={e=>hours(+e.target.value)}>
          {[4,6,8,10,12,16,20,24].map(n=><option value={n} key={n}>{n} h</option>)}
        </select></label>}
      </div>
      <Allocation {...{period,tab,onAction}}/>
      <details><summary>Critérios da projeção</summary>
        <p>O saldo após as medições aprovadas é distribuído uniformemente pelos dias corridos de cada serviço. Inclui produção a conferir e supõe liberação dos impedimentos. Frentes sem duração conhecida podem ter 1 dia provisório.</p>
        <p>O gráfico considera equipes em trabalho. A espera potencial soma equipes × dias aguardando predecessores, caso já mobilizadas. Horas de máquinas vêm do orçamento proporcional. O pico por equipamento divide as horas simultâneas pela jornada e arredonda para cima. Confira se há frota disponível.</p>
        <p>O estoque de cada serviço cobre primeiro a demanda dos dias anteriores. O custo de compra usa preços unitários disponíveis e não soma despesas. Recursos em verba ficam fora da mobilização física. Os valores projetados não alteram estoque, orçamento ou medições.</p>
      </details>
    </div>
  </section>;
}
