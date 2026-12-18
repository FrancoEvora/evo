import React from 'react';

export default function AreaDrawingFilter({drawings,value,change,disabled=false}){
  if(!drawings.options.length)return null;
  return <select className="area-drawing-filter" aria-label="Filtrar por projeto de origem"
    disabled={disabled} value={value} onChange={e=>change(e.target.value)}>
    <option value="">Todos os projetos de origem</option>
    {drawings.options.map(({id,label})=><option key={id} value={id}>{label}</option>)}
  </select>;
}
