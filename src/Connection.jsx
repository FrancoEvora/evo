import React,{useEffect,useState,useRef} from 'react';
import {Cable,ChevronRight,Copy,ExternalLink,Loader2,RefreshCw,Server,ShieldCheck} from 'lucide-react';
import {cloud} from './cloud.js';

const labels={connected:'Autenticação confirmada',ready:'Teste pendente',disabled:'Desconectada',error:'Não foi possível verificar',loading:'Verificando',signIn:'Entre para verificar'};
export function useConnection(user){
 const id=user?.id;
 const [response,set]=useState(null);
 const latest=useRef(0);
 async function check(action='status'){
   if(!id||!cloud)return;
   const request=++latest.current;
   const finish=result=>{if(latest.current===request)set({...result,id});};
   finish({status:'loading'});
   try{
     const {data:{session}}=await cloud.auth.getSession();
     if(!session||session.user.id!==id)throw Error('Entre de novo para verificar a conta.');
     const resp=await fetch('/api/aps',{method:'POST',headers:{Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'},
        body:JSON.stringify({action}),signal:AbortSignal.timeout(30000)});
     const info=await resp.json().catch(()=>null);
     if(!resp.ok||!['ready','disabled','connected'].includes(info?.status))throw Error(info?.error||'O servidor da integração não respondeu. Tente novamente.');
     finish({...info,at:Date.now()});
   }catch(err){finish({status:'error',message:err.name==='TimeoutError'?'Tempo de resposta excedido. Tente novamente.':err.message});}
 }
 useEffect(()=>{
   if(id)check();
   return ()=>{latest.current++;};
 },[id]);
 const result=!id?{status:'signIn'}:response?.id===id?response:{status:'loading'};
 return {...result,check,label:labels[result.status]};
}
export function ConnectionNote({connection,open}){
 return <button className={'op-connect '+connection.status} onClick={open}>
   <Cable size={19}/>Autodesk APS<span>{connection.label}</span><ChevronRight size={17}/>
 </button>;
}
export default function Connection({connection,user,login,files}){
 const [copied,copy]=useState(false);
 const {status,label,message,missing,check,at}=connection;
 const loading=status==='loading';
 return <div className="aps-setup">
  <section className="op-panel">
    <div className="op-title"><h2>Conexão com a Autodesk</h2><span className={'aps-label '+status} role="status">{label}</span></div>
    <div className="aps-content">
     <p>{message||(!user?'Entre na sua conta do Manny para consultar a configuração deste servidor.':'Consultando o serviço…')}</p>
     {!!missing?.length&&<p>Configuração pendente no servidor <b>{missing.join(', ')}</b>.</p>}
     {status==='connected'&&<p>Teste OAuth concluído em {new Date(at).toLocaleString('pt-BR')}. A tradução do desenho precisa ser confirmada em cada arquivo.</p>}
     <div className="aps-options">
      {!user?<button className="btn primary" onClick={login}>Entrar no Manny</button>:<>
        <button className="btn primary" disabled={loading} onClick={()=>check('test')}>{loading?<Loader2 className="spin" size={17}/>:<Cable size={17}/>}Testar conexão</button>
        <button className="btn secondary" disabled={loading} onClick={()=>check()}><RefreshCw size={16}/>Rever configuração</button></>}
     </div>
     <small><ShieldCheck size={16}/>O teste verifica a autenticação sem enviar arquivos ou solicitar tradução.</small>
    </div>
  </section>
  <div className="aps-columns">
   <section className="op-panel">
    <div className="op-title"><h2>Ativação pelo administrador</h2><Server size={18}/></div>
    <div className="aps-content">
     <ol>
      <li>Registre o Manny como aplicativo <b>Server-to-Server</b> no <a href="https://aps.autodesk.com/myapps/" target="_blank" rel="noreferrer">portal Autodesk <ExternalLink size={13}/></a>. Habilite Data Management e Model Derivative.</li>
      <li>No servidor da Vercel, defina <code>APS_CLIENT_ID</code> e <code>APS_CLIENT_SECRET</code>. Mantenha o segredo fora do navegador e do repositório.</li>
      <li>Em <code>APS_ALLOWED_USER_IDS</code>, inclua os IDs das contas Manny autorizadas, separados por vírgula.</li>
      <li>Publique novamente o ambiente configurado e teste a conexão.</li>
     </ol>
     {user&&<div className="aps-id"><b>ID da sua conta Manny</b>
      <code>{user.id}</code><button className="op-open" onClick={async()=>{try{await navigator.clipboard.writeText(user.id);copy(true);}catch{copy(false);}}}><Copy size={14}/>{copied?'Copiado':'Copiar ID'}</button></div>}
    </div>
   </section>
   <section className="op-panel">
    <div className="op-title"><h2>Leitura dos projetos</h2></div>
    <div className="aps-content">
     <h3>Geometria local</h3>
     <p>O Manny lê os elementos compatíveis em DWG, DXF e LandXML. A escala, os eixos, as quadras e os elementos sem identificação precisam de conferência.</p>
     <h3>Propriedades Autodesk</h3>
     <p>Com a conexão ativa, abra o DWG ou ZIP salvo e escolha Autodesk APS. A tradução é opcional e pode gerar cobrança. A disponibilidade de vistas e propriedades depende do desenho.</p>
     <p>Se faltarem alinhamentos, parcelas ou redes do Civil 3D, complemente a planta com a exportação LandXML do projeto.</p>
     <button className="btn secondary" onClick={files}>Projetos e arquivos <ChevronRight size={16}/></button>
    </div>
   </section>
  </div>
 </div>;
}
