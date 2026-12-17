import React,{useMemo,useRef,useState} from 'react';
import {Check,ChevronLeft,Download,FileUp,Pencil,Plus,Trash2,X} from 'lucide-react';
import {download} from './model.js';
import {metricPlan} from './geoRecords.js';
import {resolveCRS} from './geoReference.js';
import {availableControls,controlsCSV,importControls,removeControl,saveControl} from './visionControls.js';
import './visionControls.css';

const format=n=>n==null?'':n.toLocaleString('pt-BR',{useGrouping:false,maximumSignificantDigits:17});
const inputs=[['name','Nome do marco'],['easting','Leste (m)'],['northing','Norte (m)'],['elevation','Cota (m) · opcional']];
const page=20;

function PointLabel({point}){
  return <span className="vc-coords">
    <b>{point.name}</b>
    <small>E {format(point.easting)} · N {format(point.northing)}
      {point.elevation!==null&&' · Z '+format(point.elevation)} m</small>
  </span>;
}

export default function VisionControls({data,onSave,onClose,onUse}){
  const [edit,setEdit]=useState(null),[preview,setPreview]=useState(null);
  const [busy,setBusy]=useState(false),[message,notify]=useState(''),[error,warn]=useState('');
  const [query,search]=useState(''),[limit,show]=useState(page);
  const file=useRef(null);
  const metric=metricPlan(data),crs=resolveCRS(data.mapReference);
  const points=useMemo(()=>availableControls(data),[data]);
  const hidden=(data.visionControls||[]).length-points.length;
  const matches=points.filter(p=>p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const staged=preview?.next.visionControls.slice(data.visionControls?.length||0);
  function reset(){
    setEdit(null);setPreview(null);notify('');warn('');show(page);
  }
  function begin(point){
    reset();
    setEdit({id:point?.id,base:data,name:point?.name||'',easting:format(point?.easting),
      northing:format(point?.northing),elevation:format(point?.elevation)});
  }
  async function commit(change,action){
    if(busy)return;
    setBusy(true);warn('');notify('');
    try{
      if((edit||preview)&&(edit||preview).base!==data)throw Error('A obra foi atualizada. Volte e confira os dados antes de salvar.');
      await onSave(change(),action);
      reset();search('');notify(action);
    }catch(e){warn(e.message||'Não foi possível salvar. Tente novamente.');}
    finally{setBusy(false);}
  }
  function submit(e){
    e.preventDefault();
    if(edit.id&&!window.confirm('Salvar alterações em '+edit.name.trim()+'? Confira a calibração após editar o marco.'))return;
    commit(()=>saveControl(data,edit,edit.id),(edit.id?'Marco atualizado':'Marco cadastrado')+' · '+edit.name.trim());
  }
  function remove(point){
    if(window.confirm('Excluir o marco '+point.name+' deste empreendimento? Confira a calibração após a exclusão.'))
      commit(()=>removeControl(data,point.id),'Marco excluído · '+point.name);
  }
  async function read(e){
    const selected=e.target.files[0];
    e.target.value='';
    if(!selected||busy)return;
    reset();setBusy(true);
    try{
      if(selected.size>1024*1024)throw Error('Escolha um CSV de até 1 MB.');
      const next=importControls(data,await selected.text());
      setPreview({base:data,next,file:selected.name});
    }catch(e){warn(e.message||'Não foi possível abrir o CSV.');}
    finally{setBusy(false);}
  }
  function exportPoints(){
    download('Manny-Marcos.csv',controlsCSV(points),'text/csv;charset=utf-8');
  }
  return <section className="vc-panel" aria-label="Pontos de controle" aria-busy={busy}>
    <div className="vc-heading">
      <h2>Pontos de controle</h2>
      {(edit||preview)&&<button type="button" disabled={busy} onClick={reset}><ChevronLeft/>Voltar</button>}
      {onClose&&<button type="button" aria-label="Fechar pontos de controle" disabled={busy} onClick={onClose}><X/></button>}
    </div>
    {!metric?<p>Importe a planta em metros antes de cadastrar os marcos.</p>:<>
      <div className="vc-ref">
        <strong>{crs?crs.label+' · '+crs.code:'Referência local da planta'}</strong>
        <p>Use as coordenadas do levantamento no mesmo sistema do projeto.
          {crs?.epochUnknown?' Confira a época com o topógrafo.':''} A cota é informativa.</p>
      </div>
      {error&&<p role="alert">{error}</p>}
      {(busy||message)&&<p role="status">{busy?'Aguarde…':message}</p>}
      {edit?<form onSubmit={submit}>
        {inputs.map(([key,title])=><label key={key}>{title}
          <input type="text" disabled={busy} name={key} required={key!=='elevation'}
            inputMode={key==='name'?'text':'decimal'} autoComplete="off" maxLength={key==='name'?80:40}
            value={edit[key]} onChange={e=>setEdit({...edit,[key]:e.target.value})}/>
        </label>)}
        <p>Digite as medidas em metros, sem separador de milhar.</p>
        <button type="submit" className="vc-primary" disabled={busy}><Check/>{edit.id?'Salvar alterações':'Salvar marco'}</button>
      </form>:preview?<>
        <strong>{preview.file}</strong>
        <p>Confira os {staged.length} pontos e a referência antes de importar. Os marcos já cadastrados serão mantidos.</p>
        <button type="button" className="vc-primary" disabled={busy} onClick={()=>commit(()=>preview.next,'Marcos importados · '+staged.length)}>
          <Check/>Confirmar importação</button>
        {staged.slice(0,limit).map(p=><PointLabel key={p.id} point={p}/>)}
      </>:<>
        <p>Use pelo menos quatro marcos físicos visíveis e bem distribuídos no mesmo plano do terreno. Reserve outro para conferir o ajuste.</p>
        <div className="vc-actions">
          <button type="button" disabled={busy} className="vc-primary" onClick={()=>begin()}><Plus/>Novo marco</button>
          <button type="button" disabled={busy} onClick={()=>file.current.click()}><FileUp/>Importar CSV</button>
          <input type="file" hidden aria-label="Arquivo CSV de marcos" accept=".csv,text/csv,text/plain" ref={file} onChange={read}/>
        </div>
        <details>
          <summary>Formato do CSV e exportação</summary>
          <p>Use UTF-8 e uma linha por ponto. A primeira linha contém os títulos das colunas. A cota pode ficar vazia.</p>
          <code>nome;leste;norte;cota</code>
          <button type="button" disabled={busy} onClick={exportPoints}><Download/>{points.length?'Exportar marcos':'Baixar modelo CSV'}</button>
        </details>
        {!!hidden&&<p>{hidden} marco(s) de outra referência foram preservados e estão fora da seleção.</p>}
        <strong>{points.length} {points.length===1?'marco disponível':'marcos disponíveis'}</strong>
        {points.length>6&&<input type="search" aria-label="Buscar marco" placeholder="Buscar por nome" value={query}
          onChange={e=>{search(e.target.value);show(page);}}/>}
        {!matches.length&&!!points.length&&<p>Nenhum marco com esse nome.</p>}
        {matches.slice(0,limit).map(point=><div key={point.id} className="vc-row">
          <PointLabel point={point}/>
          <div className="vc-actions">
            {onUse&&<button type="button" disabled={busy} aria-label={'Usar '+point.name} onClick={()=>onUse(point)}>Usar na calibração</button>}
            <button type="button" disabled={busy} aria-label={'Editar '+point.name} onClick={()=>begin(point)}><Pencil/></button>
            <button type="button" className="vc-remove" disabled={busy} aria-label={'Excluir '+point.name} onClick={()=>remove(point)}><Trash2/></button>
          </div>
        </div>)}
      </>}
      {!edit&&(staged||matches).length>limit&&<button type="button" onClick={()=>show(limit+page)}>Ver mais marcos</button>}
    </>}
  </section>;
}
