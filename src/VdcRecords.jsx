import React,{useEffect,useMemo,useRef,useState} from 'react';
import {Box,ClipboardCheck,Download,History,MapPin,MessageSquare,Paperclip,Plus,ScanLine,Users} from 'lucide-react';
import {areaRows} from './areaSchema.js';
import {serviceLabel} from './serviceLabel.js';
import {today,download} from './model.js';
import {Modal} from './Forms.jsx';
import {availableControls} from './visionControls.js';
import {metricPlan,pointOnPlan} from './geoRecords.js';
import {planToMeters,resolveCRS} from './geoReference.js';
import {sectionShapes,mapView} from './sectionMap.js';
import {DiaryFilePicker,DiaryAttachments} from './DiaryFiles.jsx';
import {MAX_DIARY_FILES,uploadDiaryFiles} from './diaryFiles.js';
import {acceptanceIssue,currentSurvey,deviation,recordStates,recordTypes,recordsCSV,resolvedArea,saveRecord} from './vdcRecords.js';
import './vdcRecords.css';

const tabs={decisions:['Decisões ICE',Users,'Nova decisão'],quality:['Qualidade',ClipboardCheck,'Nova inspeção'],survey:['As built',ScanLine,'Novo ponto']};
const day=d=>d.split('-').reverse().join('/');
const dateTime=iso=>new Date(iso).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short',timeZone:'America/Sao_Paulo'});
const coord=n=>n==null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:4});
const pending=r=>r.status!=='approved';
const areaTitle=a=>a.code+' · '+a.name;
const byId=id=>item=>item.id===id;
function Input({label,value,onChange,options,rows,...props}){
  const bind={value:value??'',onChange:e=>onChange(e.target.value),...props};
  return <label className="vr-input"><span>{label}{props.required?' *':''}</span>
    {options?<select {...bind}>{options.map(([id,title])=><option key={id} value={id}>{title}</option>)}</select>:
      rows?<textarea {...bind} rows={rows}/>:<input {...bind}/>}
  </label>;
}

function ProjectPoints({data,area,service,onChoose}){
  const paths=useMemo(()=>{
    if(!area)return [];
    const focus=service||area.services[0];
    const file=(focus?.takeoff||area.selection)?.fileId;
    const subset=mapView(data,'Todas',focus?.id,file);
    return sectionShapes(subset).get(focus?.id||area.id)||[];
  },[data,area,service]);
  const [segment,change]=useState(0);
  const points=paths[segment]?.points;
  if(!points?.length)return null;
  return <div className="vr-picks">
    {paths.length>1&&<Input label="Objeto" value={segment} onChange={s=>change(+s)}
      options={paths.map((p,i)=>[i,'Objeto '+(i+1)])}/>}
    <Input label="Usar vértice do projeto" value="" onChange={i=>{
      if(i!==''){
        const [easting,northing]=planToMeters(data.mapReference,points[i]);
        onChoose({easting:+easting.toFixed(5),northing:+northing.toFixed(5)});
      }
    }} options={[['','Escolher vértice'],...points.map(([x,y],i)=>{
      const [e,n]=planToMeters(data.mapReference,[x,y]);
      return [i,(i+1)+' · E '+coord(e)+'  N '+coord(n)];
    })]}/>
  </div>;
}

function SurveyEditor({data,form,patch,area,service,field}){
  const controls=availableControls(data);
  const geoSources=[data.entries.find(byId(form.entryId)),data.occurrences?.find(byId(form.occurrenceId))].filter(i=>i?.geo&&
    i.geo.source==='map'&&pointOnPlan(data,i.geo)&&i.geo.crs===(resolveCRS(data.mapReference)?.code||null));
  return <>
    <h3>Conferência topográfica</h3>
    <p className="vr-help">{resolveCRS(data.mapReference)?.label||'Sistema local da planta'} · Coordenadas e cotas em metros. Use o mesmo referencial horizontal e vertical nos dois pontos.</p>
    <ProjectPoints key={service?.id||area?.id} {...{data,area,service}} onChoose={planned=>patch({planned})}/>
    {(controls.length>0||geoSources.length>0)&&<Input label="Preencher o ponto de projeto" value="" onChange={key=>{
      const point=[...controls,...geoSources.map(r=>r.geo)][key];
      if(point)patch({planned:{easting:point.easting,northing:point.northing,elevation:point.elevation}});
    }} options={[['','Marco ou referência do diário'],...controls.map((p,i)=>[i,p.name]),
      ...geoSources.map((r,i)=>[controls.length+i,r.title||r.note||'Posição na planta'])]}/>}
    {['planned','measured'].map(key=><div className="vr-group" key={key}>
      <strong>{key==='planned'?'Projetado':'Executado'}</strong>
      <div className="vr-grid vr-triple">{[['easting','Leste'],['northing','Norte'],['elevation','Cota']].map(([prop,name])=>
        <Input key={prop} label={name} aria-label={name+(key==='planned'?' de projeto':' de execução')} inputMode="decimal"
          value={form[key]?.[prop]} onChange={v=>patch({[key]:{...form[key],[prop]:v}})} required={prop!=='elevation'}/>)}</div>
    </div>)}
    <div className="vr-grid">{field('limitXY','Tolerância horizontal (m)',{inputMode:'decimal'})}{field('limitZ','Tolerância vertical (m)',{inputMode:'decimal'})}</div>
    {field('method','Origem do levantamento',{required:true,maxLength:240,placeholder:'Instrumento, equipe ou referência do levantamento'})}
  </>;
}

function ReviewForm({data,areas,row,type,author,onSave,onDirty,context,focus,close}){
  const [form,update]=useState(()=>{
    if(row)return {...row,comment:''};
    const initial=areas.find(byId(focus?.areaId))||areas.find(a=>a.services.some(byId(focus?.sectionId)));
    return {type,date:today(),due:today(),status:'pending',areaId:initial?.id||'',
      sectionId:initial?.services.find(byId(focus?.sectionId))?.id||'',checkType:'inspection',responsible:''};
  });
  const [files,setFiles]=useState([]),[error,report]=useState(''),[busy,lock]=useState(false);
  const guard=useRef(false);
  const area=resolvedArea(areas,form),service=area?.services.find(byId(form.sectionId));
  useEffect(()=>{
    onDirty?.(true);
    return ()=>onDirty?.(false);
  },[onDirty]);
  function patch(item){update(old=>({...old,...item}));report('');}
  const field=(key,label,options)=><Input label={label} name={key} value={form[key]} onChange={v=>patch({[key]:v})} {...options}/>;
  const related=(id,rows,valid,label)=>[['','Sem vínculo'],...(rows||[]).filter(r=>r.id===id||valid(r)).map(r=>[r.id,day(r.date)+' · '+label(r).slice(0,95)+(r.attachments?.length?' · '+r.attachments.length+' anexos':'')])];
  async function save(event){
    event.preventDefault();
    if(guard.current)return;
    guard.current=true;lock(true);report('');
    try{
      const next=saveRecord(data,form,author);
      const record=next.vdc.records[0];
      if(files.length){
        const uploaded=await uploadDiaryFiles(context,files,record.attachments);
        record.attachments=[...record.attachments,...uploaded];
      }
      await onSave(next,recordTypes[type]+' · '+record.title+' · '+recordStates[record.status]);
      close(record.id);
    }catch(e){report(e.message);}
    finally{guard.current=false;lock(false);}
  }
  return <Modal wide title={row?'Registrar parecer':tabs[type][2]} subtitle={row?.title||'A equipe poderá consultar o histórico na obra salva.'} onClose={()=>!guard.current&&close()}>
    <form className="vr-form" onSubmit={save}>
      <fieldset disabled={busy}>
        {!row&&<>
          {field('title',type==='survey'?'Identificação do ponto':'Título',{required:true,maxLength:180,placeholder:type==='survey'?'Ex. PV 07 · fundo do coletor':'Assunto para conferência'})}
          <div className="vr-grid">
            <Input label="Trecho" required={type!=='decisions'} value={form.areaId} onChange={areaId=>{
              const a=areas.find(byId(areaId));
              patch({areaId,sectionId:a?.services.length===1?a.services[0].id:'',entryId:'',occurrenceId:'',planned:null});
            }} options={[['',type==='decisions'?'Geral da obra':'Selecione o trecho'],...areas.map(a=>[a.id,areaTitle(a)])]}/>
            <Input label="Serviço" value={form.sectionId} onChange={sectionId=>patch({sectionId,entryId:'',planned:null})}
              options={[['','Todos do trecho'],...(area?.services||[]).map(s=>[s.id,serviceLabel(s)])]} disabled={!area?.services.length}/>
          </div>
          {field('notes',type==='decisions'?'Contexto e alternativas':'Observações',{rows:2,maxLength:3000})}
        </>}
        <div className="vr-grid">
          {field('responsible','Responsável',{required:true,maxLength:200,placeholder:'Pessoa ou equipe'})}
          {field('due','Prazo',{type:'date',required:true})}
          {!row&&field('date','Data do registro',{type:'date',max:today(),required:true})}
          {field('status','Situação',{options:Object.entries(recordStates)})}
        </div>
        {type==='quality'&&<>
          {field('checkType','Verificação',{options:[['inspection','Inspeção'],['test','Ensaio']]})}
          {field('criteria','Critério de aceite',{required:true,rows:2,maxLength:1200,placeholder:'Especificação, projeto ou procedimento aplicável'})}
          <div className="vr-grid">
            {field('low','Mínimo',{inputMode:'decimal'})}{field('high','Máximo',{inputMode:'decimal'})}
            {field('value','Valor medido',{inputMode:'decimal'})}{field('unit','Unidade',{maxLength:32,placeholder:'Ex. mm, MPa ou %'})}
          </div>
          {field('result','Resultado ou constatação',{rows:2,maxLength:1200})}
        </>}
        {type==='survey'&&<SurveyEditor {...{data,area,service,form,patch,field}}/>}
        {field('comment',type==='decisions'?'Decisão, parecer e próximos passos':'Parecer da equipe',{required:!!row||form.status!=='pending',rows:2,maxLength:2500})}
        <h3>Evidências da obra</h3>
        <div className="vr-grid">
          {field('occurrenceId','Ocorrência',{disabled:!!row?.occurrenceId,options:related(form.occurrenceId,data.occurrences,
            r=>!area||!r.areaId||r.areaId===area.id,r=>r.title)})}
          {field('entryId','Diário de obra',{disabled:!!row?.entryId,options:related(form.entryId,data.entries,
            r=>!area||!r.sectionId||(service?r.sectionId===service.id:area.services.some(byId(r.sectionId))),r=>r.activity||r.note||'Medição')})}
        </div>
        {context?.client?.storage&&context.project&&context.owner?<DiaryFilePicker value={files} onChange={setFiles} disabled={busy}
          canUpload remaining={MAX_DIARY_FILES-(row?.attachments?.length||0)}/>:<p className="vr-help">Na obra da sua conta, anexe fotos, laudos, ARTs e outros documentos.</p>}
        <p className="vr-help">O parecer fica no histórico com o autor. O aceite técnico é independente de medições e pagamentos.</p>
      </fieldset>
      {error&&<p role="alert" className="form-error">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="btn secondary" disabled={busy} onClick={()=>close()}>Cancelar</button>
        <button type="submit" className="btn primary" disabled={busy}>{busy?'Salvando…':row?'Salvar parecer':'Salvar registro'}</button>
      </div>
    </form>
  </Modal>;
}

function SurveyDiagram({record}){
  const {horizontal,vertical,east,north}=deviation(record);
  // Symmetric scale around the design point. Positive north points upwards.
  const scale=48/Math.max(.01,horizontal);
  const x=106+scale*east,y=66-scale*north;
  return <div className="vr-diagram">
    <svg viewBox="0 0 212 135" role="img" aria-label="Deslocamento do ponto de projeto ao ponto levantado">
      {[18,42,66,90,114].map((v,i)=><path key={i} d={'M16 '+v+' H196 M'+(58+24*i)+' 12 V120'} stroke="#304856"/>)}
      <text x="180" y="24">N ↑</text><text x="180" y="62">E →</text>
      <path d={'M106 66 L'+x+' '+y} stroke="#f7bf64" strokeWidth="2" strokeDasharray="3 2"/>
      <circle cx="106" cy="66" r="7" fill="none" stroke="#55dece" strokeWidth="2"/>
      <circle cx={x} cy={y} r="4.5" fill="#f7bf64" stroke="#152633"/>
      <text x="12" y="130" fill="#55dece">○ Projeto</text><text x="110" y="130" fill="#f7bf64">● Executado</text>
    </svg>
    <div className="vr-shift"><span>Desvio horizontal</span><b>{coord(horizontal)} m</b><span>Diferença de cota</span><b>{vertical===null?'Sem comparação':coord(vertical)+' m'}</b></div>
  </div>;
}

function SurveyInfo({data,row,onAction}){
  const current=currentSurvey(data,row);
  return <>
    <SurveyDiagram record={row}/>
    <table className="vr-xyz">
      <thead><tr><th>Metros</th><th>Projeto</th><th>Executado</th></tr></thead>
      <tbody>{[['easting','Leste'],['northing','Norte'],['elevation','Cota']].map(([k,label])=><tr key={k}>
        <th>{label}</th><td>{coord(row.planned[k])}</td><td>{coord(row.measured[k])}</td>
      </tr>)}</tbody>
    </table>
    <p>{row.measured.crs||row.measured.localCode||'Referência local'} · {row.method}</p>
    {(row.limitXY!==null||row.limitZ!==null)&&<p>Tolerância XY {coord(row.limitXY)} m · Vertical {coord(row.limitZ)} m</p>}
    {current?<div className="vr-actions">
      <button className="btn secondary" onClick={()=>onAction({type:'geoMap',geo:current.measured})}><MapPin size={15}/>Ver na planta</button>
      <button className="btn secondary" onClick={()=>onAction({type:'vdc',tab:'model',areaId:row.areaId,sectionId:row.sectionId})}><Box size={15}/>Modelo 3D</button>
      <button className="btn secondary" onClick={()=>onAction({type:'occurrence',geo:current.measured,
        areaId:resolvedArea(areaRows(data),row)?.id,vision:{title:row.title,description:[row.method,'Desvio em planta de '+coord(deviation(row).horizontal)+' m',row.measured.crs||'Referência local'].join(' · ')}})}>Criar ocorrência</button>
    </div>:<p className="vr-alert">Ponto arquivado em outro referencial. Use o CSV de origem e confira a projeção.</p>}
  </>;
}

function QualityInfo({r}){
  return <div className="vr-rule">
    <strong>{r.checkType==='inspection'?'Inspeção':'Ensaio'} · Critério de aceite</strong>
    <p>{r.criteria}</p>
    {(r.low!==null||r.high!==null||r.value!==null)&&<p>Mín. {coord(r.low)} · Máx. {coord(r.high)} · Medido <b>{coord(r.value)} {r.unit}</b></p>}
    {r.result&&<p>{r.result}</p>}
  </div>;
}
function Badge({status}){
  return <span className={'vr-badge vr-'+status}>{recordStates[status]}</span>;
}
function Details({row,areas,context,data,onAction,edit}){
  const area=resolvedArea(areas,row);
  const service=area?.services.find(byId(row.sectionId));
  const evidence=[data.occurrences?.find(byId(row.occurrenceId)),data.entries.find(byId(row.entryId))].filter(Boolean);
  const stale=row.type==='survey'&&!currentSurvey(data,row);
  return <article className="vr-card vr-detail">
    <header><Badge status={row.status}/><small>{day(row.date)}</small></header>
    <h3>{row.title}</h3>
    <p>{area?areaTitle(area):row.areaLabel||'Geral da obra'}{service&&serviceLabel(service)!==area?.name&&' · '+serviceLabel(service)}</p>
    <div className="vr-by"><span>Responsável<br/><b>{row.responsible}</b></span>
      <span>Prazo<br/><b className={pending(row)&&row.due<today()?'vr-danger':''}>{day(row.due)}</b></span>
      {!stale&&<button className="btn primary" onClick={()=>edit(row)}><MessageSquare size={16}/>Registrar parecer</button>}
    </div>
    {row.notes&&<p>{row.notes}</p>}
    {row.type==='quality'&&<QualityInfo r={row}/>}
    {row.type==='survey'&&<SurveyInfo {...{row,data,onAction}}/>}
    {acceptanceIssue(row)&&<p className="vr-alert">{acceptanceIssue(row)}</p>}
    {evidence.map(r=><div key={r.id} className="vr-rule">
      <strong><Paperclip size={14}/> {r.title||r.activity||'Diário'} · {day(r.date)}</strong>
      <p>{r.note}</p><DiaryAttachments attachments={r.attachments} {...{onAction,context}}/>
      {r.geo&&pointOnPlan(data,r.geo)&&<button className="text-button" onClick={()=>onAction({type:'geoMap',geo:r.geo})}>Localizar na planta</button>}
    </div>)}
    <DiaryAttachments attachments={row.attachments} {...{onAction,context}}/>
    {!!row.archivedFiles?.length&&<p>Documentos da obra de origem · {row.archivedFiles.join(', ')}</p>}
    <h4><History size={16}/> Histórico da equipe</h4>
    <ol className="vr-history">{row.history.slice().reverse().map((h,i)=><li key={i}>
      <strong>{h.author}</strong><small>{dateTime(h.at)} · {recordStates[h.status]}</small>
      <p>{h.note||'Registro criado.'}</p><small>{h.responsible} · Prazo {day(h.due)}</small>
      {h.previous&&h.previous.type!=='decisions'&&<details><summary>Dados anteriores</summary>
        {h.previous.type==='quality'?<QualityInfo r={h.previous}/>:<p>{[h.previous.planned,h.previous.measured].map(p=>
          [coord(p.easting),coord(p.northing),coord(p.elevation)].join(' / ')).join(' → ')} m · {h.previous.method}</p>}
      </details>}
    </li>)}</ol>
  </article>;
}

export default function VdcRecords({data,onSave,onAction,initial,author,onDirty,context}){
  const areas=useMemo(()=>areaRows(data),[data]);
  const [type,change]=useState(Object.hasOwn(tabs,initial?.tab)?initial.tab:'decisions');
  const [filter,show]=useState(''),[selected,pick]=useState(''),[draft,edit]=useState(null);
  const [area,choose]=useState(initial?.areaId||areas.find(a=>a.services.some(byId(initial?.sectionId)))?.id||'');
  const ref=useRef(null);
  const all=data.vdc?.records||[];
  const dayNow=today();
  const rows=all.filter(r=>r.type===type&&(!area||resolvedArea(areas,r)?.id===area)&&
    (!filter||(filter==='overdue'?pending(r)&&r.due<dayNow:r.status===filter)));
  const row=rows.find(byId(selected))||rows[0];
  const metric=metricPlan(data);
  const canOpen=type==='decisions'||areas.length>0&&(type!=='survey'||metric);
  function close(id){edit(null);if(id){pick(id);show('');choose('');}}
  return <section className="vr-main">
    <div className="vr-tabs">{Object.entries(tabs).map(([k,[label,Icon]])=>
      <button key={k} aria-pressed={type===k} onClick={()=>{change(k);show('');pick('');}}><Icon size={17}/>{label}
        <span>{all.filter(r=>r.type===k).length}</span></button>)}</div>
    <div className="vr-tools">
      <Input label="Trecho em análise" value={area} onChange={choose} options={[['','Toda a obra'],...areas.map(a=>[a.id,areaTitle(a)])]}/>
      <Input label="Situação" value={filter} onChange={show} options={[['','Todas'],['overdue','Em atraso'],...Object.entries(recordStates)]}/>
      <button className="btn secondary" disabled={!rows.length} onClick={()=>download('vdc-'+type+'-'+dayNow+'.csv',recordsCSV(rows),'text/csv;charset=utf-8')}><Download size={16}/>CSV</button>
      <button className="btn primary" disabled={!canOpen} onClick={()=>edit({})}><Plus size={16}/>{tabs[type][2]}</button>
    </div>
    {!canOpen&&<p className="vr-alert">{!areas.length?'Defina um trecho em Quantitativos antes do registro técnico.':'O levantamento exige uma planta em metros.'}</p>}
    {row?<div className="vr-work">
      <div className="vr-card vr-list">
        <div><b>{rows.length} {rows.length===1?'registro':'registros'}</b><small>{rows.filter(pending).length} em aberto</small></div>
        {rows.map(r=><button key={r.id} aria-pressed={row===r} onClick={()=>{pick(r.id);if(window.innerWidth<890)ref.current?.scrollIntoView({block:'start'});}}>
          <span><Badge status={r.status}/><small className={pending(r)&&r.due<dayNow?'vr-danger':''}>{day(r.due)}</small></span>
          <b>{r.title}</b><small>{r.responsible}</small>
        </button>)}
      </div>
      <div ref={ref}><Details {...{row,areas,context,data,onAction,edit}}/></div>
    </div>:<div className="vr-card vr-empty">
      <ClipboardCheck size={28}/><h3>{area||filter?'Nenhum registro neste filtro':tabs[type][0]}</h3>
      <p>{area||filter?'Ajuste o trecho ou a situação.':type==='decisions'?'Documente a decisão da equipe, o responsável e o prazo.':type==='quality'?
        'Defina o critério de aceite e registre o resultado de uma inspeção ou ensaio.':'Compare as coordenadas de projeto com o levantamento da obra executada.'}</p>
    </div>}
    {draft&&<ReviewForm {...{type,data,onDirty,onSave,context,areas,author,close}} row={draft.id?draft:null}
      focus={{areaId:area,sectionId:initial?.sectionId}}/>}
  </section>;
}
