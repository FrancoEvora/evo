import React, {useMemo, useState} from 'react';
import {Calculator, Check, ChevronLeft, ChevronRight, Crosshair, Download, FileUp, Layers, MapPin, Maximize2, ScanLine} from 'lucide-react';
import {csvCell,download,num} from './model.js';
import {canLocateSection} from './cadLinks.js';
import {normalizeLayer} from './cadIntelligence.js';
import {adoptTakeoff,byProximity,calculateTakeoff,exampleTakeoffProject,reservations,takeoffChanged,takeoffGroups,takeoffInventory,takeoffLock} from './takeoff.js';
import './takeoff.css';

const decimal=n=>n.toLocaleString('pt-BR',{maximumFractionDigits:3});
const objectRef=row=>[row.item,row.pair].filter(Boolean).map(item=>item.source.objectId||item.id).join(' + ');
const title=row=>row.pair?'Par '+objectRef(row):row.item.label||row.item.name||objectRef(row);
const path=points=>'M'+points.map(([x,y])=>x.toFixed(4)+','+y.toFixed(4)).join('L')+(points.length===1?'h0':'');
const pageSize=15;

function exportReview(rows,held,selected,section) {
  const records=[['Arquivo','Revisão','Camada','Tipo','Identificador CAD','Objeto','Grandeza XY','Unidade','Distância em metros','Outro trecho próximo','Reservado por','Marcado','Trecho em conferência']];
  for(const row of rows) records.push([row.file,row.item.source.revision,row.layer,row.kind,objectRef(row),title(row),
    decimal(row.quantity),row.unit,row.distanceMeters==null?'':decimal(row.distanceMeters),row.sharedWith,
    held.get(row.id)?.name,selected.has(row.id)?'Sim':'Não',section?.name]);
  download('levantamento-em-conferencia.csv','\uFEFF'+records.map(row=>row.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');
}

function viewBox(objects,scale) {
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const object of objects) for(const [x,y] of object.points){
    x0=Math.min(x0,x); x1=Math.max(x1,x);
    y0=Math.min(y0,y); y1=Math.max(y1,y);
  }
  const pad=Math.max(6/scale,Math.max(x1-x0,y1-y0)*.09);
  return [x0-pad,y0-pad,x1-x0+2*pad,y1-y0+2*pad].join(' ');
}

function Drawing({data,group,section,selected,active,onHighlight,onToggle,held,busy,example}) {
  const context=useMemo(()=>[...(data.lots||[]),...(data.roads||[])].map(o=>path(o.points)).join(''),[data]);
  const current=group.rows.find(r=>r.id===active);
  const box=viewBox(current?[current]:group.rows,data.mapReference.metersPerUnit);
  const d=rows=>rows.map(r=>path(r.points)).join('');
  const width=group.unit==='un'?8:2;
  const interactive=group.rows.length<=300;
  const pipes=group.rows.filter(r=>r.item.source.sourceType==='pipe');
  return <div className="qty-drawing">
    <svg viewBox={box} role="img" aria-label={'Planta da camada '+group.layer}>
      <g strokeLinecap="round" strokeLinejoin="round" fill="none">
        <path vectorEffect="non-scaling-stroke" d={context} stroke="#bbc9cf" strokeWidth="1"/>
        {section?.points.length>1 && <path vectorEffect="non-scaling-stroke" d={path(section.points)} stroke="#ca6b12" strokeWidth="5.5" strokeDasharray="7 4"/>}
        <path vectorEffect="non-scaling-stroke" d={d(group.rows)} stroke="#3d658b" strokeWidth={width}/>
        <path vectorEffect="non-scaling-stroke" d={d(group.rows.filter(r=>selected.has(r.id)))} stroke="#00806c" strokeWidth={width+2} fill={group.unit==='m²'?'#00806c33':'none'}/>
        {pipes.length>0 && <path vectorEffect="non-scaling-stroke" d={pipes.map(r=>path([r.points[0]])+path([r.points.at(-1)])).join('')} stroke="#193c52" strokeWidth="7"/>}
        {example && !current && pipes.map(r=>{
          const [x,y]=r.points[0];
          return <text key={r.id} x={(x+r.points.at(-1)[0])/2} y={y-5} fontSize="3.6" fontWeight="600" textAnchor="middle" fill="#193c52">{decimal(r.quantity)} m</text>;
        })}
        {current?.pair && <path vectorEffect="non-scaling-stroke" d={d([current.item,current.pair])} stroke="#264056" strokeWidth="1.5"/>}
        {current && <path vectorEffect="non-scaling-stroke" d={path(current.points)} stroke="#125edf" strokeWidth={width+1} strokeDasharray={current.pair?'5 4':undefined}/>}
        {interactive && !busy && group.rows.filter(r=>!held.has(r.id)).map(r=><path key={r.id} className="qty-hit"
          vectorEffect="non-scaling-stroke" d={path(r.points)} stroke="transparent" strokeWidth={group.unit==='m²'?2:15}
          fill={group.unit==='m²'?'transparent':'none'} onClick={()=>onToggle(r.id)}><title>{title(r)} · {decimal(r.quantity)} {r.unit}</title></path>)}
      </g>
    </svg>
    {current && <button type="button" onClick={()=>onHighlight('')}><Maximize2 size={14}/> Ver camada</button>}
    <div className="qty-key"><span>Camada</span><span>Seleção</span>{section?.points.length>1 && <span>Trecho</span>}{current && <span className="qty-focal">Em foco</span>}{interactive && <b>Toque para marcar</b>}</div>
  </div>;
}

function Trace({section}) {
  const t=section.takeoff;
  if(!t || !Number.isFinite(t.target) || !Number.isFinite(t.base) || !Array.isArray(t.items)) return null;
  return <details className="qty-trace">
    <summary>Memória adotada · {decimal(t.target)} {t.unit}</summary>
    <strong>{t.file} · R{t.revision||1}</strong>
    <div>{t.layer} · {t.kind}</div>
    <div>{decimal(t.base)} {t.baseUnit}{t.width && ' × '+decimal(t.width)+' m'}{t.thickness && ' × '+decimal(t.thickness)+' m'}{t.factor && ' × '+decimal(t.factor)}</div>
    <div>{new Date(t.reviewedAt).toLocaleString('pt-BR')}</div>
    <div>IDs CAD · {t.items.map(i=>i.objectId||i.id).join(', ')}</div>
    {t.sha256 && <div>SHA-256 · {t.sha256}</div>}
  </details>;
}

function Review({data,group,section,held,onAction,onSave,example}) {
  const [selected,setSelected]=useState(new Set()),[active,setActive]=useState(''),[page,setPage]=useState(0);
  const [fields,setFields]=useState({width:'',thickness:'',factor:''});
  const [confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  const picked=group.rows.filter(row=>selected.has(row.id));
  const eligible=group.rows.filter(r=>!held.has(r.id));
  const visible=group.rows.slice(page*pageSize,(page+1)*pageSize);
  const lock=takeoffLock(data,section);
  let result,issue;
  try { result=calculateTakeoff(picked,fields); } catch(e){ issue=e.message; }
  function resetConfirmation(){
    setConfirmed(false);setError('');setSuccess('');
  }
  function changeSelection(ids){
    resetConfirmation();
    setSelected(new Set(ids));
  }
  function toggle(id){
    const ids=new Set(selected);
    if(ids.has(id)) ids.delete(id); else ids.add(id);
    changeSelection(ids);
  }
  function dimension(name,label,example){
    return <label>{label}<input inputMode="decimal" placeholder={example} value={fields[name]} onChange={e=>{
      setFields({...fields,[name]:e.target.value}); resetConfirmation();
    }}/></label>;
  }
  async function save(){
    setBusy(true);setError('');setSuccess('');
    try{
      const next=adoptTakeoff(data,{sectionId:section.id,ids:[...selected],...fields,reviewed:confirmed});
      const action='Levantamento CAD · '+section.name+' · '+group.file+' · '+group.layer+' · '+decimal(result.target)+' '+result.unit;
      await onSave(next,action);
      changeSelection([]);
      setFields({width:'',thickness:'',factor:''});
      setSuccess(example?'Meta simulada apenas neste exemplo. Consulte a memória adotada.':'Meta atualizada. A origem e o cálculo estão na memória adotada.');
    } catch(e){setError(e.message);}
    finally {setBusy(false);}
  }
  const highlight=group.rows.find(r=>r.id===active);
  return <>
    <div className="qty-panel qty-inspect">
      <div className="qty-heading">
        <div><h3>{group.layer}</h3><small>{group.kind} · {decimal(group.total)} {group.unit} no filtro</small></div>
        <button type="button" onClick={()=>exportReview(group.rows,held,selected,section)} title="Exportar conferência desta camada"><Download size={16}/> CSV</button>
      </div>
      <Drawing {...{data,group,selected,section,active,held,busy,example}} onHighlight={setActive} onToggle={toggle}/>
      {highlight && <div className="qty-focus">
        <strong>{title(highlight)} · {decimal(highlight.quantity)} {group.unit}</strong>
        <span>{highlight.file} · R{highlight.item.source.revision||1} · ID {objectRef(highlight)}</span>
        {highlight.sharedWith && <span>Também próximo de {highlight.sharedWith}</span>}
      </div>}
      <div className="qty-heading">
        <strong>{num(group.rows.length)} objetos</strong>
        <button type="button" disabled={!eligible.length || busy} onClick={()=>changeSelection(selected.size===eligible.length?[]:eligible.map(r=>r.id))}>
          {selected.size===eligible.length && eligible.length?'Limpar seleção':'Marcar disponíveis'}
        </button>
      </div>
      <div className="qty-items">
        {visible.map(row=>{
          const owner=held.get(row.id);
          return <div key={row.id} className={'qty-item'+(active===row.id?' focused':'')}>
            <label>
              <input type="checkbox" checked={selected.has(row.id)} disabled={!!owner||busy} onChange={()=>toggle(row.id)}/>
              <span>{title(row)}
                <small>{owner?'Já vinculado a '+owner.name:row.distanceMeters!=null?decimal(row.distanceMeters)+' m do trecho'+(row.sharedWith?' · compartilhado':''):'ID '+objectRef(row)}</small>
              </span>
            </label>
            <strong>{decimal(row.quantity)} {row.unit}</strong>
            <button type="button" title="Destacar na planta" aria-label={'Destacar '+title(row)} aria-pressed={active===row.id} onClick={()=>setActive(active===row.id?'':row.id)}><Crosshair size={17}/></button>
          </div>;
        })}
      </div>
      {group.rows.length>pageSize && <div className="qty-heading">
        <button type="button" aria-label="Página anterior" disabled={!page} onClick={()=>{setPage(page-1);setActive('');}}><ChevronLeft size={16}/></button>
        <small>{page+1} de {Math.ceil(group.rows.length/pageSize)}</small>
        <button type="button" aria-label="Próxima página" disabled={(page+1)*pageSize>=group.rows.length} onClick={()=>{setPage(page+1);setActive('');}}><ChevronRight size={16}/></button>
      </div>}
    </div>
    <div className="qty-panel qty-result">
      <h3><Calculator size={17}/> Memória de cálculo</h3>
      <div className="qty-value" aria-live="polite">
        <span>{selected.size} de {group.rows.length} objetos selecionados</span>
        <strong>{result?decimal(result.target)+' '+result.unit:'—'}</strong>
        {result && <span>{decimal(result.base)} {result.baseUnit}{result.width && ' × '+fields.width+' m'}{result.thickness && ' × '+fields.thickness+' m'}{result.factor && ' × '+fields.factor}</span>}
      </div>
      {group.rows[0].pair && <p className="qty-alert">Eixo estimado de duas linhas paralelas. Confira se são bordas do mesmo tubo. O diâmetro e a declividade dependem do projeto.</p>}
      {group.unit==='un' && group.rows[0].item.source.entityType==='INSERT' && <p className="qty-alert">Cada inserção de bloco vale uma ocorrência. Confira a função e o tipo de dispositivo.</p>}
      {group.kind==='Traçado de rede 2D' && <p className="qty-alert">Confirme que cada linha representa o eixo da rede e descarte bordas ou traços de símbolos.</p>}
      {group.unit==='m²' && <p>Área bruta de contornos fechados em planta. Confira recortes e ilhas internas antes de usar.</p>}
      {group.unit!=='un' && <>
        <div className="qty-dimensions">
          {group.unit==='m' && dimension('width','Largura (m)','Opcional')}
          {dimension('thickness','Espessura (m)','Opcional')}
          {dimension('factor','Fator','Opcional')}
        </div>
        <small>Medidas horizontais em XY. A espessura uniforme converte área em volume. O fator multiplica o resultado.</small>
      </>}
      {section && <div className="qty-target"><span>{section.name}</span>
        <strong>{section.needsQuantityReview?'Meta em conferência':'Meta atual · '+decimal(section.target)+' '+section.unit}</strong>
        {section.takeoff && <Trace section={section}/>}
      </div>}
      {picked.some(r=>r.sharedWith) && <p className="qty-alert">Há objetos próximos de mais de um trecho. A adoção usa o objeto inteiro.</p>}
      {(lock || issue) ? <p>{lock||issue}</p> : <label className="qty-check">
        <input type="checkbox" checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/>
        Conferi a revisão, os objetos inteiros e o cálculo para substituir a meta deste trecho.
      </label>}
      {error && <p role="alert" className="qty-alert">{error}</p>}
      {success && <p role="status">{success}</p>}
      <button className="qty-primary" type="button" disabled={!!lock||!!issue||!confirmed||busy} onClick={save}><Check size={16}/>{busy?'Salvando…':example?'Simular meta':'Adotar como meta'}</button>
      {section && !example && <button type="button" onClick={()=>onAction({type:'section',id:section.id,sectionId:section.id})}>Abrir trecho</button>}
    </div>
  </>;
}

function Workspace({data,onSave,onAction,focusId,example=false}) {
  const inventory=useMemo(()=>takeoffInventory(data),[data]);
  const [target,setTarget]=useState(focusId||''),[radius,setRadius]=useState(example?'10':''),[file,setFile]=useState(''),[query,setQuery]=useState(''),[key,setKey]=useState('');
  const section=data.sections.find(s=>s.id===target);
  const located=canLocateSection(data,section);
  const sourceRows=useMemo(()=>inventory.rows.filter(row=>!file || row.file===file),[inventory,file]);
  const files=[...new Set(inventory.rows.map(row=>row.file))];
  const nearby=useMemo(()=>byProximity(data,section,sourceRows,located && radius?Number(radius):null),[data,section,sourceRows,located,radius]);
  const held=useMemo(()=>reservations(data,section?.id,inventory.rows),[data,section,inventory]);
  const groups=takeoffGroups(nearby).filter(g=>normalizeLayer(g.layer+' '+g.kind).includes(normalizeLayer(query)));
  const group=groups.find(g=>g.key===key)||(example && groups.find(g=>g.unit==='m' && g.rows[0].item.source.sourceType==='pipe'))||groups[0];
  const outdated=takeoffChanged(section,inventory.rows);
  const importButton=<button type="button" className="qty-primary" onClick={()=>onAction({type:'import'})}><FileUp size={16}/> Importar projeto</button>;
  if(!inventory.rows.length) return <div className="qty-work"><div className="qty-panel qty-empty">
    <ScanLine size={34}/><h3>Levantamento por camada</h3>
    <p>{inventory.metric?'Nenhum eixo, rede, dispositivo ou contorno elegível. Revise as camadas e os objetos importados.':'Importe uma base CAD em coordenadas projetadas e confira a unidade para medir em planta.'}</p>
    {importButton}
  </div></div>;
  return <div className="qty-work">
    <div className="qty-panel qty-filters">
      <label>Trecho de destino<select value={section?.id||''} onChange={e=>{setTarget(e.target.value);setRadius('');}}>
        <option value="">Conferir sem vincular</option>
        {data.sections.map(s=><option key={s.id} value={s.id}>{s.name} · {s.discipline}</option>)}
      </select></label>
      <label>Proximidade<select disabled={!located} value={located?radius:''} onChange={e=>setRadius(e.target.value)}>
        <option value="">Toda a planta</option>
        {[1,2,5,10,20,50].map(n=><option key={n} value={n}>Até {n} m</option>)}
      </select></label>
      <label>Projeto de origem<select value={file} onChange={e=>{setFile(e.target.value);setQuery('');}}>
        <option value="">Todos os arquivos</option>
        {files.map(f=><option key={f}>{f}</option>)}
      </select></label>
      {example?importButton:<button type="button" onClick={()=>onAction({type:'map',sectionId:section?.id})}><MapPin size={16}/> Planta</button>}
    </div>
    {!data.sections.length && <div className="qty-panel qty-heading"><span>Para adotar uma meta, cadastre um trecho da obra.</span><button type="button" onClick={()=>onAction({type:'section'})}>Novo trecho</button></div>}
    {outdated && <div className="qty-alert" role="alert">A meta ou o desenho mudou desde o último levantamento deste trecho. Confira a memória antes de planejar.</div>}
    {radius && located && <p>A proximidade considera a menor distância em planta. Os objetos são considerados por inteiro, inclusive quando cruzam outros trechos.</p>}
    <div className="qty-layout">
      <div className="qty-panel qty-layers">
        <h3><Layers size={17}/> Camadas · {groups.length}</h3>
        <input type="search" aria-label="Buscar camada ou tipo" placeholder="Buscar camada ou tipo" value={query} onChange={e=>setQuery(e.target.value)}/>
        <div className="qty-groups">
          {groups.map(g=><button type="button" key={g.key} aria-pressed={group.key===g.key} onClick={()=>setKey(g.key)}>
            <small>{g.file} · R{g.rows[0].item.source.revision||1}</small>
            <strong>{g.layer}</strong>
            <span>{g.kind} · {g.rows.length}</span>
            <b>{decimal(g.total)} {g.unit}</b>
          </button>)}
        </div>
        <small>Totais brutos por camada. {num(inventory.skipped)} elementos de apoio, repetidos ou sem geometria elegível ficaram de fora.</small>
      </div>
      {group?<Review key={JSON.stringify([target,group.key,radius])} {...{data,group,section,onAction,onSave,held,example}}/>:<div className="qty-panel qty-empty"><p>Nenhum objeto neste filtro.</p><button type="button" onClick={()=>{setRadius('');setQuery('');setFile('');}}>Limpar filtros</button></div>}
    </div>
  </div>;
}

function Example({onAction}) {
  const [sample,setSample]=useState(exampleTakeoffProject);
  const [version,setVersion]=useState(0);
  return <>
    <div className="qty-work qty-example">
      <div className="qty-panel qty-heading">
        <div>
          <h3>Simulação com dados fictícios</h3>
          <p>Selecione os condutos da Rua A para conferir a metragem. As alterações ficam só neste exemplo e são descartadas ao sair.</p>
        </div>
        <button type="button" onClick={()=>{setSample(exampleTakeoffProject());setVersion(n=>n+1);}}>Reiniciar exemplo</button>
      </div>
    </div>
    <Workspace key={version} data={sample} onAction={onAction} example focusId={sample.sections[0].id} onSave={async next=>setSample(next)}/>
  </>;
}

export default function Takeoff(props) {
  const {data}=props;
  if(data.demo===true && !data.mapReference && !data.cadSources?.length && !data.cadDetails?.length &&
     !data.lots?.some(r=>r.source) && !data.roads?.some(r=>r.source)) return <Example onAction={props.onAction}/>;
  return <Workspace {...props}/>;
}
