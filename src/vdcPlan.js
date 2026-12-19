// One remaining activity per service or, for an unassigned selection, per area.
// The forward and backward passes are independent of the UI and never write
// projected dates, costs or quantities back to the approved project.
import {estimateAreas} from './areaBudget.js';
import {serviceOrigin} from './areaDrawings.js';
import {validAreaDate} from './areaSchema.js';
import {today} from './model.js';

const EPS=1e-7;
const record=o=>o!==null&&typeof o==='object'&&(Object.getPrototypeOf(o)===null||Object.getPrototypeOf(o)===Object.prototype);
const label=(s,max=200)=>typeof s==='string'&&s.trim().length>0&&s.length<=max;
const identifier=s=>label(s)&&!['__proto__','prototype','constructor'].includes(s);
const date=s=>s===''||validAreaDate(s);
const day=s=>Date.parse(s+'T00:00:00Z')/86400000;
const iso=n=>{
  if(!Number.isInteger(n)||n>2932896||n< -719162)throw Error('As datas projetadas excedem o calendário. Revise a duração e o início.');
  return new Date(n*86400000).toISOString().slice(0,10);
};
function money(n){
  const cents=Math.round((n+Number.EPSILON*n)*100);
  if(!Number.isSafeInteger(cents))throw Error('O custo excede a precisão de centavos. Confira as quantidades, os preços e as diárias.');
  return cents/100;
}

const ranges={crews:[1,1000],duration:[1,36500],productivity:[0,1e9],dailyCost:[0,1e12],idleRate:[0,1e12],mobilization:[0,1e12],cost:[0,1e12]};
function validateScenario(s,persist){
  if(!record(s)||(persist&&(!label(s.name,120)||!label(s.id,120)||!identifier(s.id))))throw Error('Identifique o cenário com um nome de até 120 caracteres.');
  if(s.start!==undefined&&!date(s.start))throw Error('Confira a data inicial do cenário.');
  if(s.overrides===undefined)return;
  if(!record(s.overrides)||Object.keys(s.overrides).length>2000)throw Error('Configuração de atividades inválida.');
  let edges=0;
  for(const [id,changes] of Object.entries(s.overrides)){
    if(!identifier(id)||!record(changes))throw Error('Atividade inválida no cenário.');
    for(const [key,value] of Object.entries(changes)){
      if(key==='predecessors'){
        if(!Array.isArray(value)||value.length>1000||!value.every(identifier)||new Set(value).size!==value.length)
          throw Error('Confira as atividades anteriores. Use referências válidas, sem repetição.');
        if(value.includes(id))throw Error('Dependência circular. Uma atividade não pode depender dela mesma.');
        edges+=value.length;
        if(edges>50000)throw Error('Cenário com mais de 50.000 vínculos.');
      }else if(key==='release'){
        if(!date(value))throw Error('Confira a data de liberação.');
      }else{
        if(!Object.hasOwn(ranges,key))throw Error('Campo de simulação desconhecido.');
        const [min,max]=ranges[key];
        if(!Number.isFinite(value)||value<min||value>max||((key==='crews'||key==='duration')&&!Number.isInteger(value))||(key==='productivity'&&!value))
          throw Error('Informe de 1 a 1.000 equipes, 1 a 36.500 dias inteiros, produtividade positiva e custos não negativos dentro dos limites.');
      }
    }
  }
}

// Topological order even when the user chose a different display order.
// Trace one actual loop for correction instead of listing downstream tasks.
function topology(items){
  const rows=new Map(items.map(r=>[r.id,r]));
  const pending=new Map(),next=new Map(),order=[];
  for(const r of items){
    let count=0;
    for(const key of r.predecessors)if(rows.has(key)){
      if(!next.has(key))next.set(key,[]);
      next.get(key).push(r.id);count++;
    }
    pending.set(r.id,count);
    if(!count)order.push(r);
  }
  for(let i=0;i<order.length;i++){
    for(const id of next.get(order[i].id)||[]){
      pending.set(id,pending.get(id)-1);
      if(!pending.get(id))order.push(rows.get(id));
    }
  }
  if(order.length!==items.length){
    let row=items.find(r=>pending.get(r.id));
    const visited=new Map(),trace=[];
    while(!visited.has(row.id)){
      visited.set(row.id,trace.length);trace.push(row);
      row=rows.get(row.predecessors.find(id=>pending.get(id)>0));
    }
    const cycle=trace.slice(visited.get(row.id)).reverse();
    const names=[...cycle,cycle[0]].slice(0,9).map(r=>[r.code,r.service||r.discipline].filter(Boolean).join(' ')||r.id);
    throw Error('Dependência circular entre atividades. Revise '+names.join(' → ')+(cycle.length>8?' …':'')+'.');
  }
  return {order,next,rows};
}

export function validateScenarios(value){
  if(value===undefined)return;
  if(!Array.isArray(value)||value.length>25)throw Error('Mantenha até 25 cenários por obra.');
  const ids=new Set();
  for(const s of value){
    validateScenario(s,true);
    if(ids.has(s.id))throw Error('Há cenários com a mesma identificação.');
    ids.add(s.id);
    topology(Object.entries(s.overrides||{}).map(([id,x])=>({id,predecessors:x.predecessors||[]})));
  }
  return value;
}

function group(records){
  const groups=new Map();
  for(const r of records)if(r.sectionId){
    if(!groups.has(r.sectionId))groups.set(r.sectionId,[]);
    groups.get(r.sectionId).push(r);
  }
  return groups;
}

function projectInputs(data,asOf){
  const transferred=new Map();
  for(const p of data.schedule||[])if(p.originId)transferred.set(p.originId,(transferred.get(p.originId)||0)+p.quantity);
  const commitments=(data.schedule||[]).map(p=>({...p,quantity:p.quantity-(transferred.get(p.id)||0)}))
    .filter(p=>p.quantity>EPS).sort((a,b)=>a.start.localeCompare(b.start));
  return {
    resources:group(data.resources),
    commitments:group(commitments),
    records:group(data.entries.filter(e=>e.kind!=='standalone'&&validAreaDate(e.date)&&e.date<=asOf&&['approved','pending'].includes(e.state)))
  };
}

// A single area quote contributes once. An even split matches the existing
// mean-of-service-fractions calculation in the timeline, to the last cent.
function areaShare(amount,size,index){
  if(amount==null)return null;
  const cents=Math.round(money(amount)*100);
  return (Math.floor(cents/size)+(index<cents%size?1:0))/100;
}

function activity(input,estimate,service,index,overrides,asOf){
  const {area}=estimate,s=service?.section,id=s?.id||area.id;
  if(!identifier(id))throw Error('Há uma atividade sem identificação válida.');
  const config=Object.hasOwn(overrides,id)?overrides[id]:{};
  const review=!!s?.needsQuantityReview, target=review?0:s?.target??area.selection?.target??0;
  const entries=input.records.get(id)||[],records=entries.filter(e=>e.state==='approved');
  const approved=records.reduce((n,e)=>n+e.quantity,0);
  const pending=entries.filter(e=>e.state==='pending').reduce((n,e)=>n+e.quantity,0);
  const completed=!!s&&target>0&&approved+EPS>=target;
  const remaining=completed?0:Math.max(0,target-approved),fraction=target?remaining/target:1;
  const observedDays=new Set(records.map(e=>e.date)).size;
  const observed=observedDays?approved/observedDays:null;
  const last=records.reduce((d,e)=>d<e.date?e.date:d,'');
  const plans=input.commitments.get(id)||[];
  // Only the current interval can contain approvals and still be open.
  // Keep the latest unmet dependency when a whole commitment has just
  // expired. An overdue pipeline must not silently release the pavement.
  const fulfilled=p=>records.reduce((n,e)=>n+(e.date>=p.start&&e.date<=p.end?e.quantity:0),0)+EPS>=p.quantity;
  const open=plans.filter(p=>p.start>asOf||(p.end>=asOf&&!fulfilled(p)));
  const latest=plans.at(-1);
  const links=!open.length&&!completed&&latest&&!fulfilled(latest)?[latest]:open;
  const basis=open.length?open:plans;
  const qty=basis.reduce((n,p)=>n+p.quantity,0);
  const days=basis.reduce((n,p)=>n+(day(p.end)-day(p.start)+1),0);
  const declared=basis.find(p=>p.capacity>0)?.capacity;
  const productivity=config.productivity??declared??(days>0?qty/days:observed);
  const rateSource=config.productivity?'Cenário':declared?'Capacidade do compromisso':days?'Média programada':observed?'Média dos dias com aprovação':'Sem ritmo';
  const crews=config.crews??1;
  const inferred=productivity>0&&remaining>0?Math.max(1,Math.ceil(remaining/(crews*productivity)-1e-10)):null;
  const duration=completed?0:config.duration??inferred??1;
  if(duration>36500)throw Error('Prazo acima de 36.500 dias em '+area.code+'. Confira o ritmo e a quantidade.');
  const declaredStart=open[0]?.start||(!plans.length?area.date:'')||'';
  const release=config.release??declaredStart;
  const predecessors=config.predecessors??[...new Set(links.map(p=>p.predecessorId).filter(Boolean))];
  const deadline=area.date||(validAreaDate(s?.deadline)?s.deadline:'');
  const block=s?.blocked?s:links.find(p=>p.blocked);
  const sharedBudget=estimate.mode==='area'&&estimate.services.length>1;
  const quote=estimate.mode==='area'?areaShare(estimate.amount,Math.max(1,estimate.services.length),index):service?.amount;
  const baseCost=money(config.cost??quote??0);
  const warnings=[];
  const incomplete=config.cost===undefined&&!(estimate.mode==='area'?estimate.complete:service?.complete);
  const partial=incomplete||(!completed&&crews>1&&config.dailyCost===undefined);
  if(sharedBudget)warnings.push('Orçamento global dividido igualmente entre os serviços do trecho.');
  if(config.cost===undefined&&quote==null)warnings.push('Sem orçamento. A soma considera somente os custos conhecidos.');
  else if(incomplete)warnings.push('Há recursos sem preço ou quantidade.');
  if(!completed){
    if(!s)warnings.push('Trecho sem serviço vinculado. Confira a execução e a meta.');
    if(review)warnings.push('Confira a quantidade do serviço antes de liberar.');
    if(!config.duration&&!inferred)warnings.push('Duração provisória de 1 dia. Informe o ritmo ou a duração.');
    if(config.duration&&inferred&&duration<inferred)warnings.push('A duração fixa exige ritmo superior ao das equipes previstas.');
    if(block)warnings.push('Impedimento sem data de solução. '+(block.blockReason||block.reason||'Confirme a liberação.'));
    if(crews>1&&config.dailyCost===undefined)warnings.push('Equipe adicional sem diária informada.');
    if(pending>0)warnings.push('Produção em conferência ainda integra o saldo a executar.');
    if(plans.length&&!open.length)warnings.push('Saldo sem compromisso em aberto.');
    if(!plans.length&&!area.date&&!config.release)warnings.push('Sem data de início. Foi usada a disponibilidade do cenário.');
  }
  const resources=(input.resources.get(id)||[]).map(r=>{
    const needed=r.quantity*fraction;
    return {...r,needed,shortage:r.category!=='Material'?0:Number.isFinite(r.stock)?Math.max(0,needed-r.stock):null};
  });
  const origin=serviceOrigin(area,s)||s?.source;
  return {id,sectionId:s?.id||'',areaId:area.id,code:area.code,name:area.name,street:area.street,
    service:s?.service||'',discipline:s?.discipline||'Sem serviço',fileId:origin?.fileId||'',
    responsible:String(open[0]?.responsible||s?.responsible||''),position:area.position,target,remaining,unit:s?.unit||area.selection?.unit||'',
    approved,pending,actualPct:completed?100:target?100*approved/target:0,completed,completionDate:completed?last:'',
    productivity,rateSource,observed,observedDays,crews,release,declaredStart,deadline,duration,fixedDuration:config.duration??null,
    predecessors:[...predecessors],blocked:!completed&&!!block,estimated:!completed&&!config.duration&&!inferred,
    resources,sharedBudget,baseCost,partial,baseRemaining:money(baseCost*fraction),
    mobilization:completed?0:money(config.mobilization??0),dailyCost:config.dailyCost??0,idleRate:config.idleRate??0,warnings};
}

// Calendar dates are inclusive in the UI. Each finish-to-start edge therefore
// advances by a day. Release constraints are lower bounds, not dependencies.
function solve(rows,start){
  const graph=topology(rows),origin=day(start),times=new Map();
  let finish=origin-1;
  for(const row of graph.order){
    const available=Math.max(origin,row.release?day(row.release):origin);
    let es=available;
    for(const id of row.predecessors)es=Math.max(es,times.get(id).ef+1);
    const ef=row.completed?day(row.completionDate):es+row.duration-1;
    if(row.completed)es=ef;
    else finish=Math.max(finish,ef);
    times.set(row.id,{es,ef});
    row.successors=graph.next.get(row.id)||[];
    row.start=row.earlyStart=iso(es);
    row.end=row.earlyEnd=iso(ef);
    row.idleDays=row.completed?0:es-available;
    row.crewCost=money((row.crews-1)*row.duration*row.dailyCost);
    row.idleCost=money(row.crews*row.idleDays*row.idleRate);
    const extra=row.crewCost+row.idleCost+row.mobilization;
    row.cost=money(row.baseCost+extra);
    row.remainingCost=money(row.baseRemaining+extra);
    if(row.deadline&&row.end>row.deadline&&!row.completed)row.warnings.push('Término projetado após o prazo cadastrado.');
  }
  for(let i=graph.order.length-1;i>=0;i--){
    const row=graph.order[i],t=times.get(row.id);
    let lf=finish,free=finish;
    for(const id of row.successors){
      if(graph.rows.get(id).completed)continue;
      const next=times.get(id);
      lf=Math.min(lf,next.ls-1);free=Math.min(free,next.es-1);
    }
    if(row.completed)lf=t.ef;
    t.ls=row.completed?t.es:lf-row.duration+1;
    row.lateStart=iso(t.ls);
    row.lateEnd=iso(lf);
    row.float=t.ls-t.es;
    row.freeFloat=row.completed?0:free-t.ef;
    row.critical=!row.completed&&row.float===0;
  }
  return {start,end:iso(Math.max(origin,finish)),duration:finish-origin+1,
    criticalIds:graph.order.filter(r=>r.critical).map(r=>r.id)};
}

function availability(rows){
  const events=[],owners=new Map();
  let conflicts=0,peakCrews=0,crewDays=0,active=0;
  for(const r of rows){
    if(r.completed)continue;
    crewDays+=r.crews*r.duration;
    events.push([day(r.start),r.crews],[day(r.end)+1,-r.crews]);
    const owner=r.responsible.trim().toLowerCase();
    if(!owner||owner==='a definir')continue;
    if(!owners.has(owner))owners.set(owner,[]);
    owners.get(owner).push(r);
  }
  events.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
  for(const [,change] of events){active+=change;peakCrews=Math.max(peakCrews,active);}
  for(const own of owners.values()){
    own.sort((a,b)=>a.start.localeCompare(b.start));
    for(let i=0;i<own.length;i++)for(let j=i+1;j<own.length&&own[j].start<=own[i].end;j++){
      conflicts++;own[i].overbooked=true;own[j].overbooked=true;
    }
  }
  for(const row of rows)if(row.overbooked)row.warnings.push('Responsável também alocado em outra atividade neste período.');
  return {peakCrews,crewDays,conflicts};
}

function project(data,scenario,asOf,recovery){
  if(!validAreaDate(asOf))throw Error('Confira a data de referência.');
  if(scenario!=null)validateScenario(scenario,false);
  const overrides=scenario?.overrides||{},start=scenario?.start>asOf?scenario.start:asOf;
  const input=projectInputs(data,asOf),warnings=[];
  const rows=estimateAreas(data).rows.flatMap(estimate=>
    (estimate.services.length?estimate.services:[null]).map((service,i)=>activity(input,estimate,service,i,overrides,asOf)));
  const ids=new Set(rows.map(r=>r.id));
  if(ids.size!==rows.length)throw Error('Identificação repetida entre as atividades da obra.');
  if(recovery)warnings.push('As dependências foram desconsideradas para revisão. Corrija o plano antes de aprovar.');
  if(scenario?.start&&scenario.start<asOf)warnings.push('O início foi atualizado para a data de referência.');
  const orphan=Object.keys(overrides).filter(id=>!ids.has(id)).length;
  if(orphan)warnings.push('Configurações de atividades ausentes no projeto foram ignoradas ('+orphan+').');
  for(const r of rows){
    if(recovery)r.predecessors=[];
    else if(r.predecessors.some(id=>!ids.has(id)))throw Error('Atividade anterior ausente em '+r.code+'. Revise as dependências do cenário.');
  }
  const schedule=solve(rows,start),coverage=availability(rows);
  const sum=key=>money(rows.reduce((total,r)=>total+r[key],0));
  const partial=!rows.length||rows.some(r=>r.partial);
  if(!rows.length)warnings.push('Defina os trechos em Quantitativos.');
  else if(partial)warnings.push('Custo parcial. Há atividades ou recursos sem preço informado.');
  if(rows.some(r=>r.estimated))warnings.push('Prazos provisórios de 1 dia para atividades sem ritmo ou duração.');
  if(rows.some(r=>r.blocked))warnings.push('O prazo pressupõe a liberação dos impedimentos.');
  if(rows.some(r=>r.sharedBudget))warnings.push('O orçamento global de cada trecho foi dividido entre os serviços.');
  if(coverage.conflicts)warnings.push('Há atividades simultâneas com o mesmo responsável. Confira a disponibilidade.');
  return {rows,...schedule,...coverage,asOf,criticalCount:schedule.criticalIds.length,
    cost:sum('cost'),remainingCost:sum('remainingCost'),baseCost:sum('baseCost'),
    crewCost:sum('crewCost'),idleCost:sum('idleCost'),mobilization:sum('mobilization'),
    partial,warnings,recovered:recovery,invalid:recovery};
}

export function buildVdcPlan(data,scenario,asOf=today()){
  return project(data,scenario,asOf,false);
}

export function recoverVdcPlan(data,asOf=today()){
  return project(data,null,asOf,true);
}
