import {serviceLabel} from './serviceLabel.js';
import React,{useEffect,useState} from 'react';
import ResourceSuggestions from './ResourceSuggestions';
import {resourceUnits,draftSuggestedResource} from './resourceCatalog';
import {X,Loader2} from 'lucide-react';
import {workDraft} from './workForms.js';
import {disciplines,units} from './model';
export function Modal({title,subtitle,children,onClose,wide=false}){useEffect(()=>{const f=e=>{if(e.key==='Escape')onClose();};document.addEventListener('keydown',f);return()=>document.removeEventListener('keydown',f);},[onClose]);return <div className="modal-backdrop" onClick={e=>{if(e.target===e.currentTarget)onClose();}}><section role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide?'wide':''}`}><div className="modal-heading"><div><h2>{title}</h2>{subtitle&&<p>{subtitle}</p>}</div><button className="icon-button" aria-label="Fechar janela" onClick={onClose}><X size={21}/></button></div>{children}</section></div>;}
export function Field({label,name,form,set,type='text',options,disabled=false,required=false,min,step,placeholder,children}){return <label className="field"><span>{label}{required&&' *'}</span>{options?<select name={name} disabled={disabled} value={form[name]??''} onChange={e=>set({...form,[name]:e.target.value})} required={required}><option value="">Selecione</option>{options.map(o=><option key={typeof o==='string'?o:o.value} value={typeof o==='string'?o:o.value}>{typeof o==='string'?o:o.label}</option>)}</select>:type==='textarea'?<textarea name={name} value={form[name]??''} onChange={e=>set({...form,[name]:e.target.value})} rows="3" required={required} maxLength="2000" placeholder={placeholder}/>:<input name={name} disabled={disabled} type={type} value={form[name]??''} onChange={e=>set({...form,[name]:e.target.value})} required={required} min={min} step={step} maxLength={type==='text'?200:undefined} placeholder={placeholder}/ >}{children}</label>;}
export function EditForm({type,initial={},sections,resources=[],onSubmit,onClose}){
 const [f,set]=useState(()=>workDraft(type,initial,sections)),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const setForm=next=>{
 if(type==='entry'&&next.sectionId!==f.sectionId){
   const to=sections.find(s=>s.id===next.sectionId);
   set({...next,team:to?.responsible||'',quantity:''});
   return;
 }
 if(type==='resource'&&!initial.id&&next.sectionId!==f.sectionId&&f.catalogId)set({...next,name:'',unit:'m',quantity:'',price:'',used:0,stock:0,source:'',catalogId:null,stage:'',catalogNote:'',executionProfile:''});else set(next);};
 const field=(label,name,props={})=><Field label={label} name={name} form={f} set={setForm} {...props}/>;
 const sOptions=sections.map(s=>({label:serviceLabel(s),value:s.id}));
 const sectionLabel=sections.some(s=>s.areaId)?'Trecho e serviço':'Trecho';
 return <form onSubmit={async e=>{e.preventDefault();setError('');setBusy(true);try{await onSubmit(type==='section'&&initial.areaId?{...f,service:f.service?.trim()||''}:f);}catch(e){setError(e.message);}finally{setBusy(false);}}}>
 {type==='section'&&<>
   <div className="form-grid">
     {field('Nome do trecho','name',{disabled:!!initial.areaId,required:!initial.areaId,placeholder:'Ex. Acesso principal'})}
     {field('Rua ou setor','street',{disabled:!!initial.areaId,required:!initial.areaId})}
     {field('Disciplina','discipline',{options:disciplines,required:true})}
     {initial.areaId&&field('Nome do serviço','service',{placeholder:'Ex. Assentamento de tubos'})}
     {field('Responsável','responsible',{required:true})}
     {field('Quantidade prevista','target',{type:'number',min:0.001,step:'any',required:!initial.takeoff,disabled:!!initial.takeoff})}
     {field('Unidade','unit',{options:units,required:!initial.takeoff,disabled:!!initial.takeoff})}
     {field('Prazo previsto','deadline',{type:'date'})}
   </div>
   {initial.areaId&&<p className="form-hint">Para alterar o nome ou a rua de todos os serviços deste trecho, use “Renomear trecho”.</p>}
   {initial.takeoff&&<p className="quantity-review">A meta está vinculada ao projeto. Para alterar a seleção e o cálculo, use Quantitativos.</p>}
   {initial.needsQuantityReview&&<label className="check"><input type="checkbox" required checked={f.needsQuantityReview===false} onChange={e=>set({...f,needsQuantityReview:!e.target.checked})}/>Conferi a quantidade prevista e a unidade deste serviço</label>}
   {field('Observações','notes',{type:'textarea'})}
   <label className="check"><input type="checkbox" checked={!!f.blocked} onChange={e=>set({...f,blocked:e.target.checked})}/>{initial.areaId?'Serviço':'Trecho'} com impedimento</label>
   {f.blocked&&field('Motivo do impedimento','blockReason',{required:true})}
 </>}
 {type==='entry'&&<><div className="form-grid">{field(sectionLabel,'sectionId',{options:sOptions,required:true})}{field('Data da execução','date',{type:'date',required:true})}{field(`Quantidade executada (${sections.find(s=>s.id===f.sectionId)?.unit||'un'})`,'quantity',{type:'number',step:'any',min:.001,required:true})}{field('Equipe ou responsável','team',{required:true})}</div>{field('Descrição do serviço e observações','note',{type:'textarea',required:true,placeholder:'Informe o serviço executado e as condições de campo.'})}<p className="form-hint">O registro ficará aguardando conferência. O avanço aprovado só muda após a aprovação.</p></>}
 {type==='resource'&&<>
 <div className="form-grid">{field(sectionLabel,'sectionId',{options:sOptions,required:true})}</div>
 {!initial.id&&<ResourceSuggestions key={`${f.sectionId}-${sections.find(s=>s.id===f.sectionId)?.discipline}`} section={sections.find(s=>s.id===f.sectionId)} selectedId={f.catalogId} resources={resources} onSelect={item=>set(draftSuggestedResource(f,item))}/>}
 {f.catalogId&&<p className="info-box" role="status">Recurso selecionado: <b>{f.name}</b> · {f.stage}. {f.catalogNote} Confira quantidade e preço abaixo.</p>}
 <div className="form-grid">{field('Categoria','category',{options:['Material','Mão de obra','Equipamento','Serviço','Indireto','Reserva'],required:true})}{field('Etapa / serviço','stage',{placeholder:'Etapa de execução (opcional)'})}{field('Recurso','name',{required:true,placeholder:'Selecione uma sugestão ou digite'})}{field('Unidade','unit',{options:resourceUnits,required:true})}{field('Quantidade prevista','quantity',{type:'number',min:0,step:'any',required:true})}{field('Preço unitário (R$)','price',{type:'number',min:0,step:'.01',required:true})}{field('Quantidade já utilizada','used',{type:'number',min:0,step:'any',required:true})}{field('Estoque reservado ao serviço','stock',{type:'number',min:0,step:'any',required:true})}{field('Fonte do preço / fornecedor','source',{required:true})}{field('Data de referência do preço','priceDate',{type:'date',required:true})}</div><p className="form-hint">Estoque é a quantidade disponível e reservada a este serviço. O custo para concluir usa o saldo ainda não utilizado × preço. Registre custos incorridos em Despesas.</p></>}
 {type==='expense'&&<><div className="form-grid">{field(sectionLabel,'sectionId',{options:sOptions,required:true})}{field('Data da despesa','date',{type:'date',required:true})}{field('Descrição','description',{required:true})}{field('Fornecedor','supplier')}{field('Valor incorrido (R$)','amount',{type:'number',min:.01,step:'.01',required:true})}</div><label className="check"><input type="checkbox" checked={!!f.paid} onChange={e=>set({...f,paid:e.target.checked})}/>Pagamento já realizado</label><p className="form-hint">Registre serviços ou materiais já consumidos. Pedidos futuros entram no planejamento de recursos. Marcar como pago não duplica o custo.</p></>}
 {type==='project'&&<><div className="form-grid">{field('Nome do empreendimento','name',{required:true})}{field('Cidade / UF','location',{required:true})}</div><p className="form-hint">O novo projeto começa vazio, separado da demonstração. Depois, adicione a planta, os trechos e seus recursos.</p></>}
 {error&&<div className="form-error" role="alert">{error}</div>}<div className="modal-actions"><button type="button" className="btn secondary" disabled={busy} onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy}>{busy?<Loader2 size={17} className="spin"/>:null}{busy?'Salvando…':type==='entry'?'Registrar execução':'Salvar'}</button></div></form>;
}
