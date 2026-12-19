import {csvCell} from './model.js';
import {dayCount,shiftDay} from './schedule.js';

export const displayDate=iso=>iso?iso.split('-').reverse().join('/'):'—';
export const activityLabel=row=>[row.code,row.name,row.service!==row.name&&row.service].filter(Boolean).join(' · ');

// Keep the draft's strings until the user is done typing a decimal number.
// A blank override inherits the live project's value; an explicit zero is distinct.
export function numericOverride(value){
  const raw=String(value).trim();
  if(!raw)return undefined;
  const normalized=/^\d{1,3}(?:\.\d{3})+,\d+$/.test(raw)?raw.replaceAll('.',''):raw;
  if(!/^(?:\d+(?:[,.]\d*)?|[,.]\d+)$/.test(normalized))throw Error('Confira os valores. Use números positivos e vírgula para os decimais.');
  return Number(normalized.replace(',','.'));
}

export function normalizeScenario(draft){
  const entries=[];
  for(const [id,values] of Object.entries(draft.overrides||{})){
    const record={};
    for(const [key,value] of Object.entries(values)){
      if(key==='predecessors'||key==='release')record[key]=value;
      else{
        const n=numericOverride(value);
        if(n!==undefined)record[key]=n;
      }
    }
    if(Object.keys(record).length)entries.push([id,record]);
  }
  return {id:draft.id,name:draft.name.trim(),...(draft.start?{start:draft.start}:{}),overrides:Object.fromEntries(entries)};
}

export function changeOverride(draft,id,patch){
  const overrides={...draft.overrides};
  const values={...(Object.hasOwn(overrides,id)?overrides[id]:{})};
  if(patch)for(const [key,value] of Object.entries(patch)){
    if(value===undefined)delete values[key];
    else values[key]=value;
  }
  if(!patch||!Object.keys(values).length)delete overrides[id];
  else return {...draft,overrides:{...overrides,[id]:values}};
  return {...draft,overrides};
}

export function axisFor(rows,start,end,zoom){
  let min=start||end,max=end||start;
  for(const row of rows){
    if(row.start&&(!min||row.start<min))min=row.start;
    if(row.end&&(!max||row.end>max))max=row.end;
  }
  if(!min||!max)return null;
  const days=Math.max(1,dayCount(min,max));
  const offset=date=>date?100*(dayCount(min,date)-1)/days:0;
  const tickCount=Math.max(1,Math.floor(5*zoom));
  const raw=days/tickCount;
  const step=[1,2,3,5,7,10,14,21,30,60,90,180,365].find(v=>v>=raw)||Math.ceil(raw/365)*365;
  const ticks=[];
  for(let d=0;d<days;d+=step){
    if(d>0&&days-d<raw*.8)break;
    const date=shiftDay(min,d);
    ticks.push({at:d*100/days,date,label:displayDate(date).slice(0,days>300?10:5)});
  }
  return {offset,days,ticks,min,max};
}

export function ganttCSV(name,plan){
  const names=new Map(plan.rows.map(r=>[r.id,activityLabel(r)]));
  const headers=['Cenário','Referência','Trecho','Nome','Disciplina','Serviço','Início','Entrega','Duração (dias)','Folga (dias)','Crítico','Concluído','Bloqueado','Atividades anteriores','Aprovado (%)','Saldo','Unidade','Equipes','Ritmo por equipe','Espera (dias)','Custo de espera (R$)','Equipes extras (R$)','Mobilização (R$)','Custo total (R$)','Saldo financeiro (R$)','Cobertura do orçamento'];
  const number=n=>Number.isFinite(n)?String(Math.round(n*1000)/1000).replace('.',','):'';
  const bool=n=>n?'Sim':'Não';
  const lines=plan.rows.map(r=>[
    name,displayDate(plan.asOf),r.code,r.name,r.discipline,r.service,displayDate(r.start),displayDate(r.end),
    r.duration,r.float,bool(r.critical),bool(r.completed),bool(r.blocked),r.predecessors.map(id=>names.get(id)||id).join(' / '),
    ...[r.actualPct,r.remaining].map(number),r.unit,r.crews,number(r.productivity),r.idleDays,
    ...[r.idleCost,r.crewCost,r.mobilization,r.cost,r.remainingCost].map(number),plan.partial?'Parcial':'Completa'
  ]);
  return '\uFEFF'+[headers,...lines].map(row=>row.map(csvCell).join(';')).join('\r\n');
}
