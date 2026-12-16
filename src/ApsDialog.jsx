import React, {useEffect,useRef,useState} from 'react';
import {Cloud,Loader2,RefreshCw} from 'lucide-react';
import {Modal} from './Forms';
import {cloud} from './cloud.js';
import './aps.css';

const labels = {
  disabled:'Integração desativada',
  'not-started':'Disponível para processamento',
  pending:'Processamento em andamento',
  success:'Processamento concluído',
  failed:'Falha no processamento'
};

function Sample({result}) {
  const countLabel=n=>n.toLocaleString('pt-BR')+(n===1?' registro':' registros');
  return <section className="aps-sample">
    <h3>Vista {result.view}</h3>
    <p>{countLabel(result.total)} na vista. {result.truncated && 'Amostra de '+countLabel(result.sample.length)+'.'} Até oito propriedades por objeto.</p>
    {result.sample.map((item,i)=><details key={item.id} open={i===0}>
      <summary>{item.name || 'Objeto'} · #{item.id}</summary>
      {item.properties.length?<dl>{item.properties.map((p,j)=>
        <div key={j}><dt>{p.label}</dt><dd>{p.value}</dd></div>
      )}</dl>:<p>Sem propriedades para exibir.</p>}
    </details>)}
  </section>;
}

export default function ApsDialog({file,projectId,onClose}) {
  const [result,setResult]=useState(null), [error,setError]=useState(''), [busy,setBusy]=useState('status');
  const [confirmed,setConfirmed]=useState(false);
  const active=useRef(null);
  const rootFilename=file.nativeSource?.rootFilename;
  async function consult(action) {
    if (active.current || (action==='start' && !confirmed)) return;
    const controller = new AbortController();
    active.current=controller;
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
        body:JSON.stringify({action,projectId,fileId:file.id,rootFilename,confirmed:action==='start'})
      });
      if (!response.headers.get('content-type')?.includes('application/json'))
        throw Error('O servidor de integração da Autodesk está indisponível neste ambiente.');
      const data=await response.json();
      if (!response.ok || !Object.hasOwn(labels,data.status)) throw Error(data.error||'Consulta indisponível.');
      if (!controller.signal.aborted) setResult(data);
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
  },[projectId,file.id,rootFilename]);

  const status=result?.status;
  return <Modal title="Propriedades Autodesk" subtitle={<span className="aps-filename">{file.name}</span>} onClose={onClose}>
    <div className="aps-dialog">
      {rootFilename&&<p>DWG principal · <b>{rootFilename}</b></p>}
      {busy?<p role="status" className="aps-state"><Loader2 size={18} className="spin"/>
        {busy==='start'?'Solicitando processamento…':busy==='properties'?'Consultando propriedades…':'Verificando a integração…'}</p>
      :result&&<div role="status" className={'aps-state '+status}>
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
      {result?.sample&&<Sample result={result}/>}
      {!error&&status!=='disabled'&&<p className="aps-note">A consulta exibe propriedades para conferência. Objetos do Civil 3D e referências externas podem ficar de fora. A planta e os quantitativos permanecem como estão.</p>}
      <div className="modal-actions">
        <button className="btn secondary" onClick={onClose}>Fechar</button>
        {!busy&&status==='not-started'&&<button className="btn primary" disabled={!confirmed} onClick={()=>consult('start')}>Enviar à Autodesk</button>}
        {!busy&&status==='success'&&!result.sample&&<button className="btn primary" onClick={()=>consult('properties')}>Ver propriedades</button>}
        {!busy&&(error||status==='pending')&&<button className="btn primary" onClick={()=>consult('status')}><RefreshCw size={15}/>Atualizar situação</button>}
      </div>
    </div>
  </Modal>;
}
