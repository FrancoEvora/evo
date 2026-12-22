import React,{useState} from 'react';
import {ArrowRight,Camera,Building2,Clock3,FolderOpen,LogIn,Plus,RefreshCw,RotateCcw,Search,Trash2} from 'lucide-react';
import './projects.css';

const stamp=new Intl.DateTimeFormat('pt-BR',{
  timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',
  hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'
});
const normalized=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('pt-BR').trim();
const time=value=>Date.parse(value)||0;
const latest=p=>p.deleted_at||p.updated_at||p.created_at;
const format=value=>time(value)?stamp.format(new Date(value)):'Sem data';
const code=p=>p.id.slice(0,8).toUpperCase();
const count=(value,singular,plural)=>value==null||value===''?null:value+' '+(Number(value)===1?singular:plural);

function ProjectRow({row,active,busy,onOpen,onTrash,onRestore}){
  const label=row.name+' · '+code(row);
  const details=[
    row.location,...(Number(row.trial_version)===1?['Redes fictícias']:
      [count(row.file_count,'arquivo','arquivos'),count(row.section_count,'trecho','trechos')])
  ].filter(Boolean).join(' · ');
  return <li className={'pj-item'+(active?' pj-current':'')}>
    <div className="pj-title">
      <span className="pj-symbol"><Building2 size={19}/></span>
      <div>
        <div className="pj-name"><h3>{row.name}</h3>{active&&<span>Em uso</span>}</div>
        <div className="pj-details"><span title={row.id}>{code(row)}</span>{details&&<span>{details}</span>}</div>
      </div>
    </div>
    <div className="pj-date">
      <span>{row.deleted_at?'Excluído em':'Última gravação'}</span>
      <strong>{format(latest(row))}</strong>
    </div>
    <div className="pj-actions">
      {row.deleted_at?<button type="button" className="btn secondary" disabled={busy} aria-label={'Restaurar '+label}
        onClick={()=>onRestore(row)}><RotateCcw size={15}/>Restaurar</button>:<>
        {Number(row.trial_version)===1&&<button type="button" className="btn primary" disabled={busy}
          onClick={()=>onOpen(row.id,'vision')}><Camera size={17}/>Testar na rua</button>}
        <button type="button" className="btn secondary" disabled={busy} aria-label={'Abrir '+label}
          onClick={()=>onOpen(row.id)}>Abrir<ArrowRight size={15}/></button>
        <button type="button" className="pj-remove" disabled={busy} aria-label={'Excluir '+label}
          title="Mover para a lixeira" onClick={()=>onTrash(row)}><Trash2 size={16}/><span>Excluir</span></button>
      </>}
    </div>
  </li>;
}

export default function Projects({projects=[],activeId,user,busy,onOpen,onTrash,onRestore,onCreate,onLogin,onReload,error}){
  const [trash,setTrash]=useState(false);
  const [search,setSearch]=useState('');
  const [order,setOrder]=useState('recent');
  if(!user)return <section className="op-panel pj-empty">
    <Building2 size={30}/><h2>Seus empreendimentos</h2>
    <p>Entre na sua conta para abrir e salvar obras na nuvem. A demonstração usa dados fictícios e fica só neste navegador.</p>
    <button type="button" className="btn primary" onClick={onLogin} disabled={busy}><LogIn size={16}/>Entrar na conta</button>
  </section>;
  const trashCount=projects.filter(p=>p.deleted_at).length;
  const query=normalized(search);
  const rows=projects.filter(p=>Boolean(p.deleted_at)===trash&&
    normalized([p.name,p.location,p.id].join(' ')).includes(query));
  rows.sort((a,b)=>{
    if(order==='name'){
      const compare=a.name.localeCompare(b.name,'pt-BR',{sensitivity:'base',numeric:true});
      if(compare)return compare;
    }
    return time(latest(b))-time(latest(a))||b.id.localeCompare(a.id);
  });
  const goTo=next=>{setTrash(next);setSearch('');};
  return <section className="op-panel pj-library" aria-label="Empreendimentos da conta" aria-busy={busy}>
    <div className="pj-bar">
      <div role="group" aria-label="Exibir empreendimentos" className="pj-switch">
        <button type="button" aria-pressed={!trash} onClick={()=>goTo(false)}><FolderOpen size={16}/>Ativos <b>{projects.length-trashCount}</b></button>
        <button type="button" aria-pressed={trash} onClick={()=>goTo(true)}><Trash2 size={16}/>Lixeira <b>{trashCount}</b></button>
      </div>
      <label className="pj-search"><Search size={16}/>
        <input type="search" aria-label="Buscar empreendimento" placeholder="Nome, cidade ou código" value={search} onChange={e=>setSearch(e.target.value)}/>
      </label>
      <select aria-label="Ordenar empreendimentos" value={order} onChange={e=>setOrder(e.target.value)}>
        <option value="recent">Mais recentes</option><option value="name">Nome de A a Z</option>
      </select>
      <button type="button" disabled={busy} className="pj-reload" title="Atualizar lista" aria-label="Atualizar lista" onClick={()=>onReload()}>
        <RefreshCw size={16} className={busy?'spin':''}/>
      </button>
    </div>
    {error&&<div className="pj-error" role="alert">{error.message||String(error)}</div>}
    {trash&&<p className="pj-info">Ao restaurar o empreendimento, ele volta para a lista de ativos com os arquivos e registros anteriores.</p>}
    {rows.length?<ul className="pj-list">
      {rows.map(row=><ProjectRow key={row.id} row={row} active={!trash&&activeId===row.id} {...{busy,onOpen,onTrash,onRestore}}/>)}
    </ul>:!error&&<div className="pj-empty" role="status">
      {busy?'Carregando empreendimentos…':query?<><Search size={25}/><h3>Nenhum resultado para a busca</h3>
        <button type="button" onClick={()=>setSearch('')} className="btn secondary">Limpar busca</button></>:
        trash?<><Trash2 size={25}/><h3>A lixeira está vazia</h3></>:<>
          <FolderOpen size={28}/><h3>Nenhum empreendimento ativo</h3>
          <p>{trashCount?'Consulte a lixeira para recuperar uma obra ou crie um empreendimento.':'Crie um empreendimento antes de importar os projetos da obra.'}</p>
          <button type="button" className="btn primary" onClick={onCreate}><Plus size={16}/>Novo empreendimento</button>
        </>}
    </div>}
    <div className="pj-foot">
      <span aria-live="polite">{count(rows.length,'empreendimento','empreendimentos')}</span>
      <span><Clock3 size={14}/>Horário de Brasília</span>
    </div>
  </section>;
}
