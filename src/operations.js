import {sectionMetrics,today} from './model.js';
import {weeklySchedule} from './schedule.js';

export function productionSummary(data,asOf=today(),weekOf=asOf){
 const week=weeklySchedule(data,asOf,weekOf);
 const sections=data.sections.map(s=>({...s,...sectionMetrics(data,s)}));
 const disciplines=new Map();
 let weight=0, earned=0, actual=0, forecast=0, budget=0, covered=0;
 for(const s of sections){
   const d=disciplines.get(s.discipline)||{name:s.discipline,count:0,coverage:0,actual:0,budget:0,earned:0,weight:0};
   d.count++;
   d.actual+=s.actual;
   d.budget+=s.budget;
   actual+=s.actual;
   forecast+=s.forecast;
   budget+=s.budget;
   if(s.budget>0&&!s.needsQuantityReview){
     weight+=s.budget;
     earned+=s.budget*s.pct;
     covered++;
     d.coverage++;
     d.earned+=s.budget*s.pct;
     d.weight+=s.budget;
   }
   disciplines.set(s.discipline,d);
 }
 const active=sections.filter(s=>s.status==='Em execução');
 const pending=data.entries.filter(e=>e.state==='pending');
 const review=sections.filter(s=>s.needsQuantityReview);
 const overdue=sections.filter(s=>s.deadline&&s.deadline<asOf&&s.pct<100);
 const blocked=sections.filter(s=>s.blocked);
 const unpriced=sections.filter(s=>!s.budget);
 const progress=weight?earned/weight:null;
 const plan=data.schedule||[];
 const uncovered=sections.filter(s=>s.pct<100&&!s.needsQuantityReview&&!plan.some(p=>p.sectionId===s.id&&p.end>=asOf));
 return {week,active,overdue,pending,review,blocked,unpriced,uncovered,progress,covered,actual,budget,forecast,
   byDiscipline:[...disciplines.values()].map(d=>({...d,progress:d.weight?d.earned/d.weight:null})).sort((a,b)=>b.budget-a.budget)};
}
