import React, {useEffect,useMemo,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Cloud,Layers,Loader2,RefreshCw,Search} from 'lucide-react';
import {Modal} from './Forms';
import {cloud} from './cloud.js';
import {apsPageSize,importedByHandle} from './apsMatch.js';
import './aps.css';

const labels = {
  disabled:'Integração desativada',
  'not-started':'Disponível para processamento',
  pending:'Processamento em andamento',
  success:'Processamento concluído',
  failed:'Falha no processamento'
};

const count=n=>n.toLocaleString('pt-BR');
const normalized=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();

function ObjectRow({item,local}) {
  const comparable = local && (!item.layer || item.layer===local.layer);
  return <details>
    <summary>
      <span className="aps-id">#{item.id}</span>
      <span className="aps-name">{item.name||'Objeto sem nome'}{item.layer&&<small>{item.layer}</small>}</span>
      {comparable&&<span className="aps-match">{local.kind} na planta</span>}
      <ChevronRight size={17}/>
    </summary>
    {comparable&&<p className="aps-link"><Layers size={16}/><span>Mesmo handle <b>{item.handle}</b> na planta · {local.kind} · {local.name}</span></p>}
    {item.properties.length?<dl>{item.properties.map((p,j)=>
      <div key={j}><dt>{p.label}</dt><dd>{p.value}</dd></div>
    )}</dl>:<p>Sem propriedades disponíveis para este registro.</p>}
    {item.partial&&<p className="aps-warning">Alguns campos foram abreviados ou omitidos. Confira o desenho original.</p>}
  </details>;
}

function Explorer({result,file,data,consult,busy}) {
  const {views,viewId,objects,total,page,search,targeted,needsSearch,unavailable}=result;
  const [term,setTerm]=useState(search),[filter,setFilter]=useState('');
  const imported=useMemo(()=>importedByHandle(data,file,result),[data,file,result]);
  const matching=new Set(views.filter(v=>normalized(v.name).includes(normalized(filter.trim()))));
  const pages=Math.max(1,Math.ceil(total/apsPageSize));
  const offset=(page-1)*apsPageSize;
  const query=(nextPage,nextTerm=search)=>consult('properties',{viewId,page:nextPage,search:nextTerm,targeted});
  return <section className="aps-explorer" aria-label="Objetos da tradução" aria-busy={!!busy}>
    <div className="aps-views">
      {views.length>1&&<label>Filtrar vistas
        <input type="search" placeholder="Nome da vista" maxLength={160} value={filter} onChange={e=>setFilter(e.target.value)}/>
      </label>}
      <label>Vista selecionada · {count(views.length)} {views.length===1?'disponível':'disponíveis'}
        <select disabled={!!busy} value={viewId} onChange={e=>consult('properties',{viewId:e.target.value})}>
          {views.filter(v=>v.id===viewId||matching.has(v)).map(v=>
            <option key={v.id} value={v.id}>{v.name}{v.role?' · '+v.role.toUpperCase():''}</option>)}
        </select>
      </label>
    </div>
    {!matching.size&&<p className="aps-warning">Nenhuma vista corresponde ao filtro. A seleção atual foi mantida.</p>}
    {unavailable?<p className="aps-warning">A Autodesk não disponibilizou propriedades nesta vista. Selecione outra vista.</p>:<>
    {targeted&&<p className="aps-warning">{needsSearch?'A vista excede o limite de leitura. Pesquise':'Vista grande. A pesquisa está disponível'} pelo início do nome ou pelo ID exato.</p>}
    <form className="aps-search" onSubmit={e=>{e.preventDefault();query(1,term.trim());}}>
      <label>Pesquisar nesta vista
        <input type="search" maxLength={100} value={term} disabled={!!busy}
          placeholder={targeted?'Início do nome ou #ID':'Camada, nome, #ID…'} onChange={e=>setTerm(e.target.value)}/>
      </label>
      <button className="btn primary" disabled={!!busy||!!needsSearch&&!term.trim()}><Search size={16}/>Buscar</button>
    </form>
    {search&&<button className="aps-reset" disabled={!!busy} onClick={()=>query(1,'')}>Limpar busca por “{search}”</button>}
    {!needsSearch&&<>
      <div className="aps-pager">
        <span role="status">{objects.length?<><b>{count(offset+1)}–{count(offset+objects.length)}</b> de {count(total)}</>:'Sem registros'}</span>
        <button type="button" className="btn secondary" aria-label="Página anterior" disabled={!!busy||page<=1} onClick={()=>query(page-1)}><ChevronLeft size={17}/></button>
        <span>Pág. {count(page)} de {count(pages)}</span>
        <button type="button" className="btn secondary" aria-label="Próxima página" disabled={!!busy||page>=pages} onClick={()=>query(page+1)}><ChevronRight size={17}/></button>
      </div>
      <div className="aps-objects">
        {objects.map(item=><ObjectRow key={item.id} item={item} local={imported.get(item.handle)}/>)}
        {!objects.length&&<p>{search?'Tente outro termo ou selecione uma vista diferente.':'Nenhum objeto disponível nesta página.'}</p>}
      </div>
    </>}
    </>}
    <details className="aps-help">
      <summary>Como conferir os objetos</summary>
      <p>O número com # identifica o objeto apenas nesta tradução. Objetos do Civil 3D e referências externas podem ficar de fora. A consulta preserva a planta e os quantitativos.</p>
      {file.cadImport&&<p>{imported.size?
        'A comparação com a planta usa o handle explícito e único do mesmo DWG e da mesma revisão.':
        'Sem comparação automática nesta vista. Confira os objetos com a planta original.'}</p>}
    </details>
  </section>;
}

export default function ApsDialog({file,projectId,onClose,data,onSetup}) {
  const [result,setResult]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState('status');
  const [confirmed,setConfirmed]=useState(false);
  const active=useRef(null), retry=useRef(null);
  const rootFilename=file.nativeSource?.rootFilename;
  const sourceHash=file.cadImport?.sha256??file.nativeSource?.sha256;
  async function consult(action,params={}) {
    if (active.current || (action==='start' && !confirmed)) return;
    const controller = new AbortController();
    active.current=controller;
    retry.current=action==='properties'?params:null;
    setBusy(action);
    setError('');
    setConfirmed(false);
    try {
      const auth=await cloud?.auth.getSession();
      if (controller.signal.aborted) return;
      const token=auth?.data?.session?.access_token;
      if (!token) throw Error('Entre novamente na conta do projeto.');
      const response=await fetch('/api/aps',{
        method:'POST', signal:controller.signal, redirect:'error',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({action,projectId,fileId:file.id,rootFilename,sourceHash,confirmed:action==='start',...params})
      });
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error('O servidor de integração da Autodesk está indisponível neste ambiente.');
      const payload=await response.json();
      if (!response.ok || !Object.hasOwn(labels,payload.status)) throw Error(payload.error||'Consulta indisponível.');
      if (!controller.signal.aborted) setResult(payload);
    } catch (e) {
      if (controller.signal.aborted) return;
      setResult(null);
      setError(e instanceof TypeError?'Verifique sua conexão e consulte a situação do arquivo.':e.message);
    } finally {
      if (active.current===controller) { active.current=null; setBusy(''); }
    }
  }
  useEffect(()=>{
    setResult(null);
    consult('status');
    return ()=>{active.current?.abort();active.current=null;};
  },[projectId,file.id,rootFilename,sourceHash]);

  const status=result?.status;
  return <Modal wide={!!result?.objects} title="Propriedades Autodesk" subtitle={<span className="aps-filename">{file.name}</span>} onClose={onClose}>
    <div className="aps-dialog">
      {rootFilename&&<p>DWG principal · <b>{rootFilename}</b></p>}
      {busy?<p role="status" className="aps-state"><Loader2 size={18} className="spin"/>
        {busy==='start'?'Solicitando processamento…':busy==='properties'?'Consultando propriedades…':'Verificando a integração…'}</p>
      :result&&(!result.objects||result.message)&&<div role="status" className={'aps-state '+status}>
        <Cloud size={19}/><div><b>{labels[status]}{result.progress?' · '+result.progress:''}</b>
        {result.message&&<p>{result.message}</p>}</div>
      </div>}
      {error&&<p className="form-error" role="alert">{error}</p>}
      {status==='disabled'&&<p>A leitura local de DWG continua disponível. Para pacotes ZIP, configure a integração ou importe o DWG principal separadamente.</p>}
      {status==='not-started'&&!busy&&<>
        <p>A Autodesk receberá uma cópia completa nos Estados Unidos. O original fica no armazenamento temporário por 24 horas. Os arquivos derivados podem permanecer por mais tempo.</p>
        <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/>
          Autorizo o envio à Autodesk e o possível consumo de créditos da conta.</label>
      </>}
      {(status==='pending'||busy==='start')&&<p>Você pode fechar esta janela e consultar o andamento depois. Fechá-la não cancela uma solicitação enviada.</p>}
      {result?.objects&&<Explorer key={JSON.stringify([result.viewId,result.page,result.search])} result={result} file={file} data={data} consult={consult} busy={busy}/>}
      {!error&&status!=='disabled'&&!result?.objects&&<p className="aps-note">Objetos do Civil 3D e referências externas podem ficar de fora da tradução. A consulta preserva a planta e os quantitativos.</p>}
      <div className="modal-actions">
        <button className="btn secondary" onClick={onClose}>Fechar</button>
        {!busy&&onSetup&&(status==='disabled'||error)&&<button className="btn secondary" onClick={onSetup}>Ver integração</button>}
        {!busy&&status==='not-started'&&<button className="btn primary" disabled={!confirmed} onClick={()=>consult('start')}>Enviar à Autodesk</button>}
        {!busy&&status==='success'&&!result.objects&&<button className="btn primary" onClick={()=>consult('properties')}>Ver propriedades</button>}
        {!busy&&(error||status==='pending')&&<button className="btn primary" onClick={()=>retry.current?consult('properties',retry.current):consult('status')}><RefreshCw size={15}/>{retry.current?'Repetir consulta':'Atualizar situação'}</button>}
      </div>
    </div>
  </Modal>;
}
