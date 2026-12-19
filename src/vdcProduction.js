import {csvCell} from './model.js';
import {validAreaDate} from './areaSchema.js';

const day=s=>Date.parse(s+'T00:00:00Z')/86400000;
const iso=n=>new Date(n*86400000).toISOString().slice(0,10);
const qty=x=>Number.isFinite(x)?Math.max(0,x):0;
const maxDay=day('9999-12-31');
const eps=1e-7;
const norm=s=>String(s||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
const key=r=>[norm(r.name),r.unit].join('\n');
const machines='Equipamento',materials='Material';

export function productionModel(data,plan){
  const first=day(plan.start),last=day(plan.end);
  const rows=plan.rows.filter(r=>!r.completed&&r.duration>0).map(r=>{
    const start=day(r.start),end=day(r.end),name=norm(r.responsible);
    const resources=(r.resources||[]).filter(s=>[materials,machines].includes(s.category)&&s.unit!=='verba'&&s.needed>eps);
    return {...r,startsOn:start,endsOn:end,owner:name==='a definir'?'':name,resources,
      from:Math.max(first,start-qty(r.idleDays)),duration:end-start+1};
  });
  return {first,last,rows,limit:data.vdc?.goals?.crews??null};
}

// A selection never expands the whole work into an array of every future day.
// Only compute up to 14 visible days or 8 visible weeks and their detail.
export function productionWindow(model,selected,weekly=false){
  const {first,last}=model;
  if(!Number.isFinite(first)||!Number.isFinite(last))return {periods:[],focus:0};
  const date=validAreaDate(selected)?day(selected):first;
  const cursor=Math.max(first,Math.min(last,date));
  const step=weekly?7:1,size=weekly?8:14;
  const origin=weekly?first-((first+3)%7+7)%7:first;
  const current=Math.floor((cursor-origin)/step);
  const index=Math.floor(current/size)*size;
  const count=Math.min(size,Math.floor((last-origin)/step)-index+1);
  const periods=Array.from({length:Math.max(0,count)},(_,i)=>{
    const a=Math.max(first,origin+(index+i)*step);
    const b=Math.min(last,maxDay,origin+(index+i+1)*step-1);
    return {start:iso(a),end:iso(b)};
  });
  return {periods,focus:current-index,cursor:iso(cursor),
    prev:index>0?iso(Math.max(first,origin+(index-size)*step)):'',
    next:origin+(index+size)*step<=last?iso(origin+(index+size)*step):''};
}

export function productionPeriod(model,{start,end},shift=8){
  if(!(shift>0&&shift<=24))throw Error('Confira a duração da jornada.');
  const a=day(start),b=day(end);
  if(!Number.isInteger(b-a)||b<a||b-a>=7)throw Error('Selecione um intervalo de até sete dias.');
  const n=b-a+1;
  const daily=Array.from({length:n},(_,i)=>({date:iso(a+i),crews:0,hours:0,waiting:0,owners:new Map()}));
  const active=[],waiting=[],equipment=new Map(),stock=[];
  const stats={hours:0,partial:false,order:0,idleCost:0,overload:0,peak:0,crewDays:0,idleDays:0,conflicts:0,peakHours:0};
  for(const r of model.rows){
    if(r.endsOn<a||r.from>b)continue;
    const idle=Math.max(0,Math.min(b+1,r.startsOn)-Math.max(a,r.from));
    if(idle){
      const idleCost=r.crews*idle*qty(r.idleRate);
      waiting.push({row:r,idle,idleCost});
      stats.idleCost+=idleCost;
      stats.idleDays+=idle*r.crews;
      for(let t=Math.max(r.from,a);t<r.startsOn&&t<=b;t++)daily[t-a].waiting+=r.crews;
    }
    const first=Math.max(a,r.startsOn),last=Math.min(b,r.endsOn),days=last-first+1;
    if(days<=0)continue;
    const rate=r.remaining/r.duration;
    const entry={row:r,days,quantity:rate*days,rate,conflict:false,
      capacityExceeded:r.productivity>0&&rate>r.productivity*r.crews+eps};
    active.push(entry);
    for(let t=first;t<=last;t++){
      const d=daily[t-a];
      d.crews+=r.crews;
      if(r.owner){
        const other=d.owners.get(r.owner);
        if(other){other.conflict=true;entry.conflict=true;}
        d.owners.set(r.owner,entry);
      }
    }
    for(const s of r.resources){
      const load=s.needed/r.duration,demand=load*days;
      if(s.category===materials){
        // Stock belongs to this service. Reserve earlier days first so the
        // same stock cannot pay for two weeks, even with identical labels.
        const available=Number.isFinite(s.stock)?Math.max(0,s.stock-load*(first-r.startsOn)):null;
        const missing=available===null?null:Math.max(0,demand-available);
        const shortage=missing!==null&&missing<eps?0:missing;
        const cost=shortage===null?null:!shortage?0:s.price>0?shortage*s.price:null;
        if(cost==null)stats.partial=true;
        else stats.order+=cost;
        stock.push({row:r,resource:s,demand,available,shortage,cost});
      }else{
        const id=key(s);
        if(!equipment.has(id))equipment.set(id,{name:s.name,unit:s.unit,demand:0,series:daily.map(()=>0)});
        const e=equipment.get(id);
        e.demand+=demand;
        for(let t=first;t<=last;t++){
          e.series[t-a]+=load;
          if(s.unit==='h')daily[t-a].hours+=load;
        }
      }
    }
  }
  for(const d of daily){
    stats.peak=Math.max(d.crews,stats.peak);
    stats.peakHours=Math.max(d.hours,stats.peakHours);
    stats.crewDays+=d.crews;
    stats.hours+=d.hours;
    if(model.limit!=null&&d.crews>model.limit)stats.overload++;
  }
  stats.conflicts=new Set(active.filter(r=>r.conflict).map(r=>r.row.owner)).size;
  const fleet=[...equipment.values()].map(e=>{
    const peak=Math.max(...e.series);
    const units=e.unit==='h'?Math.max(1,Math.ceil(peak/shift-eps)):null;
    return {...e,peak,units};
  });
  stock.sort((x,y)=>(y.cost||0)-(x.cost||0));
  return {start,end,active,waiting,fleet,stock,stats,daily,shift,limit:model.limit};
}

export function productionCSV(period){
  const lines=[],{start,end,active,waiting,fleet,stock,daily,limit,shift}=period;
  const add=(...values)=>lines.push(values.map(v=>csvCell(typeof v==='number'?Number(v.toFixed(6)).toString().replace('.',','):v)).join(';'));
  add('Projeção de produção',start,end);
  add('Dia','Equipes em trabalho','Capacidade de equipes','Equipes em espera potencial','Horas de equipamentos');
  for(const d of daily)add(d.date,d.crews,limit,d.waiting,d.hours);
  add('Trecho','Nome','Serviço','Responsável','Dias ativos','Equipes','Quantidade','Unidade','Conflito de responsável','Ritmo excedido','Impedido');
  for(const x of active){
    const r=x.row;
    add(r.code,r.name,r.service||r.discipline,r.responsible,x.days,r.crews,x.quantity,r.unit,x.conflict?'Sim':'Não',x.capacityExceeded?'Sim':'Não',r.blocked?'Sim':'Não');
  }
  add('Trecho','Espera potencial em dias','Equipes','Custo projetado de espera (R$)');
  for(const x of waiting)add(x.row.code,x.idle,x.row.crews,x.row.idleRate?x.idleCost:null);
  add('Máquina','Unidade','Demanda','Pico diário','Jornada (h)','Máquinas equivalentes no pico');
  for(const x of fleet)add(x.name,x.unit,x.demand,x.peak,shift,x.units);
  add('Trecho','Serviço','Material','Unidade','Demanda','Disponível','A comprar','Compra estimada (R$)');
  for(const x of stock)add(x.row.code,x.row.service||x.row.discipline,x.resource.name,x.resource.unit,x.demand,x.available,x.shortage,x.cost);
  return '\uFEFF'+lines.join('\r\n');
}
