// The service total is always 100%. Reservations limit the new commitment
// but must never change what a percentage means.
function readDecimal(value){
  if(typeof value==='number')return value;
  if(typeof value!=='string')return NaN;
  let s=value.trim();
  if(/^\d{1,3}(?:\.\d{3})+,\d*$/.test(s))s=s.replaceAll('.','');
  return /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(s)?Number(s.replace(',','.')):NaN;
}

const decimal=new Intl.NumberFormat('pt-BR',{useGrouping:false,maximumFractionDigits:6});
const precise=new Intl.NumberFormat('pt-BR',{useGrouping:false,maximumSignificantDigits:12});
export function goalNumber(value){
  if(!Number.isFinite(value))return '';
  return value>0&&(value<0.000001||value<100&&value>99.999999)
    ?precise.format(value):decimal.format(value);
}

export function shareOfService(quantity,total){
  return total>0 && Number.isFinite(quantity)?quantity/total*100:NaN;
}

export function goalPercent(quantity,total){
  const value=shareOfService(quantity,total);
  return Number.isFinite(value)?goalNumber(value)+'%':'—';
}

export function commitmentGoal(input,total){
  const byPercent=input.percentage!=null;
  const raw=byPercent?input.percentage:input.quantity;
  const value=readDecimal(raw);
  const empty=raw==null||typeof raw==='string'&&!raw.trim();
  const invalid=!Number.isFinite(value)||value<=0;
  if(empty||invalid||!(total>0)){
    return {empty,quantity:null,percentage:null,error:empty?'Informe a meta em quantidade ou percentual.':
      invalid?'Informe uma meta maior que zero.':'Selecione um serviço com quantidade prevista.'};
  }
  // Never feed the rounded, derived display value back into the calculation.
  // Preserve exact physical quantities, including a full or reprogrammed balance.
  const percentage=byPercent?value:shareOfService(value,total);
  const quantity=byPercent?(value===100?total:value*total/100):value;
  const error=percentage>100||quantity>total?'A meta não pode ultrapassar 100% do serviço.':
    !Number.isFinite(quantity)||quantity<=0?'Informe uma meta maior que zero.':'';
  return {empty:false,quantity,percentage,error};
}
