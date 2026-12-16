import {serviceLabel} from './serviceLabel.js';
import React,{useMemo,useState} from 'react';
import {MapPinned,Ruler,Save} from 'lucide-react';
import {Modal} from './Forms.jsx';
import {units} from './model.js';
import {extentInMeters,goalLimits,parseTarget,renameCadObject,renameSection,setExecutionGoal} from './sectionAction.js';
import './sectionAction.css';

const decimal=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:9});
const amount=(value,unit)=>decimal.format(value)+' '+unit;
const fieldValue=value=>String(value).replace('.',',');

function Goal({data,section,form,change,measure}) {
  const meters=extentInMeters(data,section);
  const {minimum,reported,reserved,fixedUnit}=useMemo(()=>goalLimits(data,section),[data,section]);
  const canUseLength=meters!==null&&(!fixedUnit||section.unit==='m');
  let target;
  try{target=parseTarget(form.quantity);}catch{/* Display validation when the amount is submitted. */}
  return <>
    <div className="sa-summary">
      <strong>{serviceLabel(section)}</strong>
      <span>{!section.areaId&&section.discipline&&section.discipline+' · '}{section.needsQuantityReview?'Meta a conferir':'Meta atual de '+amount(section.target,section.unit)}</span>
      {reported>0&&<span>Execução informada de {amount(reported,section.unit)}</span>}
      {reserved>0&&<span>Saldo programado de {amount(reserved,section.unit)}</span>}
    </div>
    {section.takeoff?
      <p className="quantity-review">Esta meta usa objetos do projeto. Confira a memória de cálculo em Quantitativos para preservar o vínculo com o desenho.</p>:
      <>
        {canUseLength&&<button type="button" className="btn secondary sa-measure" onClick={()=>change({unit:'m',quantity:fieldValue(meters)})}>
          <Ruler size={16}/>Usar extensão do trecho · {amount(meters,'m')}
        </button>}
        <div className="sa-fields">
          <label className="field"><span>Quantidade</span>
            <input inputMode="decimal" placeholder="Ex. 125,5" required maxLength={30} value={form.quantity} onChange={e=>change({quantity:e.target.value})}/>
          </label>
          <label className="field"><span>Unidade</span>
            <select value={form.unit} required disabled={fixedUnit} onChange={e=>change({unit:e.target.value})}>
              {units.map(u=><option key={u}>{u}</option>)}
            </select>
          </label>
        </div>
        {fixedUnit&&<p className="form-hint">A unidade acompanha os registros existentes.{minimum>0?' Meta mínima de '+amount(minimum,section.unit)+'.':''}</p>}
        <label className="check">
          <input type="checkbox" required checked={form.confirmed} disabled={!target} onChange={e=>change({confirmed:e.target.checked})}/>
          <span>Confiro a quantidade e adoto {target?<strong>{amount(target,form.unit)}</strong>:'este valor'} como meta de execução deste serviço.</span>
        </label>
      </>}
    {measure&&<button type="button" className="text-button" onClick={measure}>
      <MapPinned size={16}/>{section.takeoff?'Conferir em Quantitativos':'Medir no projeto'}
    </button>}
  </>;
}

export default function SectionAction({data,dialog,onSave,onClose,onAction}) {
  const cad=dialog.type==='renameCad',goal=dialog.type==='goal';
  const section=data.sections.find(s=>s.id===dialog.sectionId);
  const alias=cad&&data.cadAliases?.[dialog.id]?.name;
  const [form,setForm]=useState(()=>({
    name:cad?alias||'':section?.name||'',street:section?.street||'',
    quantity:section&&!section.needsQuantityReview?fieldValue(section.target):'',
    unit:goal&&section?.needsQuantityReview&&extentInMeters(data,section)!==null&&
      !goalLimits(data,section).fixedUnit?'m':section?.unit||'m',
    confirmed:false,reset:false
  }));
  const [busy,setBusy]=useState(false),[error,fail]=useState('');
  const title=goal?'Meta de execução':cad?'Renomear objeto':'Renomear trecho';
  const change=fields=>{fail('');setForm(prev=>({...prev,confirmed:false,reset:false,...fields}));};
  if(!cad&&!section)return <Modal title={title} onClose={onClose}><p role="alert">Trecho não encontrado. Reabra a obra.</p></Modal>;
  const locked=goal&&!!section.takeoff;
  const measure=onAction&&(()=>{onClose();onAction({type:'takeoff',sectionId:section.id});});
  async function submit(event) {
    event.preventDefault();
    if(busy||locked)return;
    setBusy(true);fail('');
    try{
      const {sectionId,id}=dialog;
      let next,action;
      if(cad){
        next=renameCadObject(data,{id,name:form.name,reset:form.reset});
        action='Objeto CAD · '+dialog.objectName+' · '+(form.reset?'Nome original restaurado':next.cadAliases[id].name);
      }else if(goal){
        next=setExecutionGoal(data,{sectionId,...form});
        const updated=next.sections.find(s=>s.id===sectionId);
        action='Meta de execução · '+serviceLabel(updated)+' · '+amount(updated.target,updated.unit);
      }else{
        next=renameSection(data,{sectionId,name:form.name,street:form.street});
        action='Trecho renomeado · '+section.name+' → '+form.name.trim();
      }
      await onSave(next,action);
      onClose();
    }catch(e){fail(e.message);}
    finally{setBusy(false);}
  }
  return <Modal title={title} onClose={()=>!busy&&onClose()}>
    <form className="sa-form" onSubmit={submit}>
      <fieldset disabled={busy}>
        {goal?<Goal {...{data,section,form,change,measure}}/>:<>
          {cad&&<div className="sa-summary">
            <span>Identificação no projeto</span>
            <strong>{dialog.objectName}</strong>
          </div>}
          <label className="field"><span>{cad?'Nome na obra':'Nome do trecho'}</span>
            <input autoFocus required={!form.reset} maxLength={200} value={form.name}
              onFocus={e=>e.target.select()} onChange={e=>change({name:e.target.value})}
              placeholder={cad?dialog.objectName:'Ex. Acesso principal'}/>
          </label>
          {cad?<>
            {alias&&<button type="button" className="text-button" onClick={()=>change({reset:true,name:''})}>Usar nome original</button>}
            <p className="form-hint">{form.reset?'Salve para voltar ao nome original.':'O nome fica salvo nesta obra. O arquivo CAD permanece intacto.'}</p>
          </>:<>
            <label className="field"><span>Rua ou setor</span>
              <input maxLength={200} value={form.street} onChange={e=>change({street:e.target.value})}/>
            </label>
            {dialog.suggestedStreet&&form.street!==dialog.suggestedStreet&&
              <button type="button" className="text-button" onClick={()=>change({street:dialog.suggestedStreet})}>Usar via sugerida · {dialog.suggestedStreet}</button>}
            <p className="form-hint">O traçado, a meta, os compromissos e as medições serão preservados.</p>
          </>}
        </>}
      </fieldset>
      {error&&<p className="form-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn secondary" disabled={busy} onClick={onClose}>{locked?'Fechar':'Cancelar'}</button>
        {!locked&&<button type="submit" className="btn primary" disabled={busy||(goal?!form.confirmed:!form.reset&&!form.name.trim())}>
          <Save size={16}/>{busy?'Salvando…':goal?'Salvar meta':'Salvar nome'}
        </button>}
      </div>
    </form>
  </Modal>;
}
