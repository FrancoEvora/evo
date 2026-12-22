import {NetworkProvider} from './NetworkPicker.jsx';
import React,{useState,useEffect,useRef,useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {Boxes,PlayCircle,ScanSearch,ScanLine,HardHat,Package,Wallet,FolderOpen,Plus,Upload,Check,AlertTriangle,LogIn,X,PenLine,CheckCircle2,TrendingUp,Layers,Shapes,ShieldCheck,Loader2,Receipt,SlidersHorizontal} from 'lucide-react';
import {Modal,EditForm} from './Forms';import {cloud} from './cloud';import {demoProject} from './demo';
import {uid,today,money,exactMoney,num,quantityText,numeric,disciplines,sectionMetrics,totals,addEntry,validateData,emptyProject,download,csvCell} from './model';
import {GeometryEditor} from './RoadTools';
import WorkAreas,{AreaDialog} from './WorkAreas.jsx';
import {activeSections,areaRows} from './areaSchema.js';
import {serviceLabel} from './serviceLabel.js';
import {AutodeskInfo,NativeFileForm,ImportGuide} from './AutodeskTools';
import {NATIVE_ACCEPT,inspectNativeFile,nativeSourceMetadata,nativeFormat,validateDwgHeader,MAX_NATIVE_BYTES} from './autodesk';
import {cleanLine} from './roads';
import {attachToEntry,detachDiaryFiles,openDiary,serializeDiary,mergeDiaryAddition} from './diary.js';
import {uploadDiaryFiles} from './diaryFiles.js';
import {enhanceDemo} from './demoCoordination.js';
import {demoVdc} from './vdcDemo.js';
const Vdc=React.lazy(()=>import('./Vdc.jsx'));
const Timeline=React.lazy(()=>import('./Timeline.jsx'));
const ProjectClashes=React.lazy(()=>import('./ProjectClashes.jsx'));
const Vision=React.lazy(()=>import('./Vision.jsx'));
const Diary=React.lazy(()=>import('./Diary.jsx'));
const DiaryDialog=React.lazy(()=>import('./Diary.jsx').then(m=>({default:m.DiaryDialog})));
const CadBatch=React.lazy(()=>import('./CadBatch'));
import {mapLabels} from './sectionMap.js';
import StreetTrialCard from './StreetTrialCard.jsx';
import FieldMap from './FieldMap.jsx';
import {OccurrenceList,OccurrenceDialog} from './Occurrences.jsx';
import SectionAction from './SectionAction.jsx';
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
const Schedule=React.lazy(()=>import('./Schedule.jsx'));
import FieldOrder from './FieldOrder.jsx';
const AreaBudget=React.lazy(()=>import('./AreaBudget.jsx'));
const Takeoff=React.lazy(()=>import('./Takeoff.jsx'));
import './console.css';
import {fieldSelection} from './sheets.js';
import {FlowNav,Today} from './FieldFlow.jsx';
const OfflineCopies=React.lazy(()=>import('./OfflineCopies.jsx'));
const Sheets=React.lazy(()=>import('./Sheets.jsx'));
const FieldModel=React.lazy(()=>import('./FieldModel.jsx'));
import './flow.css';
import Projects from './Projects.jsx';
import {ProjectEditor,TrashConfirm} from './ProjectActions.jsx';
import {assertNotTrashed,trashFile,restoreFile} from './fileLifecycle.js';
import {ProjectConflict,readNewerProject,createProject,readProject,listProjects,mergeProject,writeProject,moveProject,withAudit,projectError,projectIdentity,remember,lastProject,uploadPreview} from './projectStore.js';
function loadDemo(){
 try {
  const stored=localStorage.getItem('manny-demo-v1');
  if(stored){
    const data=validateData(openDiary(JSON.parse(stored)));
    if(data.demo)return validateData(demoVdc(enhanceDemo(seedSchedule(data))));
  }
 }catch{}
 return demoVdc(enhanceDemo(seedSchedule(demoProject())));
}
function Metric({label,value,detail,icon:Icon,accent=false}){return <div className={`metric ${accent?'accent':''}`}><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><span className="metric-icon"><Icon size={21}/></span></div>;}
function Empty({title,body,action}){return <div className="empty"><FolderOpen size={32}/><h3>{title}</h3><p>{body}</p>{action}</div>;}
function Auth({close,user,onSignedOut,signedIn}){const [mode,setMode]=useState('login'),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState('');return <Modal title={user?'Sua conta Évora':'Acessar Manny Obras'} subtitle={user?user.email:'Entre para salvar projetos reais e acessá-los em outros dispositivos.'} onClose={close}>{user?<><div className="info-box"><ShieldCheck/>Seus projetos são privados e vinculados à sua conta. A demonstração é independente.</div><button className="btn secondary full" onClick={async()=>{await cloud.auth.signOut();onSignedOut();close();}}>Sair da conta</button></>:<form onSubmit={async e=>{e.preventDefault();setBusy(true);setMessage('');try{if(!cloud)throw Error('O acesso em nuvem ainda não foi configurado.');const {error,data}=mode==='login'?await cloud.auth.signInWithPassword({email,password}):await cloud.auth.signUp({email,password,options:window.MannyAndroid?{}:{emailRedirectTo:window.location.origin}});if(error)throw error;if(data.session)signedIn();else setMessage('Conta solicitada. Confira a confirmação no seu e-mail e depois entre com sua senha.');}catch(e){setMessage(e.message==='Invalid login credentials'?'E-mail ou senha incorretos.':e.message);}finally{setBusy(false);}}}><label className="field"><span>E-mail</span><input autoComplete="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="field"><span>Senha</span><input autoComplete={mode==='login'?'current-password':'new-password'} type="password" minLength="8" required value={password} onChange={e=>setPassword(e.target.value)}/></label><p className="form-hint">Use sua conta de gestão Évora ou cadastre uma conta. Projetos desta versão são privados por usuário.</p>{message&&<p className="info-box" role="status">{message}</p>}<button className="btn primary full" disabled={busy}>{busy?<Loader2 className="spin" size={16}/>:<LogIn size={16}/>} {mode==='login'?'Entrar':'Criar conta'}</button><button type="button" className="text-button full" onClick={()=>{setMode(mode==='login'?'signup':'login');setMessage('');}}>{mode==='login'?'Ainda não tenho conta':'Já tenho uma conta'}</button></form>}</Modal>;}
function App(){
 const cadDiscipline=useRef('');
 const [sourceRequest,setSourceRequest]=useState(null);
 const [geoFocus,setGeoFocus]=useState(null);
 const [data,setData]=useState(loadDemo),[view,setView]=useState('order'),[selected,setSelected]=useState(null),[discipline,setDiscipline]=useState('Todas'),[technical,setTechnical]=useState(false),[menu,setMenu]=useState(false),[dialog,setDialog]=useState(null),[user,setUser]=useState(null),[projects,setProjects]=useState([]),[row,setRow]=useState(null),[saving,setSaving]=useState(false),[toast,setToast]=useState(null),[background,setBackground]=useState(null),[scope,setScope]=useState('Todos'),[diaryFilter,setDiaryFilter]=useState('Todos'),[drawRequest,setDrawRequest]=useState(0);const uploadRef=useRef(null),uploadRole=useRef('roads'),cadRef=useRef(null),backupRef=useRef(null),lock=useRef(false);
 const [scheduleFilter,filterPlan]=useState('Todos'),[scheduleDay,openDay]=useState(),[focusId,focus]=useState(null),[workDay,setWorkDay]=useState(today),[diarySection,setDiarySection]=useState(null);
 const connection=useConnection(user);
 const [pendingDates,setPendingDates]=useState(false),[pendingPrices,setPendingPrices]=useState(false);
 const [pendingVdc,setPendingVdc]=useState(false);
 const [pendingField,setPendingField]=useState(false);
 const [fieldFile,setFieldFile]=useState();
 const sheetMemory=useRef(null);
 const hasDrafts=pendingDates||pendingPrices||pendingVdc||pendingField;
 useEffect(()=>{
   if(!pendingPrices&&!pendingVdc&&!pendingField)return;
   const warn=e=>{e.preventDefault();e.returnValue='';};
   window.addEventListener('beforeunload',warn);
   return ()=>window.removeEventListener('beforeunload',warn);
 },[pendingPrices,pendingVdc,pendingField]);
 function keepDrafts(){
   if(!hasDrafts)return false;
   setMenu(false);
   notify(pendingField?'Conclua ou cancele a edição em campo antes de sair.':pendingVdc?'Salve ou cancele a edição no Manny VDC antes de sair.':pendingDates?'Salve ou descarte as datas do cronograma antes de sair.':'Salve ou descarte as alterações do orçamento antes de sair.',true);
   return true;
 }
 function navigate(v){
   if(['map','sheets','vision','model'].includes(v))return onAction({type:v});
   if(!keepDrafts())go(v);
 }
 const auth=()=>{if(keepDrafts())return;setMenu(false);setDialog({type:'auth'});};
 useEffect(()=>{focus(null);filterPlan('Todos');openDay(undefined);setDiarySection(null);setDiaryFilter('Todos');setWorkDay(today());},[row?.id]);
 useEffect(()=>{if(!menu)return;const close=e=>{if(e.key==='Escape')setMenu(false);};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close);},[menu]);

 function notify(message,error=false){setToast({message,error});}
 useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(null),5500);return()=>clearTimeout(timer);}},[toast]);
 useEffect(()=>{if(!cloud)return;cloud.auth.getSession().then(({data})=>setUser(data.session?.user||null));const {data:{subscription}}=cloud.auth.onAuthStateChange((_event,session)=>setUser(session?.user||null));return()=>subscription.unsubscribe();},[]);
 const currentUser=useRef(null),request=useRef(0),intent=useRef(null);
 const [loading,setLoading]=useState(false),[listError,setListError]=useState(''),[saveError,setSaveError]=useState('');
 const activeProjects=projects.filter(p=>!p.deleted_at);
 const isTrial=!data.demo&&data.visionTrial?.version===1;
 const trial=activeProjects.find(p=>Number(p.trial_version)===1);
 const checkUser=()=>{if(!user?.id||currentUser.current!==user.id)throw Error('A sessão mudou. Entre novamente e confira a última revisão.');};
 useEffect(()=>{
   currentUser.current=user?.id||null;
   request.current++;
   if(row&&row.owner_id!==user?.id)openDemo();
   setProjects([]);setListError('');setSaveError('');setLoading(false);
   if(!user)return;
   const pending=intent.current;
   intent.current=null;
   if(pending)setDialog(pending);
   loadProjects(!pending);
 },[user?.id]);
 useEffect(()=>{let cancel=false;if(data.background?.path&&user)cloud.storage.from('manny-files').createSignedUrl(data.background.path,3600).then(({data:img,error})=>{if(!cancel){setBackground(img?.signedUrl||null);if(error)notify('Não foi possível carregar a imagem de fundo.',true);}});else setBackground(data.background?.local||null);return()=>{cancel=true;};},[data.background,user]);
 // Allow a field tablet and an office browser to follow one project. Never
 // refresh a form, a pending save or a view with local edits in progress.
 useEffect(()=>{
   if(!user||!row||row.owner_id!==user.id||dialog||saving||loading||hasDrafts||saveError||
      !['overview','diary','vdc','order'].includes(view))return;
   let cancelled=false,running=false;
   const current=request.current;
   async function refresh(){
     if(document.hidden||running||lock.current||cancelled)return;
     running=true;
     try{
       const newer=await readNewerProject(cloud,user,row);
       if(!newer||cancelled||lock.current||request.current!==current||currentUser.current!==user.id)return;
       setRow(newer);setData(newer.data);setProjects(items=>mergeProject(items,newer));
       notify('Obra atualizada com os lançamentos da nuvem.');
     }catch(err){
       if(!cancelled&&err instanceof ProjectConflict)setSaveError(err.message);
     }finally{running=false;}
   }
   const timer=setInterval(refresh,45000);
   document.addEventListener('visibilitychange',refresh);
   return ()=>{cancelled=true;clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
 },[view,row,user,dialog,saving,loading,hasDrafts,saveError]);
 async function loadProjects(resume=false){
   if(!user)return;
   const current=++request.current;
   setLoading(true);setListError('');
   try{
     const rows=await listProjects(cloud,user);
     if(current!==request.current)return;
     setProjects(rows);
     const last=lastProject(rows,user.id);
     if(resume&&last){
       const opened=await readProject(cloud,user,last.id);
       if(current===request.current)selectRow(opened);
     }else if(resume&&rows.length&&!last)go('directory',false);
     else if(!resume&&row){
       const active=rows.find(item=>item.id===row.id);
       if(!active||active.deleted_at){
         remember(user.id,null);openDemo();
         notify('Este empreendimento já não está ativo. Confira a lixeira.',true);
       }else if(active.revision!==row.revision){
         setSaveError('Há uma revisão mais recente desta obra. Reabra a versão salva antes de editar.');
       }
     }
   }catch(e){
     if(current!==request.current)return;
     const message=projectError(e).message;
     setListError(message);notify(message,true);
     if(resume)go('directory',false);
   }finally{if(current===request.current)setLoading(false);}
 }
 function openDemo(){
   request.current++;setLoading(false);
   setDialog(null);setRow(null);setData(loadDemo());setSelected(null);setFieldFile();sheetMemory.current=null;setSourceRequest(null);
   setScope('Todos');setDiscipline('Todas');setSaveError('');
 }
 function selectRow(r){
   checkUser();
   remember(user.id,r.id);
   setProjects(items=>mergeProject(items,r));setData(r.data);setRow(r);
   if(row?.id!==r.id){setSelected(null);setFieldFile();sheetMemory.current=null;setSourceRequest(null);}setScope('Todos');setDiscipline('Todas');
   setDialog(null);setSaveError('');
 }
 async function openProject(id,destination){
   if(keepDrafts())return;
   if(lock.current||saving)return;
   if(!id){openDemo();go('order');return;}
   const current=++request.current;
   setLoading(true);
   try{
     const opened=await readProject(cloud,user,id);
     if(current!==request.current)return;
     selectRow(opened);setListError('');
     if(destination)go(destination);
     else if(view==='directory')go('projects');
   }catch(e){
     if(current!==request.current)return;
     const message=projectError(e).message;
     setListError(message);notify(message,true);
   }finally{if(current===request.current)setLoading(false);}
 }
 async function runWrite(fn){
   if(lock.current||loading)throw Error('Aguarde a conclusão da operação anterior.');
   lock.current=true;setSaving(true);
   try{return await fn();}
   catch(e){throw projectError(e);}
   finally{lock.current=false;setSaving(false);}
 }
 async function save(next,action,mergeAddition){
   validateData(next);
   if(!row){
     if(!next.demo)throw Error('Entre na sua conta para salvar projetos reais.');
     const updated=withAudit(next,action,null);
     localStorage.setItem('manny-demo-v1',JSON.stringify(serializeDiary(updated)));setData(updated);return updated;
   }
   return runWrite(async()=>{
     try{
       checkUser();
       let saved;
       try{saved=await writeProject(cloud,user,row,next,action);}
       catch(err){
         if(!mergeAddition||!(err instanceof ProjectConflict))throw err;
         checkUser();
         const latest=await readProject(cloud,user,row.id);
         const merged=mergeAddition(latest.data);
         checkUser();
         saved=merged===latest.data?latest:await writeProject(cloud,user,latest,merged,action);
       }
       checkUser();setRow(saved);setProjects(items=>mergeProject(items,saved));setData(saved.data);
       setSaveError('');return saved.data;
     }catch(err){
       if(currentUser.current===user?.id)setSaveError(projectError(err).message);
       throw err;
     }
   });
 }
 async function manualSave(){
   if(!row||dialog)return;
   if(pendingField){notify('Use o botão de salvar na edição aberta.',true);return;}
   if(pendingVdc){notify('Use o botão de salvar na edição aberta no Manny VDC.',true);return;}
   if(hasDrafts){
     document.getElementById(pendingDates?'save-area-dates':'save-area-prices')?.click();
     return;
   }
   try{await save(data,'Gravação manual da obra');notify('Empreendimento e projetos salvos na nuvem.');}
   catch(err){notify(err.message,true);}
 }
 async function insertProject(id,values,batch,copy){
   return runWrite(async()=>{
     checkUser();
     const info=projectIdentity(values.name,values.location);
     const base=batch?await uploadPreview(cloud,user,id,batch):copy||emptyProject(info.name);
     checkUser();
     const saved=await createProject(cloud,user,id,{...base,...info},batch?'Empreendimento criado com '+batch.steps.length+' arquivo(s)':copy?'Cópia de gestão importada':'Empreendimento criado');
     selectRow(saved);go(batch?'map':'projects');

     notify(copy?'Cópia da gestão restaurada. Os desenhos e anexos permanecem na obra de origem.':batch?'Empreendimento e desenhos salvos na nuvem.':'Empreendimento salvo na nuvem.');
   });
 }
 async function editProject(values){
   if(dialog.edit){
     await save({...data,...projectIdentity(values.name,values.location)},'Cadastro do empreendimento atualizado');
     setDialog(null);notify('Empreendimento atualizado.');return;
   }
   await insertProject(dialog.id,values,dialog.batch);
 }
 async function moveToTrash(detachSections){
   const {file,project,restore}=dialog;
   if(file){
     const next=restore?restoreFile(data,file.id):trashFile(data,file.id,{detachSections});
     await save(next,(restore?'Projeto restaurado · ':'Projeto enviado à lixeira · ')+file.name);
     setDialog(null);notify(restore?'Projeto restaurado na obra.':'Projeto movido para a lixeira.');return;
   }
   await runWrite(async()=>{
     checkUser();
     const result=await moveProject(cloud,user,project,restore);
     checkUser();
     const updated=mergeProject(projects,result);
     setProjects(updated);setDialog(null);
     if(restore){selectRow(result);go('projects');}
     else if(row?.id===project.id){
       remember(user.id,null);openDemo();go('directory');
       const next=lastProject(updated,user.id);
       if(next){
         try{const actual=await readProject(cloud,user,next.id);selectRow(actual);}
         catch(error){setListError(projectError(error).message);}
       }
     }
     notify(restore?'Empreendimento restaurado.':'Empreendimento movido para a lixeira.');
   });
 }
 const areas=useMemo(()=>areaRows(data),[data]);
 const field=fieldSelection(areas,selected,fieldFile);
 const services=useMemo(()=>areas.flatMap(a=>a.services),[areas]);
 // A presentation-only view. All writes and backups use the complete project.
 const active=useMemo(()=>({...data,sections:activeSections(data)}),[data]);
 const labels=useMemo(()=>mapLabels(data),[data]);
 const shown=discipline==='Todas'?services:services.filter(s=>s.discipline===discipline);
 const filtered=scope==='Todos'?shown:shown.filter(s=>s.id===scope||'street:'+s.street===scope||'area:'+(s.areaId||s.id)===scope);const t=['resources','costs'].includes(view)?totals(data,filtered):null,s=services.find(s=>s.id===selected);
 function openRecord(type,id=selected){
   const service=services.find(item=>item.id===id);
   const area=!service&&areas.find(a=>a.id===id);
   if(type==='entry'&&!services.length)return setDialog({type:'standalone'});
   if(type!=='entry'&&area&&!area.services.length)return setDialog({type:'addService',id:area.id});
   const sectionId=service?.id||area?.services[0]?.id||services[0]?.id;
   if(sectionId)return setDialog({type,sectionId});
   go(areas.length?'sections':'define');
   notify(areas.length?'Adicione um serviço ao trecho antes de lançar.':'Defina um trecho e adicione o serviço a executar.');
 }
 const newEntry=()=>openRecord('entry');
 function openCreateProject(batch){
   if(keepDrafts())return;
   const draft={type:'project',id:uid(),batch:batch?.steps?batch:null};
   if(user)setDialog(draft);
   else{intent.current=draft;setDialog({type:'auth'});}
 }
 function go(v,refresh=true){setSourceRequest(null);setGeoFocus(null);if(refresh&&v==='directory'&&user&&!lock.current)loadProjects();focus(null);filterPlan('Todos');openDay(undefined);setDrawRequest(0);setView(v);setMenu(false);setScope('Todos');setDiscipline('Todas');setDiarySection(null);setDiaryFilter('Todos');if(v==='order'&&!['map','sheets','model','vision'].includes(view))setWorkDay(today());window.scrollTo(0,0);}
 function onAction({type,id,pointTarget,navTarget,networkPreview,resetField,fileId,otherFileId,tab,recordTab,sectionId,areaId,predecessorId,commitmentId,demoTest,filter,team,day,discipline:category,objectName,geo,comparison,vision}){
   if(keepDrafts())return;
   if(type==='vdc'){
     go('vdc');setSourceRequest({tab,recordTab,sectionId,areaId,fileId,day});return;
   }
   if(type==='order'){
     go('order');if(day)setWorkDay(day);
     if(sectionId||areaId){
       focus(sectionId||areaId);setSelected(sectionId||areaId);setFieldFile();
       setSourceRequest({sectionId,areaId});
     }
     return;
   }
   if(['map','areaMap','sheets','model','vision'].includes(type)){
     const from=sectionId||areaId||id;
     const target=from||(!resetField&&!fileId?selected:null);
     const source=fileId??(resetField||from?undefined:fieldFile);
     const dest=fieldSelection(areas,target,source);
     const service=dest.sectionId||dest.areaId||null;
     go(type==='areaMap'?'map':type);setSelected(service);setFieldFile(source);focus(service);
     setSourceRequest({fileId:dest.fileId,sectionId:dest.sectionId,areaId:dest.areaId,navTarget,pointTarget,networkPreview,demoTest:!!data.demo&&demoTest});return;
   }
   if(type==='clashes'||type==='timeline'){go(type);setSourceRequest({fileId,otherFileId,areaId,sectionId,day,discipline:category});return;}
   if(type==='takeoffFile'){go('define');setSourceRequest({fileId,discipline:category});return;}
   if(type==='geoMap'){go('map');setSelected(null);setFieldFile();setGeoFocus({geo,project:row?.id,key:uid()});return;}
   if(type==='occurrence')return setDialog({type,geo,areaId,comparison,vision});
   if(['standalone','attach','reject'].includes(type))return setDialog({type,id,geo});
   if(type==='areaSaved'){
     setSelected(sectionId||id);setFieldFile();return;
   }
   if(type==='define')return go('define');
   if(type==='renameArea'||type==='addService')return setDialog({type,id});
   const section=services.find(s=>s.id===(sectionId||id));
   if(type==='rename'&&section?.areaId)return setDialog({type:'renameArea',id:section.areaId});
   if(section){setSelected(section.id);setFieldFile();}
   if(type==='renameCad')return setDialog({type,id,objectName});
   if(section&&['rename','goal'].includes(type))return setDialog({type,sectionId:section.id,suggestedStreet:labels.get(section.id)?.suggestion?.name});
   if(type==='trace')return section&&!section.areaId&&!section.takeoff?setDialog({type,id:section.id}):undefined;
   if(type==='import')return chooseCadFile();
   if(type==='section')return section?setDialog({type,id:section.id}):go('define');
   if(type==='entry')return section?setDialog({type,sectionId:section.id,team,geo}):newEntry();
   if(type==='resource'){
     const res=id&&data.resources.find(r=>r.id===id);
     if(res)return setDialog({type,id:res.id,sectionId:res.sectionId});
     go('resources');if(section)setScope(section.id);return;
   }
   go(type);
   if(type==='costs'&&section)setScope(section.id);
   if(category)setDiscipline(category);
   if(type==='schedule'){
     if(filter)filterPlan(filter);openDay(day);
     if(predecessorId&&sectionId)setSourceRequest({sectionId,predecessorId,commitmentId});
   }
   if(['schedule','takeoff','budget','map','sections'].includes(type))focus(areaId||id||sectionId||null);
   if(type==='diary'){setDiaryFilter(filter||'Todos');setDiarySection(sectionId||null);}
 }
 const onSave=async(next,action)=>{await save(next,action);notify('Alterações salvas.');};
 const viewProps={data,onSave,onAction,focusId};
 const diaryId=useMemo(()=>['standalone','entry'].includes(dialog?.type)?uid():null,[dialog]);
 const attachmentContext={client:cloud,owner:user?.id,project:row?.id};
 async function saveDiary(form,drafts=[],geo){
   const attach=dialog.type==='attach';
   let next=attach?data:validateData(addEntry(data,form,diaryId,geo));
   let files=[];
   const entry=attach?data.entries.find(e=>e.id===dialog.id):next.entries[0];
   if(!entry)throw Error('Reabra o diário e selecione a execução.');
   if(attach||drafts.length){
     checkUser();
     files=await uploadDiaryFiles(attachmentContext,drafts,entry.attachments);
     checkUser();
     next=attachToEntry(next,entry.id,files);
   }
   const activity=entry.kind==='standalone'?entry.activity:serviceLabel(data.sections.find(s=>s.id===entry.sectionId));
   await save(next,(attach?'Anexos adicionados':entry.kind==='standalone'?'Execução avulsa registrada':'Execução registrada')+' · '+activity+
     (drafts.length?' · '+drafts.length+' anexo(s)':''),
     current=>mergeDiaryAddition(current,data,attach?entry:next.entries[0],files,attach));
   if(!attach){setDiarySection(null);setDiaryFilter('Todos');}
   setDialog(null);
   notify(attach?'Anexos salvos no diário.':'Execução salva no diário. Aguarda conferência.');
 }
 async function submit(f){let next=data;const kind=dialog.type;
 if(kind==='section'){if(!dialog.id&&!dialog.points?.length)throw Error('Selecione os objetos do projeto ou desenhe o trecho na planta.');if(f.needsQuantityReview)throw Error('Confira a quantidade e a unidade antes de salvar este trecho.');const item={...f,id:dialog.id||uid(),target:numeric(f.target,'Quantidade prevista',true),points:dialog.points||f.points||[]};const old=data.sections.find(s=>s.id===item.id);
 if(!old||old.name!==item.name)item.customName=true;
 if(old?.takeoff&&(old.target!==item.target||old.unit!==item.unit))throw Error('Esta meta está vinculada ao projeto. Confira os objetos em Quantitativos.');
 if(old&&item.unit!==old.unit&&(data.entries.some(e=>e.sectionId===old.id)||data.schedule?.some(r=>r.sectionId===old.id)))throw Error('Preserve a unidade de serviços com medições ou compromissos no planejamento.');
 if(old&&item.target!==old.target){
   const rows=(data.schedule||[]).filter(r=>r.sectionId===old.id&&r.end>=today());
   const m=sectionMetrics(data,old);
   const reserved=rows.reduce((n,r)=>n+Math.max(0,r.quantity-data.entries.filter(e=>e.sectionId===old.id&&e.state!=='rejected'&&e.date>=r.start&&e.date<=r.end).reduce((a,e)=>a+e.quantity,0)),0);
   if(item.target+1e-7<m.reported+reserved)throw Error('A quantidade não cobre o que foi informado e reservado no planejamento. Confira os compromissos do trecho.');
 }
 if(item.points.length)item.points=cleanLine(item.points);if(item.target<sectionMetrics(data,item).reported)throw Error('A quantidade prevista não pode ser menor que a execução já informada.');next={...data,sections:dialog.id?data.sections.map(s=>s.id===dialog.id?item:s):[...data.sections,item]};await save(next,`Trecho ${item.name} ${dialog.id?'atualizado':'criado'}`);setSelected(item.id);}
 if(kind==='resource'){const item={...f,id:dialog.id||uid(),quantity:numeric(f.quantity,'Quantidade'),price:numeric(f.price,'Preço'),used:numeric(f.used,'Utilizado'),stock:numeric(f.stock,'Estoque')};next={...data,resources:dialog.id?data.resources.map(r=>r.id===dialog.id?item:r):[...data.resources,item]};await save(next,`Recurso ${item.name} ${dialog.id?'atualizado':'adicionado'}`);}
 if(kind==='expense'){const item={...f,id:uid(),amount:numeric(f.amount,'Valor',true)};if(item.date>today())throw Error('Uma despesa incorrida não pode ter data futura.');await save({...data,expenses:[item,...data.expenses]},`Despesa registrada: ${f.description}`);}
 setDialog(null);notify('Registro salvo com sucesso.');}
 async function review(id,state){const e=data.entries.find(e=>e.id===id);if(!e||e.state!=='pending'||saving)return;try{await save({...data,entries:data.entries.map(e=>e.id===id?{...e,state,reviewedAt:new Date().toISOString(),reviewer:user?.email||'Demonstração'}:e)},`Execução ${e.activity||id} ${state==='approved'?'aprovada':'rejeitada'}`);notify('Conferência registrada.');}catch(e){notify(e.message,true);}}
 function exportReport(){const rows=[['Trecho','Rua','Disciplina','Etapa','Unidade','Previsto','Informado','Aprovado','Orçamento','Incorrido','Pago','A pagar','Para concluir','Previsão final'],...filtered.map(s=>{const m=sectionMetrics(data,s);return [s.name,s.street,s.discipline,s.service||'',s.unit,s.target,m.reported,m.approved,m.budget,m.actual,m.paid,m.payable,m.remaining,m.forecast];})];download('manny-obras-relatorio.csv','\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n'),'text/csv;charset=utf-8');notify('Relatório exportado.');}
 function chooseCadFile(value){cadDiscipline.current=typeof value==='string'?value:'';cadRef.current.click();}
 function readCadFiles(files,discipline=''){setDialog({type:'cad-batch',files,discipline});}
 async function saveCadBatch({next,steps,takeoffFile}){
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
  setSelected(null);setDialog(null);
  if(takeoffFile){onAction(takeoffFile);notify('Projeto salvo. Marque os objetos do trecho.');return;}
  go('map');
  notify('Planta atualizada. Use “Definir trecho na planta” para selecionar os objetos.');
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
  assertNotTrashed(data,inspection.sha256);
  if(data.files.some(f=>f.cadImport?.sha256===inspection.sha256||f.nativeSource?.sha256===inspection.sha256))throw Error('O original já está salvo na obra.');
  const nativeSource={...nativeSourceMetadata(data.files,file.name,inspection,role),status:'stored'};
  const doc={...newOriginal(file,format,user.id,row.id),date:today(),nativeSource};
  await uploadOriginal(cloud.storage.from('manny-files'),doc,file);
  await save({...data,files:[doc,...data.files]},'Original guardado · '+file.name+' · revisão '+nativeSource.revision);
  go('projects');notify('Original guardado com acesso privado.');
 }
 async function importFile(event,kind){const files=Array.from(event.target.files||[]),file=files[0];event.target.value='';if(!file)return;try{
  if(kind==='cad'){readCadFiles(files,cadDiscipline.current);cadDiscipline.current='';return;}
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
  const d=detachDiaryFiles(validateData(openDiary(JSON.parse(await file.text()))));d.demo=false;d.name=(d.name||'Projeto importado').slice(0,145)+' • importado';delete d.background;
  await insertProject(uid(),d,null,d);
 }catch(e){notify(e.message,true);}}
 const scopeControl=<select aria-label="Filtrar por trecho ou rua" value={scope} onChange={e=>setScope(e.target.value)}>
   <option>Todos</option>
   <optgroup label="Trechos">{areas.filter(a=>a.services.length).map(a=><option key={a.id} value={'area:'+a.id}>{a.code} · {a.name}</option>)}</optgroup>
   <optgroup label="Serviços">{services.map(s=><option key={s.id} value={s.id}>{labels.get(s.id).code} · {serviceLabel(s)}</option>)}</optgroup>
   <optgroup label="Ruas / setores">{[...new Set(services.map(s=>s.street).filter(Boolean))].map(st=><option key={st} value={'street:'+st}>{st}</option>)}</optgroup>
 </select>;

 return <NetworkProvider data={data} key={row?.id||'demo'} project={row?.id||'demo'}><div className="app-shell">
  {view!=='vision'&&<Sidebar {...{data,view,menu,setMenu,user,auth}} go={navigate}/>}
 <div className="main-shell">
   {view!=='vision'&&<Topbar pending={hasDrafts} {...{row,view,openProject,user,saving,auth}} create={openCreateProject} projectList={activeProjects} loading={loading} error={saveError} onSave={manualSave} toggle={()=>setMenu(!menu)}/>}
 <main aria-busy={loading} inert={loading||undefined}>
  {!user&&cloud&&['overview','diary'].includes(view)&&<div className="diary-login">
    <div><strong>Você está na demonstração</strong><span>Entre com a mesma conta no tablet e na web para acessar as obras e os anexos.</span></div>
    <button className="btn primary" onClick={auth}><LogIn size={16}/>Entrar na conta</button>
  </div>}
  {saveError&&row&&<div className="danger-save" role="alert"><span>{saveError}</span><button className="btn secondary" disabled={saving||loading} onClick={()=>openProject(row.id)}>Reabrir versão salva</button></div>}
  {loading&&<div className="project-info" role="status">Carregando empreendimentos…</div>}
  <FlowNav key={view} {...{areas,field,view,onAction}}/>
  {view==='sheets'&&<React.Suspense fallback={<div role="status">Abrindo pranchas…</div>}>
    <Sheets key={(user?.id||'local')+':'+(row?.id||'demo')} data={data} context={attachmentContext} field={field}
      onSave={onSave} author={user?.email||'Equipe local'} onDirty={setPendingField} memory={sheetMemory}/>
  </React.Suspense>}
  {view==='model'&&<React.Suspense fallback={<div role="status">Preparando modelo 3D…</div>}>
    <FieldModel key={[row?.id,field.sectionId,field.areaId,field.fileId].join(':')} {...viewProps} field={field} onDirty={setPendingField}/>
  </React.Suspense>}
  {!['map','model','sheets','vision','order','vdc'].includes(view)&&<Heading data={active} go={navigate} {...{view,exportReport}} register={()=>newEntry()} create={openCreateProject} addSection={()=>go('define')} importDrawings={chooseCadFile}/>}
  {view==='vdc'&&<React.Suspense fallback={<div role="status">Preparando o Manny VDC…</div>}>
    <Vdc key={row?.id||'demo'} {...viewProps} initial={sourceRequest} author={row&&user?.email||'Equipe demo'}
      context={attachmentContext} onDirty={setPendingVdc} revision={row?.revision} projects={activeProjects}
      loadHistory={row&&user?async id=>(await readProject(cloud,user,id)).data:null}/>
  </React.Suspense>}
  {view==='overview'&&data.demo&&<nav className="sample-toolbar" aria-label="Explorar demonstração">
    <button onClick={()=>onAction({type:'vdc',tab:'model'})}><Boxes/>Explorar modelo 3D</button>
    <button onClick={()=>onAction({type:'vision',demoTest:true})}><ScanLine/>Testar realidade aumentada</button>
    <button onClick={()=>navigate('timeline')}><PlayCircle/>Simular cronograma</button>
    <button onClick={()=>navigate('clashes')}><ScanSearch/>Ver interferências</button>
  </nav>}
  {view==='timeline'&&<React.Suspense fallback={<div role="status">Preparando simulação…</div>}>
    <Timeline key={row?.id||'demo'} data={data} onAction={onAction} initial={sourceRequest||undefined}/>
  </React.Suspense>}
  {view==='clashes'&&<React.Suspense fallback={<div role="status">Preparando projetos…</div>}>
    <ProjectClashes key={row?.id||'demo'} data={data} onAction={onAction} initial={sourceRequest||undefined}/>
  </React.Suspense>}
  {view==='vision'&&<React.Suspense fallback={<div role="status">Abrindo Manny Vision…</div>}>
    <Vision initial={sourceRequest||{}} demoTest={!!data.demo&&!!sourceRequest?.demoTest} initialFile={sourceRequest?.fileId} key={(row?.id||'demo')+':'+(sourceRequest?.pointTarget?.key||'')} {...{data,onSave,onAction}} context={attachmentContext} dialogOpen={!!dialog}/>
  </React.Suspense>}
  {(view==='directory'||view==='sheets'&&!row)&&user?.id&&<React.Suspense fallback={null}>
    <OfflineCopies key={user.id} owner={user.id} auto={!!listError}/>
  </React.Suspense>}
  {view==='directory'&&<Projects projects={projects} activeId={row?.id} user={user} busy={loading||saving}
    onOpen={(id,destination='projects')=>openProject(id,destination)} onCreate={openCreateProject} onLogin={auth}
    onTrash={project=>setDialog({type:'trash',project})} onRestore={project=>setDialog({type:'trash',project,restore:true})}
    onReload={()=>loadProjects()} error={listError}/>}
  {view==='overview'&&<Operations key={row?.id||'demo'} data={active} {...{onAction,background}}/>}
  {view==='schedule'&&<React.Suspense fallback={<div className="project-info" role="status">Abrindo o cronograma…</div>}>
    <Schedule dependency={sourceRequest} onDatesPending={setPendingDates} key={row?.id||'demo'} {...viewProps} initialFilter={scheduleFilter} initialDay={scheduleDay}/>
  </React.Suspense>}
  {(view==='takeoff'||view==='define')&&<React.Suspense fallback={<div className="project-info" role="status">Abrindo a seleção de objetos…</div>}>
    <Takeoff sourceRequest={sourceRequest} defining={view==='define'} key={view+'-'+(row?.id||'demo')+'-'+(sourceRequest?.fileId||'')} {...viewProps}/>
  </React.Suspense>}
  {view==='budget'&&<React.Suspense fallback={<div className="project-info" role="status">Calculando estimativas…</div>}>
    <AreaBudget onPricesPending={setPendingPrices} key={row?.id||'demo'} {...viewProps}/>
  </React.Suspense>}
  {isTrial&&['order','projects','map'].includes(view)&&<StreetTrialCard {...{data,onAction}} compact={view==='map'} preview={view==='order'}/>}
  {view==='order'&&!isTrial&&<>
    {trial&&<div className="street-quick"><span><ScanLine size={20}/>{trial.name}</span>
      <button className="btn primary" onClick={()=>openProject(trial.id,'vision')} disabled={loading||saving}>Testar na rua</button></div>}
    <Today data={active} day={workDay} onAction={onAction} login={!user&&cloud?auth:null}/>
    <FieldOrder key={row?.id||'demo'} data={active} date={workDay} sectionId={sourceRequest?.sectionId} areaId={sourceRequest?.areaId} onDateChange={v=>{setSourceRequest(null);setWorkDay(v);}} onAction={onAction}/>
  </>}
  {view==='autodesk'&&<Connection key={user?.id} connection={connection} user={user} login={auth} files={()=>go('projects')}/>}

 {(view==='costs'||view==='resources')&&<div className="metrics"><Metric label="Recursos orçados" value={money(t.budget)} detail="Quantidade prevista × preço" icon={Wallet}/><Metric label="Custo incorrido" value={money(t.actual)} detail="Despesas registradas" icon={Receipt}/><Metric label="Para concluir" value={money(t.remaining)} detail="Saldo dos recursos × preço" icon={Package}/><Metric label="Previsão final" value={money(t.forecast)} detail={t.forecast>t.budget?`${money(t.forecast-t.budget)} acima do orçamento`:'Incorrido + custo para concluir'} icon={TrendingUp} accent/></div>}
 {view==='resources'&&<PlanningAssistant data={active} sections={filtered} onAction={n=>{setSelected(n.sectionId);setDialog(n.dialog);}}/>}

 {view==='map'&&<><details className="mf-options"><summary>Camadas, disciplinas e desenho</summary><div className="road-toolbar"><button className="btn primary" onClick={()=>go('define')}><Shapes size={16}/>Definir trecho na planta</button><button className="btn secondary" onClick={()=>{go('map');setSelected(null);setDrawRequest(v=>v+1);}}><PenLine size={16}/>Desenhar outro trecho</button><button className="text-button" onClick={chooseCadFile}><Upload size={16}/>Importar projetos</button><p className="form-hint">{areas.length} {areas.length===1?'trecho definido':'trechos definidos'} · {services.length} {services.length===1?'serviço':'serviços'}</p></div>
 <div className="toolbar"><div className="chips"><button className={!technical?'active':''} onClick={()=>setTechnical(false)}><Layers size={16}/>Humanizada</button><button className={technical?'active':''} onClick={()=>setTechnical(true)}>Técnica</button></div><select aria-label="Disciplina da planta" value={discipline} onChange={e=>{const filter=e.target.value;setDiscipline(filter);setFieldFile();if(filter!=='Todas'&&s?.discipline!==filter)setSelected(services.find(t=>t.discipline===filter)?.id||null);}}><option value="Todas">Todas as disciplinas</option>{disciplines.map(d=><option key={d}>{d}</option>)}</select><button className="btn secondary" onClick={()=>go('sections')}>Trechos e execução</button></div></details><FieldMap returnPipe={sourceRequest?.navTarget} returnPoint={sourceRequest?.pointTarget} key={(row?.id||'demo')+':'+field.fileId} initialFile={field.fileId} onFileChange={id=>{setFieldFile(id);focus(null);}} context={attachmentContext} onSave={onSave} geoFocus={geoFocus?.project===row?.id?geoFocus:null} {...{data,selected,discipline,technical,background,onAction,drawRequest}} initialFocus={focusId} onDrawingEnd={()=>setDrawRequest(0)} onSelect={setSelected} onDraw={points=>setDialog({type:'section',id:s&&!s.areaId&&!s.points.length&&!s.takeoff?s.id:undefined,points})}/></>}
 {view==='sections'&&<WorkAreas initialDiscipline={discipline} key={row?.id||'demo'} {...viewProps} labels={labels}/>}
 {view==='resources'&&<><div className="toolbar"><div className="scope"><SlidersHorizontal size={17}/>{scopeControl}</div><button className="btn primary" onClick={()=>openRecord('resource',scope==='Todos'?selected:filtered[0]?.id)}><Plus size={16}/>Adicionar recurso</button></div><section className="card"><div className="card-heading"><div><h2>Planejamento de recursos</h2><span>Materiais, equipes, equipamentos e custos indiretos</span></div><Package size={21} className="muted"/></div><div className="table-scroll"><table><thead><tr><th>Recurso / trecho</th><th>Previsto</th><th>Utilizado</th><th>Em estoque</th><th>A comprar¹</th><th>Preço unitário</th><th>Orçamento</th><th/></tr></thead><tbody>{data.resources.filter(r=>filtered.some(s=>s.id===r.sectionId)).map(r=><tr key={r.id}><td><b>{r.name}</b><small>{serviceLabel(data.sections.find(s=>s.id===r.sectionId))} • {r.category}</small><small>{r.stage&&`${r.stage} • `}{r.source}</small></td><td>{num(r.quantity)} {r.unit}</td><td>{num(r.used)} {r.unit}</td><td>{r.category==='Material'?`${num(r.stock)} ${r.unit}`:'—'}</td><td>{r.category==='Material'?<span className={r.quantity-r.used-r.stock>0?'text-amber':''}>{num(Math.max(0,r.quantity-r.used-r.stock))} {r.unit}</span>:'—'}</td><td>{exactMoney(r.price)}</td><td className="strong">{exactMoney(r.quantity*r.price)}</td><td><button className="icon-button" aria-label={`Editar recurso ${r.name}`} onClick={()=>setDialog({type:'resource',id:r.id})}><PenLine size={16}/></button></td></tr>)}</tbody></table>{!data.resources.filter(r=>filtered.some(s=>s.id===r.sectionId)).length&&<Empty title="Recursos ainda não planejados" body="Adicione materiais, equipes e equipamentos para estimar os custos."/>}</div><div className="card-footnote">¹ A comprar = previsto − utilizado − estoque reservado, limitado a zero. Recursos compartilhados devem ser rateados por trecho.</div></section></>}
 {view==='costs'&&<><div className="toolbar"><div className="scope"><SlidersHorizontal size={17}/>{scopeControl}</div><button className="btn primary" onClick={()=>openRecord('expense',scope==='Todos'?selected:filtered[0]?.id)}><Plus size={16}/>Registrar despesa</button></div><div className="cost-summary"><div><span>Já pago</span><strong>{money(t.paid)}</strong></div><div><span>Incorrido, ainda a pagar</span><strong>{money(t.payable)}</strong></div><div><span>Variação prevista</span><strong>{money(t.forecast-t.budget)}</strong><small>Previsão final − orçamento atual</small></div></div><section className="card"><div className="card-heading"><div><h2>Despesas por trecho</h2><span>O custo é reconhecido uma vez; o pagamento é acompanhado separadamente.</span></div></div><div className="table-scroll"><table><thead><tr><th>Descrição / trecho</th><th>Fornecedor</th><th>Data</th><th>Valor</th><th>Pagamento</th><th/></tr></thead><tbody>{data.expenses.filter(e=>filtered.some(s=>s.id===e.sectionId)).map(e=><tr key={e.id}><td><b>{e.description}</b><small>{serviceLabel(data.sections.find(s=>s.id===e.sectionId))}</small></td><td>{e.supplier||'—'}</td><td>{e.date.split('-').reverse().join('/')}</td><td className="strong">{exactMoney(e.amount)}</td><td><span className={`badge ${e.paid?'green':'amber'}`}>{e.paid?'Pago':'A pagar'}</span></td><td><button className="text-button" disabled={saving} onClick={async()=>{try{await save({...data,expenses:data.expenses.map(x=>x.id===e.id?{...x,paid:!x.paid}:x)},`Pagamento ${e.paid?'reaberto':'confirmado'}: ${e.description}`);notify('Pagamento atualizado.');}catch(e){notify(e.message,true);}}}>{e.paid?'Reabrir':'Marcar pago'}</button></td></tr>)}</tbody></table>{!data.expenses.filter(e=>filtered.some(s=>s.id===e.sectionId)).length&&<Empty title="Nenhuma despesa neste filtro" body="Registre os custos de serviços executados e materiais consumidos."/>}</div></section><section className="card methodology"><ShieldCheck size={22}/><div><h3>Estimativa com origem clara</h3><p>Esta previsão considera os recursos planejados. Consulte Orçamento para estimar pelos quantitativos. O custo para concluir soma as quantidades ainda não utilizadas × os preços cadastrados, incluindo reservas. Atualize o consumo de recursos junto com a execução para que a previsão permaneça coerente.</p></div></section></>}
 {view==='diary'&&<React.Suspense fallback={<div className="project-info" role="status">Abrindo diário…</div>}>
   <OccurrenceList {...{data,onSave,onAction}} context={attachmentContext}/>
   <Diary key={(row?.id||'demo')+'-'+data.entries.length} data={active}
     {...{onAction,attachmentContext,diarySection,setDiarySection,diaryFilter,setDiaryFilter,saving,review}}/>
 </React.Suspense>}
 {view==='projects'&&<ProjectHub onAction={onAction} key={row?.id||'demo'} data={data} connection={connection} canEdit={!!row&&!!user}
   row={row} busy={saving||loading} onSave={manualSave} onEdit={()=>setDialog({type:'project',edit:true})}
   onDirectory={()=>go('directory')} onTrash={()=>setDialog({type:'trash',project:row})}
   onFile={(file,restore=false)=>setDialog({type:'trash',file,restore})}
   openSetup={()=>go('autodesk')} choose={chooseCadFile} store={()=>chooseNativeFile('complementary')}
   backup={()=>{download('manny-obras-gestao.json',JSON.stringify(serializeDiary(detachDiaryFiles(data)),null,2));notify('Gestão exportada. Os arquivos e anexos originais permanecem na obra.');}}
   restore={()=>backupRef.current.click()} guide={()=>setDialog({type:'cad-guide'})}
   read={doc=>useOriginal(doc,true)} download={doc=>useOriginal(doc)} aps={file=>setDialog({type:'aps',file})}
   define={()=>go('define')} openMap={()=>go('map')} measure={()=>go('takeoff')}/>}
 <footer className="app-footer"><span><img alt="" src="/icon.svg" width="21" height="21"/>Manny Obras <i/> Évora Urbanismo</span><span>{data.demo?'Dados ilustrativos · Salvos neste navegador':'Gestão de obras'} · 5.7.0</span></footer>
 </main></div>
 {view!=='vision'&&<FieldNav view={view} go={navigate} menu={()=>setMenu(true)}/>}
 <input type="file" ref={cadRef} className="hidden" multiple accept=".dwg,.xml,.landxml,.dxf" onChange={e=>importFile(e,'cad')}/>
 <React.Suspense fallback={<Modal title="Abrindo projetos" onClose={()=>setDialog(null)}><Loader2 className="spin"/></Modal>}>
 {dialog?.type==='occurrence'&&<OccurrenceDialog {...{data,dialog,onSave}} context={attachmentContext} onClose={()=>!saving&&setDialog(null)}/>}
 {['standalone','entry','attach'].includes(dialog?.type)&&<DiaryDialog data={active} dialog={dialog} attachmentContext={attachmentContext}
   onSubmit={saveDiary} onClose={()=>!saving&&setDialog(null)}/>}
 {dialog?.type==='aps'&&row&&<ApsDialog file={dialog.file} data={data} onSetup={()=>{setDialog(null);go('autodesk');}} projectId={row.id} onClose={()=>setDialog(null)}/>}
 {dialog?.type==='cad-guide'&&<ImportGuide onClose={()=>setDialog(null)} onChoose={()=>{setDialog(null);chooseCadFile();}} onExample={openCadExample}/>}
 {dialog?.type==='cad-batch'&&<CadBatch discipline={dialog.discipline} files={dialog.files} data={data} owner={user?.id} project={row?.id} onSave={saveCadBatch} onClose={()=>!saving&&setDialog(null)} onCreateProject={openCreateProject}/>}
 </React.Suspense>
 <input type="file" ref={uploadRef} className="hidden" accept={uploadRole.current==='roads'?'.dwg':NATIVE_ACCEPT} onChange={e=>importFile(e,'source')}/><input type="file" ref={backupRef} className="hidden" accept=".json" onChange={e=>importFile(e,'backup')}/>
 {dialog?.type==='autodesk'&&<AutodeskInfo hasProject={!!row} onClose={()=>setDialog(null)} onUpload={()=>{setDialog(null);if(row)chooseNativeFile('roads');else openCreateProject();}}/>}
 {dialog?.type==='native-file'&&<NativeFileForm file={dialog.file} drawings={dialog.drawings} initialRole={dialog.role} onSave={saveNativeFile} onClose={()=>setDialog(null)}/>}
 {dialog?.type==='auth'&&<Auth close={()=>{intent.current=null;setDialog(null);}} signedIn={()=>setDialog(d=>d?.type==='auth'?null:d)} user={user} onSignedOut={openDemo}/>}
 {dialog?.type==='project'&&<ProjectEditor row={dialog.edit?row:null} projects={activeProjects} batch={dialog.batch} onSubmit={editProject} busy={loading||saving} onOpen={id=>openProject(id,'projects')} onClose={()=>setDialog(null)}/>}
 {['renameArea','addService'].includes(dialog?.type)&&<AreaDialog key={dialog.type+dialog.id} {...{data,dialog}} onSave={async(next,action)=>{
    await onSave(next,action);
    if(dialog.type==='addService'){
      const service=next.sections.at(-1);
      setSelected(service.id);
      if(['sections','schedule','budget'].includes(view))focus(service.areaId);
      if(['define','takeoff'].includes(view))focus(service.id);
      if(view==='map')setDiscipline('Todas');
    }
  }} onClose={()=>setDialog(null)}/>}
 {['rename','goal','renameCad'].includes(dialog?.type)&&<SectionAction key={dialog.type+(dialog.sectionId||dialog.id)} {...{data,dialog,onSave,onAction}} onClose={()=>setDialog(null)}/>}
 {dialog?.type==='trash'&&<TrashConfirm data={data} dialog={dialog} onSubmit={moveToTrash} busy={saving||loading} onClose={()=>setDialog(null)}/>}
 {['section','resource','expense'].includes(dialog?.type)&&<Modal title={({section:dialog.id?(data.sections.find(s=>s.id===dialog.id)?.areaId?'Editar serviço':'Editar trecho'):'Novo trecho',resource:dialog.id?'Atualizar recurso':'Adicionar recurso',expense:'Registrar despesa'})[dialog.type]} subtitle="Manny Obras • Évora Urbanismo" onClose={()=>!saving&&setDialog(null)} wide><EditForm key={`${dialog.type}-${dialog.id||'new'}`} type={dialog.type} sections={services} resources={data.resources} initial={dialog.type==='section'?{...(data.sections.find(s=>s.id===dialog.id)||{}),points:dialog.points||data.sections.find(s=>s.id===dialog.id)?.points||[]}:dialog.type==='resource'?{sectionId:dialog.sectionId||selected,...(data.resources.find(r=>r.id===dialog.id)||{})}:{sectionId:dialog.sectionId||selected,team:dialog.team}} onSubmit={submit} onClose={()=>setDialog(null)}/></Modal>}
 {dialog?.type==='reject'&&<Modal title="Rejeitar execução?" subtitle="O registro permanecerá no histórico e ficará fora dos totais de execução." onClose={()=>setDialog(null)}><div className="modal-actions"><button className="btn secondary" onClick={()=>setDialog(null)}>Voltar</button><button className="btn danger" disabled={saving} onClick={async()=>{await review(dialog.id,'rejected');setDialog(null);}}>Confirmar rejeição</button></div></Modal>}

 {dialog?.type==='trace'&&data.sections.find(x=>x.id===dialog.id)&&<GeometryEditor data={data} section={data.sections.find(x=>x.id===dialog.id)} background={background} onSave={async(next,action)=>{await save(next,action);notify('Traçado salvo. Medições, recursos e custos preservados.');}} onClose={()=>setDialog(null)}/>}
 {toast&&<div role="status" className={`toast ${toast.error?'error':''}`}>{toast.error?<AlertTriangle size={19}/>:<CheckCircle2 size={19}/>}<span>{toast.message}</span><button aria-label="Fechar aviso" onClick={()=>setToast(null)}><X size={16}/></button></div>}
 </div></NetworkProvider>;
}
createRoot(document.getElementById('root')).render(<App/>);
