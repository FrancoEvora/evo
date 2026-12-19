import React from 'react';
import {Boxes,PlayCircle,ScanSearch,ScanLine,Calculator, LayoutDashboard, CalendarDays, PanelsTopLeft, Map, FileStack, Ruler, HardHat, Package, Wallet, ClipboardList, Building2, ChevronRight, Menu, Cloud, RefreshCw, Save, Loader2, Plus, Download, FileCheck2, Unplug, X} from 'lucide-react';
import {today} from './model.js';
import {dateLabel} from './projectStore.js';

const groups=[
  ['Gestão',[
    ['overview','Painel da obra',LayoutDashboard],
    ['vdc','Manny VDC',Boxes],
    ['directory','Empreendimentos',Building2],
    ['schedule','Planejamento',CalendarDays],
    ['timeline','Simular cronograma',PlayCircle],
    ['order','Ordem do dia',FileCheck2],
    ['diary','Diário de obra',ClipboardList],
  ]],
  ['Engenharia',[
    ['projects','Projetos e arquivos',FileStack],
    ['map','Planta da obra',Map],
    ['clashes','Interferências',ScanSearch],
    ['vision','Manny Vision',ScanLine],
    ['takeoff','Quantitativos',Ruler],
    ['sections','Trechos e execução',HardHat],
  ]],
  ['Controle',[
    ['budget','Orçamento',Calculator],
    ['resources','Recursos',Package],
    ['costs','Custos e despesas',Wallet],
    ['autodesk','Autodesk APS',Unplug]
  ]]
];
const labels=Object.fromEntries(groups.flatMap(([,pages])=>pages.map(([id,name])=>[id,name])));
labels.timeline='Simulação do cronograma';
labels.clashes='Interferências entre projetos';
labels.define='Quantitativos · Definir trecho';
export function Sidebar({data,view,go,menu,setMenu,user,auth}){
 const pending=data.entries.filter(e=>e.state==='pending').length;
 return <>
  <aside className={'sidebar'+(menu?' open':'')} aria-label="Menu principal">
    <div className="identity"><a href="#" className="brand" onClick={e=>{e.preventDefault();go('overview')}} aria-label="Manny Obras">
      <img src="/icon.svg" alt="" width="48" height="48"/>
      <span>Manny<span className="brand-sub">OBRAS</span></span>
    </a><button className="collapse-nav" onClick={()=>setMenu(false)} aria-label="Fechar menu"><X size={20}/></button></div>
    <nav>{groups.map(([title,pages])=><React.Fragment key={title}>
      <div className="nav-heading">{title}</div>
      {pages.map(([id,label,Icon])=><button key={id} className={(view==='define'?'takeoff':view)===id?'active':''} aria-current={(view==='define'?'takeoff':view)===id?'page':undefined} onClick={()=>go(id)}>
        <Icon size={18} strokeWidth={1.75}/>{label}{id==='diary'&&pending>0&&<b className="nav-count">{pending}</b>}
      </button>)}
    </React.Fragment>)}</nav>
    <div className="sidebar-bottom"><button className="account" onClick={auth}>
      <span className="avatar">{user?.email?.slice(0,2).toUpperCase()||'EV'}</span>
      <span>{user?'Minha conta':'Entrar na conta'}<small>{user?.email||'Évora Urbanismo'}</small></span><ChevronRight size={16}/>
    </button></div>
  </aside>
  {menu&&<div className="mobile-backdrop" onClick={()=>setMenu(false)}/>}
 </>;
}
export function Topbar({row,pending,view,projectList,openProject,toggle,auth,user,saving,create,loading,onSave,error}){
 const nameCounts=new globalThis.Map();
 for(const p of projectList)nameCounts.set(p.name,(nameCounts.get(p.name)||0)+1);
 return <header className="topbar">
  <div className="topbar-left">
    <button className="icon-button mobile-menu" aria-label="Abrir menu" onClick={toggle}><Menu size={22}/></button>
    <img className="mobile-symbol" src="/icon.svg" width="34" height="34" alt="Manny Obras"/>
    <span className="breadcrumb"><Building2 size={17}/>Évora Urbanismo<ChevronRight size={15}/></span>
    <select className="project-select" aria-label="Selecionar projeto" value={row?.id||''} onChange={e=>openProject(e.target.value)} disabled={saving||loading}>
      <option value="">Jardins de Évora · Demo</option>
      {projectList.map(p=><option key={p.id} value={p.id}>{p.name}{nameCounts.get(p.name)>1?' · '+p.id.slice(0,8).toUpperCase():''}</option>)}
    </select>
    {!row&&<span className="demo-tag" title="Projeto e dados ilustrativos, salvos neste navegador">Demonstração</span>}
  </div>
  <div className="topbar-right">
    {(saving||row)&&<span className={'save-status'+(error?' failed':'')} aria-live="polite">
      {saving?<><Loader2 size={15} className="spin"/>Salvando…</>:error?'Falha ao salvar':pending?'Alterações sem salvar':<><Cloud size={16}/>Salvo · {dateLabel(row.updated_at)}</>}
    </span>}
    {row&&<button className="icon-button sync-now" title="Atualizar com a última versão salva na nuvem" aria-label="Atualizar obra" disabled={pending||saving||loading} onClick={()=>openProject(row.id,view)}><RefreshCw size={17} className={loading?'spin':''}/></button>}
    {row&&<button className={'save-now'+(error?' bad':'')} aria-label="Salvar obra" disabled={saving||loading} onClick={onSave}><Save size={15}/><span>Salvar</span></button>}
    {!row&&!loading&&!['projects','directory'].includes(view)&&<button className="new-project" onClick={create}><Plus size={16}/>Novo empreendimento</button>}
    <button className="avatar-button" aria-label="Minha conta" onClick={auth}>{user?.email?.slice(0,2).toUpperCase()||'EV'}</button>
  </div>
 </header>;
}
export function Heading({view,go,data,create,register,exportReport,addSection,importDrawings}){
 const date=new Date(today()+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const canLog=view==='overview';
 return <div className="page-heading">
  <div><h1>{labels[view]}</h1>{view==='overview'&&<p className="today-label">{date}</p>}</div>
  <div className="heading-actions">
    {view==='overview'&&!!data.sections.length&&<button className="btn secondary" onClick={()=>go('order')}><FileCheck2 size={16}/>Ordem do dia</button>}
    {view==='overview'&&!data.sections.length&&<><button className="btn secondary" onClick={addSection}><PanelsTopLeft size={16}/>Definir trecho</button><button className="btn primary" onClick={importDrawings}><Plus size={16}/>Importar projetos</button></>}
    {['resources','costs'].includes(view)&&<button className="btn secondary" onClick={()=>go('budget')}><Calculator size={16}/>Orçamento por trecho</button>}
    {['resources','costs','sections'].includes(view)&&<button className="btn secondary" onClick={exportReport}><Download size={16}/>Exportar custos</button>}
    {['directory','projects'].includes(view)&&<button className="btn primary" onClick={create}><Plus size={17}/>Novo empreendimento</button>}
    {['schedule','clashes'].includes(view)&&<button className="btn secondary" onClick={()=>go('timeline')}><PlayCircle size={16}/>Simular cronograma</button>}
    {['map','projects','timeline'].includes(view)&&<button className="btn secondary" onClick={()=>go('clashes')}><ScanSearch size={16}/>Interferências</button>}
    {view==='timeline'&&<button className="btn secondary" onClick={()=>go('schedule')}><CalendarDays size={16}/>Planejamento</button>}
    {['overview','map','budget','timeline','schedule','clashes'].includes(view)&&<button className="btn secondary" onClick={()=>go('vdc')}><Boxes size={16}/>Manny VDC</button>}
    {canLog&&<button className={data.sections.length?'btn primary':'btn secondary'} onClick={register}><Plus size={17}/>{data.sections.length?'Registrar execução':'Execução avulsa'}</button>}
  </div>
 </div>;
}

export function FieldNav({view,go,menu}){
 const shortcuts=[['overview','Painel',LayoutDashboard],['schedule','Planejar',CalendarDays],['order','Hoje',FileCheck2],['map','Planta',Map],['diary','Diário',ClipboardList]];
 return <nav className="field-nav" aria-label="Atalhos de campo">
  {shortcuts.map(([id,title,Icon])=><button key={id} aria-current={(view==='define'?'takeoff':view)===id?'page':undefined} onClick={()=>go(id)}><Icon size={19}/>{title}</button>)}
  <button onClick={menu}><Menu size={19}/>Mais</button>
 </nav>;
}
