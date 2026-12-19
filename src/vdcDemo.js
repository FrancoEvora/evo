import {demoRecords} from './vdcRecords.js';
import {demoModel} from './vdcModel.js';
import {defaultCash} from './vdcCash.js';
import {today} from './model.js';
import {shiftDay} from './schedule.js';

// Deliberately illustrative inputs. Real jobs always start with their own data.
export function demoVdc(data,day=today()){
  if(!data.demo||!data.coordinationSample||data.vdc)return data;
  if(!['P01','P02','A01','D01','D03'].every(id=>data.sections.some(s=>s.id===id)))return data;
  const scenarios=[
    {id:'demo-sequencia',name:'Redes antes da pavimentação',start:day,overrides:{
      D01:{productivity:18,duration:4},D03:{productivity:15,duration:6},
      A01:{predecessors:['D01'],productivity:35,duration:4},
      P01:{predecessors:['A01','D03'],duration:8,idleRate:950,release:day},P02:{duration:5}}},
    {id:'demo-reforco',name:'Reforço nas redes',start:day,overrides:{
      D01:{crews:2,productivity:18,dailyCost:1200,mobilization:1600},
      D03:{crews:2,productivity:15,dailyCost:1200},
      A01:{predecessors:['D01'],crews:2,productivity:35,dailyCost:1150},
      P01:{predecessors:['A01','D03'],duration:8,idleRate:950,release:day},P02:{duration:5}}}
  ];
  return {...data,vdc:{scenarios,model:demoModel(data),records:demoRecords(data),goals:{deadline:shiftDay(day,14),crews:5,budget:610000},
    cash:{...defaultCash(day),opening:90000,lag:7,receipts:[
      {id:'capital-1',name:'Aporte ilustrativo 1',date:shiftDay(day,5),amount:125000},
      {id:'capital-2',name:'Aporte ilustrativo 2',date:shiftDay(day,18),amount:160000}]}}};
}
