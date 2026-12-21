import React,{useState} from 'react';
import {FileText,Map,Box,Navigation,CalendarDays,ClipboardCheck,ChevronDown,Plus,Play,LogIn,HardHat,ArrowRight,FolderOpen} from 'lucide-react';
import {parentView} from './Workspace.jsx';
import {serviceLabel} from './serviceLabel.js';
import {today} from './model.js';

const modes=[['sheets','Prancha PDF',FileText],['map','Planta',Map],['model','3D',Box],['vision','Guia AR',Navigation]];
const office={
 schedule:[['schedule','Programar ordens'],['timeline','Simular cronograma'],['vdc','Cenários e caminho crítico']],
 overview:[['overview','Painel'],['budget','Orçamento'],['resources','Recursos'],['costs','Despesas'],['vdc','Manny VDC']]
};
const tools=[['projects','Projetos e arquivos'],['takeoff','Quantitativos'],['sections','Trechos e execução'],['clashes','Interferências'],['autodesk','Autodesk APS']];
export function FlowNav({view,field,areas,onAction}){
 const [open,show]=useState(false);
 const parent=parentView(view);
 if(office[parent])return <nav aria-label="Seções" className="mf-office">{office[parent].map(([type,name])=>
  <button key={type} aria-current={type===view?'page':undefined} onClick={()=>onAction({type})}>{name}</button>)}</nav>;
 if(parent!=='map'||view==='vision')return null;
 const simple=modes.some(([id])=>id===view);
 const {sectionId,areaId,fileId}=field;
 const jump=(type,extras={})=>{show(false);onAction({type,...extras});};
 return <section className="mf-tools">
  <nav aria-label="Visualizar obra" className="mf-tabs">
   {modes.map(([type,title,Icon])=><button key={type} aria-current={type===view?'page':undefined} onClick={()=>jump(type,{sectionId,areaId,fileId})}><Icon/>{title}</button>)}
   <button className="mf-more" aria-expanded={!simple||open} onClick={()=>simple?show(!open):jump('map',{sectionId,areaId,fileId})}>{simple?'Ferramentas':'Voltar à planta'}<ChevronDown/></button>
  </nav>
  {(open||!simple)&&<nav aria-label="Ferramentas da obra" className="mf-office">
   {tools.map(([type,name])=><button key={type} aria-current={(type===view||type==='takeoff'&&view==='define')?'page':undefined}
     onClick={()=>jump(type,type==='sections'?{sectionId,areaId}:{})}>{name}</button>)}
   <button onClick={()=>jump('import')}>Importar CAD</button>
  </nav>}
  {simple&&areas.length>0&&<div className="mf-context">
   <select value={sectionId||areaId} aria-label="Trecho e serviço da obra" onChange={e=>jump(view,{sectionId:e.target.value,resetField:true})}>
    <option value="">Obra inteira · Escolha o trecho e o serviço</option>
    {areas.map(a=>a.services.length?a.services.map(s=><option key={s.id} value={s.id}>{a.code} · {a.name}{serviceLabel(s)!==a.name?' — '+serviceLabel(s):''}</option>):<option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
   </select>
   {areaId&&<button onClick={()=>jump('schedule',{sectionId,areaId})}><CalendarDays/>Planejar</button>}
   {sectionId&&<button onClick={()=>jump('entry',{sectionId})}><ClipboardCheck/>Registrar</button>}
  </div>}
 </section>;
}
export function Today({data,onAction,login,day}){
 const demo=data.demo,empty=!data.sections.length;
 const act=(type,props={})=>onAction({type,...props,resetField:true});
 const formatted=new Date(day+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
 return <div className="mf-start">
  <div className="mf-heading"><div><h1>{day===today()?'Hoje':'Ordem do dia'}</h1><span>{formatted}</span></div>
    <div>{login&&<button onClick={login}><LogIn/>Entrar</button>}
    <button className="btn secondary" onClick={()=>act('standalone')}><Plus/>Execução avulsa</button></div>
  </div>
  <section className="mf-hero">
   <div><h2><HardHat/>Projeto em campo</h2><p>{demo?'Demonstração · Jardins de Évora':'Guia AR automático · Na obra ou em simulação'}</p></div>
   <div className="mf-launch">
    <button onClick={()=>act('sheets')}><FileText/>Prancha PDF</button>
    <button onClick={()=>act('map')}><Map/>Planta</button>
    <button onClick={()=>act('vision',{demoTest:!!demo})}>{demo?<Play/>:<Navigation/>}{demo?'Testar guia AR':'Guia AR'}</button>
   </div>
  </section>
  {empty&&<div className="mf-setup"><strong>Prepare a primeira ordem</strong>
    <button onClick={()=>act('projects')}><FolderOpen/>1. Projetos</button><ArrowRight/>
    <button onClick={()=>act('define')}>2. Definir trechos</button><ArrowRight/>
    <button onClick={()=>act('schedule')}>3. Programar</button>
  </div>}
 </div>;
}
