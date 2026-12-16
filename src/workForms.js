import {today} from './model.js';

// Shared dialog, isolated payloads. Unrelated empty number fields would fail
// project validation when posting field entries and incurred expenses.
export function workDraft(type,initial,sections){
 const sectionId=initial.sectionId||sections[0]?.id||'';
 switch(type){
  case 'entry': return {date:today(),sectionId,team:initial.team||sections.find(s=>s.id===sectionId)?.responsible||'',quantity:'',note:''};
  case 'expense': return {date:today(),sectionId,paid:false,amount:'',supplier:'',description:''};
  case 'section': return {unit:'m',discipline:'Drenagem',...initial};
  case 'resource': return {priceDate:today(),unit:'m',category:'Material',quantity:'',price:'',used:0,stock:0,...initial,sectionId};
  case 'project': return {name:'',location:''};
  default: throw Error('Formulário de obra inválido.');
 }
}
