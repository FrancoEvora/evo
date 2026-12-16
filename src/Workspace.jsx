import React from 'react';
import {LayoutDashboard, CalendarDays, PanelsTopLeft, Map, FileStack, Ruler, HardHat, Package, Wallet, ClipboardList, Building2, ChevronRight, Menu, Cloud, Loader2, Plus, Download, FileCheck2, Unplug, X} from 'lucide-react';
import {today} from './model.js';

const groups=[
  ['Gestão',[
    ['overview','Painel da obra',LayoutDashboard],
    ['schedule','Planejamento',CalendarDays],
    ['order','Ordem do dia',FileCheck2],
    ['diary','Diário de obra',ClipboardList],
  ]],
  ['Engenharia',[
    ['projects','Projetos e arquivos',FileStack],
    ['map','Planta da obra',Map],
    ['takeoff','Quantitativos',Ruler],
    ['sections','Trechos e execução',HardHat],
  ]],
  ['Controle',[
    ['resources','Recursos',Package],
    ['costs','Custos e despesas',Wallet],
    ['autodesk','Autodesk APS',Unplug]
  ]]
];
const labels=Object.fromEntries(groups.flatMap(([,pages])=>pages.map(([id,name])=>[id,name])));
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
      {pages.map(([id,label,Icon])=><button key={id} className={view===id?'active':''} aria-current={view===id?'page':undefined} onClick={()=>go(id)}>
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
export function Topbar({row,view,projectList,openProject,toggle,auth,user,saving,create}){
 return <header className="topbar">
  <div className="topbar-left">
    <button className="icon-button mobile-menu" aria-label="Abrir menu" onClick={toggle}><Menu size={22}/></button>
    <img className="mobile-symbol" src="/icon.svg" width="34" height="34" alt="Manny Obras"/>
    <span className="breadcrumb"><Building2 size={17}/>Évora Urbanismo<ChevronRight size={15}/></span>
    <select className="project-select" aria-label="Selecionar projeto" value={row?.id||''} onChange={e=>openProject(e.target.value)} disabled={saving}>
      <option value="">Jardins de Évora</option>
      {projectList.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}
    </select>
    {!row&&<span className="demo-tag" title="Projeto e dados ilustrativos, salvos neste navegador">Demonstração</span>}
  </div>
  <div className="topbar-right">
    {(saving||row)&&<span className="save-status">{saving?<><Loader2 size={15} className="spin"/>Salvando…</>:<><Cloud size={16}/>Salvo na nuvem</>}</span>}
    {!row&&view!=='projects'&&<button className="new-project" onClick={create}><Plus size={16}/>Novo projeto</button>}
    <button className="avatar-button" aria-label="Minha conta" onClick={auth}>{user?.email?.slice(0,2).toUpperCase()||'EV'}</button>
  </div>
 </header>;
}
export function Heading({view,go,data,create,register,exportReport,addSection,importDrawings}){
 const date=new Date(today()+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long',year:'numeric'});
 const canLog=['overview','map','sections','diary'].includes(view)&&!!data.sections.length;
 return <div className="page-heading">
  <div><h1>{labels[view]}</h1>{view==='overview'&&<p className="today-label">{date}</p>}</div>
  <div className="heading-actions">
    {view==='overview'&&!!data.sections.length&&<button className="btn secondary" onClick={()=>go('order')}><FileCheck2 size={16}/>Ordem do dia</button>}
    {view==='overview'&&!data.sections.length&&<><button className="btn secondary" onClick={addSection}><PanelsTopLeft size={16}/>Novo trecho</button><button className="btn primary" onClick={importDrawings}><Plus size={16}/>Importar projetos</button></>}
    {['resources','costs','sections'].includes(view)&&<button className="btn secondary" onClick={exportReport}><Download size={16}/>Exportar custos</button>}
    {view==='projects'&&<button className="btn primary" onClick={create}><Plus size={17}/>Novo projeto</button>}
    {canLog&&<button className="btn primary" onClick={register}><Plus size={17}/>Registrar execução</button>}
  </div>
 </div>;
}

export function FieldNav({view,go,menu}){
 const shortcuts=[['overview','Painel',LayoutDashboard],['schedule','Planejar',CalendarDays],['order','Hoje',FileCheck2],['map','Planta',Map]];
 return <nav className="field-nav" aria-label="Atalhos de campo">
  {shortcuts.map(([id,title,Icon])=><button key={id} aria-current={view===id?'page':undefined} onClick={()=>go(id)}><Icon size={19}/>{title}</button>)}
  <button onClick={menu}><Menu size={19}/>Mais</button>
 </nav>;
}
