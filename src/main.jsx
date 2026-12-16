import React,{useState,useEffect,useRef} from 'react';
import {createRoot} from 'react-dom/client';
import {HardHat,Package,Wallet,FolderOpen,Plus,Search,Upload,Check,Clock,AlertTriangle,LogIn,X,PenLine,CheckCircle2,TrendingUp,Layers,Sparkles,ShieldCheck,Loader2,Receipt,SlidersHorizontal} from 'lucide-react';
import Plan from './Plan';import {Modal,EditForm} from './Forms';import {cloud} from './cloud';import {demoProject} from './demo';
import {uid,today,money,exactMoney,num,numeric,disciplines,sectionMetrics,totals,addEntry,validateData,emptyProject,download,csvCell} from './model';
import {AutoSections,GeometryEditor} from './RoadTools';
import {AutodeskInfo,NativeFileForm,ImportGuide} from './AutodeskTools';
import {NATIVE_ACCEPT,inspectNativeFile,nativeSourceMetadata,nativeFormat,validateDwgHeader,MAX_NATIVE_BYTES} from './autodesk';
import {cleanLine,projectRoads} from './roads';
const CadBatch=React.lazy(()=>import('./CadBatch'));
import CadLinks from './CadLinks.jsx';
const ApsDialog=React.lazy(()=>import('./ApsDialog'));
import {listZipDrawings} from '../server/apsZip.js';
import {fileHash,newOriginal,uploadOriginal,retrieveOriginal} from './cadFiles.js';
import PlanningAssistant from './PlanningAssistant';
import './style.css';
import './cadWorkspace.css';
import ProjectHub from './ProjectHub.jsx';
import {Sidebar,Topbar,Heading,FieldNav} from './Workspace.jsx';
import Operations from './Operations.jsx';
import Connection,{useConnection} from './Connection.jsx';
import {seedSchedule} from './schedule.js';
import Schedule from './Schedule.jsx';
import FieldOrder from './FieldOrder.jsx';
import Takeoff from './Takeoff.jsx';
import './console.css';
function loadDemo(){
 try {
  const stored=localStorage.getItem('manny-demo-v1');
  if(stored){
    const data=validateData(JSON.parse(stored));
    if(data.demo)return validateData(seedSchedule(data));
  }
 }catch{}
 return seedSchedule(demoProject());
}
function Badge({children}){const colors={'Concluído':'green','Em execução':'amber','Previsto':'gray','Bloqueado':'red','approved':'green','pending':'amber','rejected':'red'};return <span className={`badge ${colors[children]||'gray'}`}>{({approved:'Aprovado',pending:'Aguardando conferência',rejected:'Rejeitado'})[children]||children}</span>;}
function Metric({label,value,detail,icon:Icon,accent=false}){return <div className={`metric ${accent?'accent':''}`}><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><span className="metric-icon"><Icon size={21}/></span></div>;}
function Empty({title,body,action}){return <div className="empty"><FolderOpen size={32}/><h3>{title}</h3><p>{body}</p>{action}</div>;}
function Auth({close,user,onSignedOut}){const [mode,setMode]=useState('login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');return <Modal title={user?'Sua conta Évora':'Acessar Manny Obras'} subtitle={user?user.email:'Entre para salvar projetos reais e acessá-los em outros dispositivos.'} onClose={close}>{user?<><div className="info-box"><ShieldCheck/>Seus projetos são privados e vinculados à sua conta. A demonstração é independente.</div><button className="btn secondary full" onClick={async()=>{await cloud.auth.signOut();onSignedOut();close();}}>Sair da conta</button></>:<form onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{if(!cloud)throw Error('O acesso em nuvem ainda não foi configurado.');const {error,data}=mode==='login'?await cloud.auth.signInWithPassword({email,password}):await cloud.auth.signUp({email,password,options:{emailRedirectTo:window.location.origin}});if(error)throw error;if(data.session)close();else setMessage('Conta solicitada. Confira a confirmação no seu e-mail e depois entre com sua senha.');}catch(e){setMessage(e.message==='Invalid login credentials'?'E-mail ou senha incorretos.':e.message);}finally{setBusy(false);}}}><label className="field"><span>E-mail</span><input autoComplete="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span>Senha</span><input autoComplete={mode==='login'?'current-password':'new-password'} type="password" minLength="8" required value={password} onChange={e=>setPassword(e.target.value)}/></label><p className="form-hint">Use sua conta de gestão Évora ou cadastre uma conta. Projetos desta versão são privados por usuário.</p>{message&&<p className="info-box" role="status">{message}</p>}<button className="btn primary full" disabled={busy}>{busy?<Loader2 className="spin" size={16}/>:<LogIn size={16}/>} {mode==='login'?'Entrar':'Criar conta'}</button><button type="button" className="text-button full" onClick={()=>{setMode(mode==='login'?'signup':'login');setMessage('');}}>{mode==='login'?'Ainda não tenho conta':'Já tenho uma conta'}</button></form>}</Modal>;}
function App(){
 const [data,setData]=useState(loadDemo),[view,setView]=useState('overview'),[selected,setSelected]=useState('D01'),[discipline,setDiscipline]=useState('Todas'),[search,setSearch]=useState(''),[technical,setTechnical]=useState(false),[menu,setMenu]=useState(false),[dialog,setDialog]=useState(null),[user,setUser]=useState(null),[projects,setProjects]=useState([]),[row,setRow]=useState(null),[saving,setSaving]=useState(false),[toast,setToast]=useState(null),[background,setBackground]=useState(null),[scope,setScope]=useState('Todos'),[diaryFilter,setDiaryFilter]=useState('Todos'),[drawRequest,setDrawRequest]=useState(0);const uploadRef=useRef(null),uploadRole=useRef('roads'),cadRef=useRef(null),backupRef=useRef(null),lock=useRef(false);
 const [scheduleFilter,filterPlan]=useState('Todos'),[scheduleDay,openDay]=useState(),[focusId,focus]=useState(null),[workDay,setWorkDay]=useState(today),[diarySection,setDiarySection]=useState(null);
 const connection=useConnection(user);
 const auth=()=>{setMenu(false);setDialog({type:'auth'});};
 useEffect(()=>{focus(null);filterPlan('Todos');openDay(undefined);setDiarySection(null);setSearch('');setDiaryFilter('Todos');setWorkDay(today());},[row?.id]);
 useEffect(()=>{if(!menu)return;const close=e=>{if(e.key==='Escape')setMenu(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[menu]);

 function notify(message,error=false){setToast({message,error});}
 useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(null),5500);return()=>clearTimeout(timer);}},[toast]);
 useEffect(()=>{if(!cloud)return;cloud.auth.getSession().then(({data})=>setUser(data.session?.user||null));const {data:{subscription}}=cloud.auth.onAuthStateChange((_event,session)=>setUser(session?.user||null));return()=>subscription.unsubscribe();},[]);
 const currentUser=useRef(null);
 useEffect(()=>{
   currentUser.current=user?.id||null;
   if(row&&row.owner_id!==user?.id)openDemo();
   setProjects([]);
   if(user)loadProjects();
 },[user?.id]);
 useEffect(()=>{let cancel=false;if(data.background?.path&&user)cloud.storage.from('manny-files').createSignedUrl(data.background.path,3600).then(({data:img,error})=>{if(!cancel){setBackground(img?.signedUrl||null);if(error)notify('Não foi possível carregar a imagem de fundo.',true);}});else setBackground(data.background?.local||null);return()=>{cancel=true;};},[data.background,user]);
 async function loadProjects(){const {data,error}=await cloud.from('manny_projects').select('id,name,revision,updated_at').order('updated_at',{ascending:false});if(currentUser.current!==user?.id)return;if(error)notify('Não foi possível carregar seus projetos: '+error.message,true);else setProjects(data||[]);}
 function openDemo(){setDialog(null);setRow(null);setData(loadDemo());setSelected('D01');setScope('Todos');setDiscipline('Todas');}
 async function openProject(id){if(lock.current||saving)return;if(!id){openDemo();return;}setSaving(true);try{const {data:r,error}=await cloud.from('manny_projects').select('*').eq('id',id).single();if(currentUser.current!==user?.id)return;if(error)throw error;validateData(r.data);setDialog(null);setData(r.data);setRow(r);setSelected(r.data.sections[0]?.id||null);setDiscipline('Todas');setScope('Todos');}catch(e){notify(e.message,true);}finally{setSaving(false);}}
 async function save(next,action){if(lock.current)throw Error('Aguarde a gravação anterior.');validateData(next);const updated={...next,audit:[{id:uid(),date:new Date().toISOString(),action,actor:user?.email||'Demonstração'},...(next.audit||[])].slice(0,2000)};lock.current=true;setSaving(true);try{if(row){if(!user)throw Error('Entre novamente para salvar.');const {data:r,error}=await cloud.from('manny_projects').update({data:updated,name:updated.name,revision:row.revision+1}).eq('id',row.id).eq('revision',row.revision).select('*').maybeSingle();if(error)throw error;if(currentUser.current!==user.id)throw Error('A sessão mudou. Entre de novo e confira a última revisão.');if(!r)throw Error('Este projeto foi atualizado em outro dispositivo. Reabra o projeto antes de continuar.');setRow(r);}else{if(!updated.demo)throw Error('Entre na sua conta para salvar projetos reais.');localStorage.setItem('manny-demo-v1',JSON.stringify(updated));}setData(updated);return updated;}finally{lock.current=false;setSaving(false);}}
 const shown=data.sections.filter(s=>(discipline==='Todas'||s.discipline===discipline)&&(!search||`${s.name} ${s.street} ${s.responsible}`.toLowerCase().includes(search.toLowerCase())));
 const filtered=scope==='Todos'?shown:shown.filter(s=>s.id===scope||s.street===scope);const t=['resources','costs'].includes(view)?totals(data,filtered):null,s=data.sections.find(s=>s.id===selected),m=s?sectionMetrics(data,s):null;
 const newEntry=(id=selected)=>data.sections.length?setDialog({type:'entry',sectionId:id||data.sections[0].id}):notify('Cadastre um trecho primeiro.',true);
 const openCreateProject=()=>user?setDialog({type:'project'}):setDialog({type:'auth'});
 function go(v){focus(null);filterPlan('Todos');openDay(undefined);setDrawRequest(0);setView(v);setMenu(false);setSearch('');setScope('Todos');setDiscipline('Todas');setDiarySection(null);setDiaryFilter('Todos');setWorkDay(today());window.scrollTo(0,0);}
 function onAction({type,id,sectionId,filter,team,day,discipline:category}){
   const section=data.sections.find(s=>s.id===(sectionId||id));
   if(section)setSelected(section.id);
   if(type==='import')return chooseCadFile();
   if(type==='section')return setDialog({type,id:section?.id});
   if(type==='entry')return section?setDialog({type,sectionId:section.id,team}):newEntry();
   if(type==='resource'){
     const res=id&&data.resources.find(r=>r.id===id);
     if(res)return setDialog({type,id:res.id,sectionId:res.sectionId});
     go('resources');if(section)setScope(section.id);return;
   }
   go(type);
   if(category)setDiscipline(category);
   if(type==='schedule'){if(filter)filterPlan(filter);openDay(day);}
   if(type==='schedule'||type==='takeoff')focus(id||sectionId||null);
   if(type==='diary'){setDiaryFilter(filter||'Todos');setDiarySection(sectionId||null);}
 }
 const onSave=async(next,action)=>{await save(next,action);notify('Alterações salvas.');};
 const viewProps={data,onSave,onAction,focusId};
 const diaryRows=view!=='diary'?[]:data.entries.filter(e=>(!diarySection||diarySection===e.sectionId)&&(diaryFilter==='Todos'||e.state===({Aguardando:'pending',Aprovados:'approved',Rejeitados:'rejected'})[diaryFilter])).sort((a,b)=>b.date.localeCompare(a.date));
 async function submit(f){let next=data;const kind=dialog.type;
 if(kind==='project'){const d=emptyProject(f.name.trim());d.location=f.location.trim();const {data:r,error}=await cloud.from('manny_projects').insert({owner_id:user.id,name:d.name,data:d}).select('*').single();if(error)throw error;setData(d);setRow(r);setSelected(null);go('projects');await loadProjects();}
 if(kind==='section'){if(f.needsQuantityReview)throw Error('Confira a quantidade e a unidade antes de salvar este trecho.');const item={...f,id:dialog.id||uid(),target:numeric(f.target,'Quantidade prevista',true),points:dialog.points||f.points||[]};const old=data.sections.find(s=>s.id===item.id);
 if(old&&item.unit!==old.unit&&data.entries.some(e=>e.sectionId===old.id))throw Error('A unidade de um trecho com medições deve ser preservada.');
 if(old&&item.target!==old.target){
   const rows=(data.schedule||[]).filter(r=>r.sectionId===old.id&&r.end>=today());
   const m=sectionMetrics(data,old);
   const reserved=rows.reduce((n,r)=>n+Math.max(0,r.quantity-data.entries.filter(e=>e.sectionId===old.id&&e.state!=='rejected'&&e.date>=r.start&&e.date<=r.end).reduce((a,e)=>a+e.quantity,0)),0);
   if(item.target+1e-7<m.reported+reserved)throw Error('A quantidade não cobre o que foi informado e reservado no planejamento. Confira os compromissos do trecho.');
 }
 if(item.takeoff&&(old?.target!==item.target||old?.unit!==item.unit))delete item.takeoff;
 if(item.points.length)item.points=cleanLine(item.points);if(item.target<sectionMetrics(data,item).reported)throw Error('A quantidade prevista não pode ser menor que a execução já informada.');next={...data,sections:dialog.id?data.sections.map(s=>s.id===dialog.id?item:s):[...data.sections,item]};await save(next,`Trecho ${item.name} ${dialog.id?'atualizado':'criado'}`);setSelected(item.id);}
 if(kind==='entry'){next=addEntry(data,f);await save(next,`Execução registrada: ${f.quantity} no trecho ${f.sectionId}`);}
 if(kind==='resource'){const item={...f,id:dialog.id||uid(),quantity:numeric(f.quantity,'Quantidade'),price:numeric(f.price,'Preço'),used:numeric(f.used,'Utilizado'),stock:numeric(f.stock,'Estoque')};next={...data,resources:dialog.id?data.resources.map(r=>r.id===dialog.id?item:r):[...data.resources,item]};await save(next,`Recurso ${item.name} ${dialog.id?'atualizado':'adicionado'}`);}
 if(kind==='expense'){const item={...f,id:uid(),amount:numeric(f.amount,'Valor',true)};if(item.date>today())throw Error('Uma despesa incorrida não pode ter data futura.');await save({...data,expenses:[item,...data.expenses]},`Despesa registrada: ${f.description}`);}
 setDialog(null);notify(kind==='project'?'Projeto criado. Pode adicionar sua planta.':'Registro salvo com sucesso.');}
 async function review(id,state){const e=data.entries.find(e=>e.id===id);if(!e||e.state!=='pending'||saving)return;try{await save({...data,entries:data.entries.map(e=>e.id===id?{...e,state,reviewedAt:new Date().toISOString(),reviewer:user?.email||'Demonstração'}:e)},`Medição ${id} ${state==='approved'?'aprovada':'rejeitada'}`);notify('Conferência registrada.');}catch(e){notify(e.message,true);}}
 function exportReport(){const rows=[['Trecho','Rua','Disciplina','Unidade','Previsto','Informado','Aprovado','Orçamento','Incorrido','Pago','A pagar','Para concluir','Previsão final'],...filtered.map(s=>{const m=sectionMetrics(data,s);return [s.name,s.street,s.discipline,s.unit,s.target,m.reported,m.approved,m.budget,m.actual,m.paid,m.payable,m.remaining,m.forecast];})];download('manny-obras-relatorio.csv','\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');notify('Relatório exportado.');}
 function chooseCadFile(){cadRef.current.click();}
 function readCadFiles(files){setDialog({type:'cad-batch',files});}
 async function saveCadBatch({next,steps}){
  if(!user||!row||data.demo)throw Error('Abra um projeto real na sua conta para importar.');
  validateData(next);
  const storage=cloud.storage.from('manny-files');
  for(const step of steps){
   if(!step.upload||step.sent)continue;
   await uploadOriginal(storage,step.upload.doc,step.upload.file,step.completed??=new Set());
   step.sent=true;
  }
  const total=field=>steps.reduce((sum,step)=>sum+step.counts[field],0);
  await save(next,'Importação CAD · '+steps.map(step=>step.record.name).join(', ')+' · '+total('roads')+' eixos, '+total('lots')+' lotes, '+total('reference')+' referências');
  go('map');setSelected(null);setDiscipline('Todas');setDialog(total('roads')?{type:'generate'}:null);
  notify('Planta atualizada. Confira as camadas e os trechos antes de registrar serviços.');
 }
 async function useOriginal(doc,read=false){
  try{
   if(!cloud||!user||!row)throw Error('Abra o projeto na conta proprietária.');
   const file=await retrieveOriginal(cloud.storage.from('manny-files'),doc);
   if(read)readCadFiles([file]);else download(file.name,file,file.type);
  }catch(e){notify(e.message,true);}
 }
 async function openCadExample(format='xml'){try{const name=`viario-exemplo.${format}`;const response=await fetch(`/examples/${name}`);if(!response.ok)throw Error('Exemplo indisponível.');readCadFiles([new File([await response.text()],name,{type:'application/octet-stream'})]);}catch(e){notify(e.message,true);}}
 function chooseNativeFile(role='roads'){uploadRole.current=role;if(!row){setDialog({type:'autodesk'});return;}uploadRef.current.accept=role==='roads'?'.dwg':NATIVE_ACCEPT;uploadRef.current.click();}
 async function saveNativeFile(file,role,rootFilename){
  if(!user||!row)throw Error('Abra um projeto real na sua conta para adicionar o arquivo.');
  const format=nativeFormat(file.name);
  let inspection;
  if(format==='zip') {
   if(file.size>MAX_NATIVE_BYTES||!listZipDrawings(new Uint8Array(await file.arrayBuffer())).includes(rootFilename))throw Error('Confira o DWG principal no arquivo ZIP.');
   inspection={format,rootFilename,sha256:await fileHash(file),validation:'zip-directory'};
  }else if(format==='dwg'){
   inspection={...validateDwgHeader(new Uint8Array(await file.slice(0,8).arrayBuffer()),file.size),sha256:await fileHash(file)};
  }else inspection=await inspectNativeFile(file);
  if(data.files.some(f=>f.cadImport?.sha256===inspection.sha256))throw Error('O original já está salvo na obra.');
  const nativeSource={...nativeSourceMetadata(data.files,file.name,inspection,role),status:'stored'};
  const doc={...newOriginal(file,format,user.id,row.id),date:today(),nativeSource};
  await uploadOriginal(cloud.storage.from('manny-files'),doc,file);
  await save({...data,files:[doc,...data.files]},'Original guardado · '+file.name+' · revisão '+nativeSource.revision);
  go('projects');notify('Original guardado com acesso privado.');
 }
 async function importFile(event,kind){const files=Array.from(event.target.files||[]),file=files[0];event.target.value='';if(!file)return;try{
  if(kind==='cad'){readCadFiles(files);return;}
  if(kind!=='backup'){
   let drawings;
   if(nativeFormat(file.name)==='zip'){
    if(file.size>MAX_NATIVE_BYTES)throw Error('Use um ZIP de até 10 MB.');
    drawings=listZipDrawings(new Uint8Array(await file.arrayBuffer()));
   }
   setDialog({type:'native-file',file,drawings,role:uploadRole.current});return;
  }
  if(file.size>50*1024*1024)throw Error('Use uma cópia de até 50 MB.');
  if(!user){setDialog({type:'auth'});throw Error('Entre na conta e selecione a cópia novamente.');}
  const d=validateData(JSON.parse(await file.text()));d.demo=false;d.name=(d.name||'Projeto importado')+' • importado';delete d.background;
  const {data:r,error}=await cloud.from('manny_projects').insert({owner_id:user.id,name:d.name,data:d}).select('*').single();if(error)throw error;
  setData(d);setRow(r);setSelected(d.sections[0]?.id);go('projects');await loadProjects();notify('Cópia da gestão restaurada. Os arquivos originais não estão incluídos no backup.');
 }catch(e){notify(e.message,true);}}
 const scopeControl=<select aria-label="Filtrar por trecho ou rua" value={scope} onChange={e=>setScope(e.target.value)}><option>Todos</option><optgroup label="Ruas / setores">{[...new Set(data.sections.map(s=>s.street))].map(st=><option key={st}>{st}</option>)}</optgroup><optgroup label="Trechos">{data.sections.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</optgroup></select>;
 const sectionTable=<div className="table-scroll"><table><thead><tr><th>Trecho / serviço</th><th>Responsável</th><th>Avanço aprovado</th><th>Prazo</th><th>Situação</th><th/></tr></thead><tbody>{shown.map(s=>{const m=sectionMetrics(data,s);return <tr key={s.id}><td><button className="table-link" onClick={()=>{setSelected(s.id);go('map');}}>{s.name}</button><small>{s.street} • {s.needsQuantityReview?'Quantidade a conferir':`${num(s.target)} ${s.unit}`}</small></td><td>{s.responsible}</td><td><div className="progress-cell"><div className="progress"><i style={{width:m.pct+'%'}}/></div><span>{Math.round(m.pct)}%</span></div></td><td>{s.deadline?s.deadline.split('-').reverse().join('/'):'A definir'}</td><td><Badge>{m.status}</Badge></td><td><button className="icon-button" aria-label={`Editar ${s.name}`} onClick={()=>setDialog({type:'section',id:s.id})}><PenLine size={16}/></button></td></tr>;})}</tbody></table>{!shown.length&&<Empty title="Nenhum trecho encontrado" body="Cadastre um trecho ou ajuste os filtros."/>}</div>;
 function detail(){return s?<aside className="section-panel"><div className="panel-heading"><span className="eyebrow">TRECHO SELECIONADO</span><button className="icon-button" aria-label="Editar trecho selecionado" onClick={()=>setDialog({type:'section',id:s.id})}><PenLine size={17}/></button></div><h2>{s.name}</h2><p className="muted">{s.street}</p><Badge>{m.status}</Badge>{s.needsQuantityReview&&<div className="quantity-review">Quantidade do serviço a conferir. Use Editar trecho para definir quantidade e unidade.</div>}{s.points.length>1&&<button className="btn secondary full geometry-button" onClick={()=>setDialog({type:'trace',id:s.id})}><PenLine size={16}/>Ajustar traçado</button>}{s.lengthMeters!=null&&<p className="muted">Comprimento de referência: {num(s.lengthMeters)} m</p>}<div className="section-actions">
 <button className="btn secondary" onClick={()=>onAction({type:'takeoff',id:s.id})}>{s.takeoff?'Conferir quantitativo CAD':'Medir no projeto'}</button>
 <button className="btn secondary" onClick={()=>onAction({type:'schedule',id:s.id})}>Planejar execução</button>
 </div><CadLinks key={s.id} section={s} data={data}/><div className="detail-progress"><div className="between"><span>Execução aprovada</span><b>{Math.round(m.pct)}%</b></div><div className="progress large"><i style={{width:m.pct+'%'}}/></div><small>{num(m.approved)} de {num(s.target)} {s.unit}</small></div>{m.pending>0&&<div className="notice amber"><Clock size={17}/>{num(m.pending)} {s.unit} aguardam conferência</div>}{s.blocked&&<div className="notice red"><AlertTriangle size={18}/>{s.blockReason}</div>}<dl><div><dt>Responsável</dt><dd>{s.responsible}</dd></div><div><dt>Orçamento atual</dt><dd>{money(m.budget)}</dd></div><div><dt>Custo incorrido</dt><dd>{money(m.actual)}</dd></div><div><dt>Para concluir</dt><dd>{money(m.remaining)}</dd></div><div className="forecast"><dt>Previsão final</dt><dd>{money(m.forecast)}</dd></div></dl><button className="btn primary full" onClick={()=>newEntry(s.id)}><Plus size={17}/>Registrar execução</button><button className="btn secondary full" onClick={()=>{setView('resources');setScope(s.id);}}>Ver recursos e custos</button><small className="detail-note">Previsão = custo incorrido + saldo dos recursos. Atualize as quantidades utilizadas.</small></aside>:<aside className="section-panel"><Empty title="Selecione um trecho" body="Clique sobre um serviço na planta para consultar a execução e os custos."/></aside>;}
 return <div className="app-shell">
  <Sidebar {...{data,view,go,menu,setMenu,user,auth}}/>
 <div className="main-shell">
   <Topbar {...{row,view,openProject,user,saving,auth}} create={openCreateProject} projectList={projects} toggle={()=>setMenu(!menu)}/>
 <main>
  <Heading {...{view,go,data,exportReport}} register={()=>newEntry()} create={openCreateProject} addSection={()=>setDialog({type:'section'})} importDrawings={chooseCadFile}/>
  {view==='overview'&&<Operations key={row?.id||'demo'} {...{data,onAction,background}}/>}
  {view==='schedule'&&<Schedule key={row?.id||'demo'} {...viewProps} initialFilter={scheduleFilter} initialDay={scheduleDay}/>}
  {view==='takeoff'&&<Takeoff key={row?.id||'demo'} {...viewProps}/>}
  {view==='order'&&<FieldOrder key={row?.id||'demo'} data={data} date={workDay} onDateChange={setWorkDay} onAction={onAction}/>}
  {view==='autodesk'&&<Connection key={user?.id} connection={connection} user={user} login={auth} files={()=>go('projects')}/>}

 {(view==='costs'||view==='resources')&&<div className="metrics"><Metric label="Orçamento atual" value={money(t.budget)} detail="Quantidade prevista × preço" icon={Wallet}/><Metric label="Custo incorrido" value={money(t.actual)} detail="Despesas registradas" icon={Receipt}/><Metric label="Para concluir" value={money(t.remaining)} detail="Saldo dos recursos × preço" icon={Package}/><Metric label="Previsão final" value={money(t.forecast)} detail={t.forecast>t.budget?`${money(t.forecast-t.budget)} acima do orçamento`:'Incorrido + custo para concluir'} icon={TrendingUp} accent/></div>}
 {view==='resources'&&<PlanningAssistant data={data} sections={filtered} onAction={n=>{setSelected(n.sectionId);setDialog(n.dialog);}}/>}

 {(view==='map'||view==='sections')&&<div className="road-toolbar"><button className="btn primary" onClick={()=>setDialog({type:'generate'})}><Sparkles size={16}/>Gerar trechos pelas vias</button><button className="btn secondary" onClick={()=>{go('map');setSelected(null);setDrawRequest(v=>v+1);}}><PenLine size={16}/>Desenhar manualmente</button><button className="text-button" onClick={chooseCadFile}><Upload size={16}/>Importar projetos</button><p className="form-hint">{projectRoads(data).length} eixos {data.demo?'ilustrativos':'disponíveis'} • Selecione um trecho na planta para ajustar seu traçado.</p></div>}
 {view==='map'&&<><div className="toolbar"><div className="chips"><button className={!technical?'active':''} onClick={()=>setTechnical(false)}><Layers size={16}/>Humanizada</button><button className={technical?'active':''} onClick={()=>setTechnical(true)}>Técnica</button></div><select aria-label="Disciplina da planta" value={discipline} onChange={e=>setDiscipline(e.target.value)}><option value="Todas">Todas as disciplinas</option>{disciplines.map(d=><option key={d}>{d}</option>)}</select><button className="btn secondary" onClick={()=>setDialog({type:'section'})}><Plus size={16}/>Novo trecho</button></div><div className="map-layout"><section className="card map-card"><Plan key={row?.id||'demo'} drawRequest={drawRequest} onDrawingEnd={()=>setDrawRequest(0)} data={data} selected={selected} onSelect={setSelected} discipline={discipline} technical={technical} background={background} onDraw={points=>setDialog({type:'section',id:s&&!s.points.length?s.id:undefined,points})}/></section>{detail()}</div><div className="map-list">{shown.map(s=><button key={s.id} className={selected===s.id?'active':''} onClick={()=>setSelected(s.id)}><span>{s.id.length>6?s.name:s.id}</span>{s.discipline}</button>)}</div></>}
 {view==='sections'&&<section className="card"><div className="card-heading"><select aria-label="Filtrar disciplina" value={discipline} onChange={e=>setDiscipline(e.target.value)}><option value="Todas">Todas as disciplinas</option>{[...new Set([...disciplines,...data.sections.map(s=>s.discipline)])].map(d=><option key={d}>{d}</option>)}</select><div className="searchbox"><Search size={17}/><input placeholder="Buscar trecho, rua ou responsável" value={search} onChange={e=>setSearch(e.target.value)}/></div><button className="btn primary" onClick={()=>setDialog({type:'section'})}><Plus size={16}/>Novo trecho</button></div>{sectionTable}</section>}
 {view==='resources'&&<><div className="toolbar"><div className="scope"><SlidersHorizontal size={17}/>{scopeControl}</div><button className="btn primary" onClick={()=>data.sections.length?setDialog({type:'resource',sectionId:scope==='Todos'?selected:filtered[0]?.id}):notify('Cadastre um trecho primeiro.',true)}><Plus size={16}/>Adicionar recurso</button></div><section className="card"><div className="card-heading"><div><h2>Planejamento de recursos</h2><span>Materiais, equipes, equipamentos e custos indiretos</span></div><Package size={21} className="muted"/></div><div className="table-scroll"><table><thead><tr><th>Recurso / trecho</th><th>Previsto</th><th>Utilizado</th><th>Em estoque</th><th>A comprar¹</th><th>Preço unitário</th><th>Orçamento</th><th/></tr></thead><tbody>{data.resources.filter(r=>filtered.some(s=>s.id===r.sectionId)).map(r=><tr key={r.id}><td><b>{r.name}</b><small>{data.sections.find(s=>s.id===r.sectionId)?.name} • {r.category}</small><small>{r.stage&&`${r.stage} • `}{r.source}</small></td><td>{num(r.quantity)} {r.unit}</td><td>{num(r.used)} {r.unit}</td><td>{r.category==='Material'?`${num(r.stock)} ${r.unit}`:'—'}</td><td>{r.category==='Material'?<span className={r.quantity-r.used-r.stock>0?'text-amber':''}>{num(Math.max(0,r.quantity-r.used-r.stock))} {r.unit}</span>:'—'}</td><td>{exactMoney(r.price)}</td><td className="strong">{exactMoney(r.quantity*r.price)}</td><td><button className="icon-button" aria-label={`Editar recurso ${r.name}`} onClick={()=>setDialog({type:'resource',id:r.id})}><PenLine size={16}/></button></td></tr>)}</tbody></table>{!data.resources.filter(r=>filtered.some(s=>s.id===r.sectionId)).length&&<Empty title="Recursos ainda não planejados" body="Adicione materiais, equipes e equipamentos para estimar os custos."/>}</div><div className="card-footnote">¹ A comprar = previsto − utilizado − estoque reservado, limitado a zero. Recursos compartilhados devem ser rateados por trecho.</div></section></>}
 {view==='costs'&&<><div className="toolbar"><div className="scope"><SlidersHorizontal size={17}/>{scopeControl}</div><button className="btn primary" onClick={()=>data.sections.length?setDialog({type:'expense',sectionId:scope==='Todos'?selected:filtered[0]?.id}):notify('Cadastre um trecho primeiro.',true)}><Plus size={16}/>Registrar despesa</button></div><div className="cost-summary"><div><span>Já pago</span><strong>{money(t.paid)}</strong></div><div><span>Incorrido, ainda a pagar</span><strong>{money(t.payable)}</strong></div><div><span>Variação prevista</span><strong>{money(t.forecast-t.budget)}</strong><small>Previsão final − orçamento atual</small></div></div><section className="card"><div className="card-heading"><div><h2>Despesas por trecho</h2><span>O custo é reconhecido uma vez; o pagamento é acompanhado separadamente.</span></div></div><div className="table-scroll"><table><thead><tr><th>Descrição / trecho</th><th>Fornecedor</th><th>Data</th><th>Valor</th><th>Pagamento</th><th/></tr></thead><tbody>{data.expenses.filter(e=>filtered.some(s=>s.id===e.sectionId)).map(e=><tr key={e.id}><td><b>{e.description}</b><small>{data.sections.find(s=>s.id===e.sectionId)?.name}</small></td><td>{e.supplier||'—'}</td><td>{e.date.split('-').reverse().join('/')}</td><td className="strong">{exactMoney(e.amount)}</td><td><span className={`badge ${e.paid?'green':'amber'}`}>{e.paid?'Pago':'A pagar'}</span></td><td><button className="text-button" disabled={saving} onClick={async()=>{try{await save({...data,expenses:data.expenses.map(x=>x.id===e.id?{...x,paid:!x.paid}:x)},`Pagamento ${e.paid?'reaberto':'confirmado'}: ${e.description}`);notify('Pagamento atualizado.');}catch(e){notify(e.message,true);}}}>{e.paid?'Reabrir':'Marcar pago'}</button></td></tr>)}</tbody></table>{!data.expenses.filter(e=>filtered.some(s=>s.id===e.sectionId)).length&&<Empty title="Nenhuma despesa neste filtro" body="Registre os custos de serviços executados e materiais consumidos."/>}</div></section><section className="card methodology"><ShieldCheck size={22}/><div><h3>Estimativa com origem clara</h3><p>O orçamento soma os recursos planejados. O custo para concluir soma as quantidades ainda não utilizadas × os preços cadastrados, incluindo reservas. Atualize o consumo de recursos junto com a execução para que a previsão permaneça coerente.</p></div></section></>}
 {view==='diary'&&<>{diarySection&&<button className="btn secondary" onClick={()=>setDiarySection(null)}>{data.sections.find(s=>s.id===diarySection)?.name} <X size={15}/></button>}<div className="toolbar"><div className="chips">{['Todos','Aguardando','Aprovados','Rejeitados'].map(f=><button key={f} className={diaryFilter===f?'active':''} onClick={()=>setDiaryFilter(f)}>{f}</button>)}</div><span className="muted">{diaryRows.length} registros</span></div><div className="diary-list">{diaryRows.map(e=>{const sec=data.sections.find(s=>s.id===e.sectionId);return <article className="card diary-entry" key={e.id}><div className="diary-date"><b>{e.date.split('-')[2]}</b><span>{new Date(e.date+'T12:00:00').toLocaleDateString('pt-BR',{month:'short'})}</span></div><div className="diary-body"><div className="between"><h3>{sec?.name}</h3><Badge>{e.state}</Badge></div><p>{e.note}</p><div className="entry-meta"><span><HardHat size={15}/>{e.team||'Equipe não informada'}</span><span><CheckCircle2 size={15}/>{num(e.quantity)} {sec?.unit} informados</span></div>{e.state==='pending'&&<div className="entry-actions"><button className="btn small primary" disabled={saving} onClick={()=>review(e.id,'approved')}><Check size={16}/>Aprovar medição</button><button className="btn small secondary" disabled={saving} onClick={()=>setDialog({type:'reject',id:e.id})}>Rejeitar</button></div>}{e.reviewedAt&&<small className="muted">Conferido em {new Date(e.reviewedAt).toLocaleDateString('pt-BR')}</small>}</div></article>;})}{!diaryRows.length&&!!data.entries.length&&<Empty title="Nenhuma medição neste filtro" body="Altere a situação ou o trecho selecionado."/>}{!data.entries.length&&<Empty title="O diário da obra começa aqui" body="Registre a primeira execução para acompanhar o avanço." action={<button className="btn primary" onClick={()=>newEntry()}>Registrar execução</button>}/>}</div></>}
 {view==='projects'&&<ProjectHub key={row?.id||'demo'} data={data} connection={connection} canEdit={!!row&&!!user}
   openSetup={()=>go('autodesk')} choose={chooseCadFile} store={()=>chooseNativeFile('complementary')}
   backup={()=>{download('manny-obras-gestao.json',JSON.stringify(data,null,2));notify('Cópia dos dados de gestão exportada.');}}
   restore={()=>backupRef.current.click()} guide={()=>setDialog({type:'cad-guide'})}
   read={doc=>useOriginal(doc,true)} download={doc=>useOriginal(doc)} aps={file=>setDialog({type:'aps',file})}
   openMap={()=>go('map')} measure={()=>go('takeoff')}/>}
 <footer className="app-footer"><span><img alt="" src="/icon.svg" width="21" height="21"/>Manny Obras <i/> Évora Urbanismo</span><span>{data.demo?'Dados ilustrativos · Salvos neste navegador':'Gestão de obras'} · 2.0</span></footer>
 </main></div>
 <FieldNav view={view} go={go} menu={()=>setMenu(true)}/>
 <input type="file" ref={cadRef} className="hidden" multiple accept=".dwg,.xml,.landxml,.dxf" onChange={e=>importFile(e,'cad')}/>
 <React.Suspense fallback={<Modal title="Abrindo projetos" onClose={()=>setDialog(null)}><Loader2 className="spin"/></Modal>}>
 {dialog?.type==='aps'&&row&&<ApsDialog file={dialog.file} data={data} onSetup={()=>{setDialog(null);go('autodesk');}} projectId={row.id} onClose={()=>setDialog(null)}/>}
 {dialog?.type==='cad-guide'&&<ImportGuide onClose={()=>setDialog(null)} onChoose={()=>{setDialog(null);chooseCadFile();}} onExample={openCadExample}/>}
 {dialog?.type==='cad-batch'&&<CadBatch files={dialog.files} data={data} owner={user?.id} project={row?.id} onSave={saveCadBatch} onClose={()=>!saving&&setDialog(null)} onCreateProject={openCreateProject}/>}
 </React.Suspense>
 <input type="file" ref={uploadRef} className="hidden" accept={uploadRole.current==='roads'?'.dwg':NATIVE_ACCEPT} onChange={e=>importFile(e,'source')}/><input type="file" ref={backupRef} className="hidden" accept=".json" onChange={e=>importFile(e,'backup')}/>
 {dialog?.type==='autodesk'&&<AutodeskInfo hasProject={!!row} onClose={()=>setDialog(null)} onUpload={()=>{setDialog(null);if(row)chooseNativeFile('roads');else openCreateProject();}}/>}
 {dialog?.type==='native-file'&&<NativeFileForm file={dialog.file} drawings={dialog.drawings} initialRole={dialog.role} onSave={saveNativeFile} onClose={()=>setDialog(null)}/>}
 {dialog?.type==='auth'&&<Auth close={()=>setDialog(null)} user={user} onSignedOut={openDemo}/>}
 {['section','entry','resource','expense','project'].includes(dialog?.type)&&<Modal title={({section:dialog.id?'Editar trecho':'Novo trecho',entry:'Registrar execução',resource:dialog.id?'Atualizar recurso':'Adicionar recurso',expense:'Registrar despesa',project:'Novo empreendimento'})[dialog.type]} subtitle="Manny Obras • Évora Urbanismo" onClose={()=>!saving&&setDialog(null)} wide><EditForm key={`${dialog.type}-${dialog.id||'new'}`} type={dialog.type} sections={data.sections} resources={data.resources} initial={dialog.type==='section'?{...(data.sections.find(s=>s.id===dialog.id)||{}),points:dialog.points||data.sections.find(s=>s.id===dialog.id)?.points||[]}:dialog.type==='resource'?{sectionId:dialog.sectionId||selected,...(data.resources.find(r=>r.id===dialog.id)||{})}:{sectionId:dialog.sectionId||selected,team:dialog.team}} onSubmit={submit} onClose={()=>setDialog(null)}/></Modal>}
 {dialog?.type==='reject'&&<Modal title="Rejeitar medição?" subtitle="O registro permanecerá no histórico e deixará de compor a quantidade informada." onClose={()=>setDialog(null)}><div className="modal-actions"><button className="btn secondary" onClick={()=>setDialog(null)}>Voltar</button><button className="btn danger" disabled={saving} onClick={async()=>{await review(dialog.id,'rejected');setDialog(null);}}>Confirmar rejeição</button></div></Modal>}
 {dialog?.type==='generate'&&<AutoSections data={data} onSave={async(next,action)=>{await save(next,action);setSelected(next.sections.at(-1)?.id);setDiscipline('Todas');go('map');notify('Trechos criados. Confira quantidades e ajuste os traçados quando necessário.');}} onClose={()=>setDialog(null)} onImport={()=>{setDialog(null);chooseCadFile();}}/>}
 {dialog?.type==='trace'&&data.sections.find(x=>x.id===dialog.id)&&<GeometryEditor data={data} section={data.sections.find(x=>x.id===dialog.id)} background={background} onSave={async(next,action)=>{await save(next,action);notify('Traçado salvo. Medições, recursos e custos preservados.');}} onClose={()=>setDialog(null)}/>}
 {toast&&<div role="status" className={`toast ${toast.error?'error':''}`}>{toast.error?<AlertTriangle size={19}/>:<CheckCircle2 size={19}/>}<span>{toast.message}</span><button aria-label="Fechar aviso" onClick={()=>setToast(null)}><X size={16}/></button></div>}
 </div>;
}
createRoot(document.getElementById('root')).render(<App/>);
