import {areaRows,validAreaDate} from './areaSchema.js';
import {validateData} from './model.js';

export function moveArea(data,id,position){
  const ids=areaRows(data).map(a=>a.id);
  const index=ids.indexOf(id);
  if(index<0)throw Error('O trecho não pertence a esta obra.');
  if(!Number.isInteger(position)||position<1||position>ids.length)
    throw Error('Informe uma posição válida na sequência de execução.');
  if(position===index+1)return data;
  ids.splice(index,1);
  ids.splice(position-1,0,id);
  return validateData({...data,areaOrder:ids});
}

export function setAreaDate(data,id,date){
  return setAreaDates(data,[{area:{id},date}]);
}

export function setAreaDates(data,changes){
  const ids=new Set(areaRows(data).map(a=>a.id));
  const areaPlan={...data.areaPlan};
  for(const {area:{id},date} of changes){
    if(!ids.delete(id))throw Error('Trecho repetido ou ausente nesta obra.');
    if(date!==''&&!validAreaDate(date))throw Error('Confira a data de execução.');
    const item={...areaPlan[id]};
    if(date)item.date=date;
    else delete item.date;
    if(Object.keys(item).length)areaPlan[id]=item;
    else delete areaPlan[id];
  }
  return validateData({...data,areaPlan});
}
