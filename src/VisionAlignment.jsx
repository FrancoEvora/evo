import React from 'react';
import {Check,MapPin,Pause,RotateCcw,Trash2,ArrowDown,ArrowUp,ArrowLeft,ArrowRight,Video} from 'lucide-react';
import {num} from './model.js';

const arrows=[[ArrowLeft,-1,0,'esquerda'],[ArrowUp,0,-1,'cima'],[ArrowDown,0,1,'baixo'],[ArrowRight,1,0,'direita']];

export default function VisionAlignment({controls,pairs,change,frame,live,freeze,catalog,fit,error,active,choose,apply,canTrack}){
  const current=pairs.find(p=>p.id===active);
  const count=pairs.filter(p=>!p.check).length;
  function patch(pair,delta){
    change(pairs.map(p=>p.id===pair.id?{...p,...delta}:p));
  }
  if(!controls.length)return <div className="mv-stack">
    <strong>Calibração por marcos é opcional</strong>
    <p>Use esta opção apenas no local, com a câmera parada. Associe quatro pontos conhecidos da planta aos mesmos pontos visíveis no terreno.</p>
    <p>Ainda não há marcos cadastrados. Para percorrer o projeto à distância, use a simulação do guia.</p>
    <button type="button" className="mv-action" onClick={catalog}><MapPin/>Cadastrar pontos de controle</button>
  </div>;
  return <>
    <div className="mv-step"><b>1</b><span>Use marcos visíveis e distribuídos no mesmo plano do terreno. Mantenha o tablet na mesma posição.</span></div>
    <button type="button" className="mv-action" onClick={catalog}><MapPin/>Pontos de controle · {controls.length}</button>
    {!frame?<div className="mv-stack">
      <p>Abra uma foto ou pare a imagem da câmera para associar cada marco ao local correspondente.</p>
      {live&&<button className="mv-action primary" onClick={freeze}><Pause/>Congelar imagem</button>}
    </div>:<>
      <div className="mv-step"><b>2</b><span>Selecione o marco e toque na imagem. Use quatro para o ajuste e, se possível, um quinto para conferir.</span></div>
      <label>Marco na imagem
        <select value={active||''} onChange={e=>choose(e.target.value)}>
          <option value="">Escolha o marco</option>
          {controls.map(p=><option key={p.id} value={p.id}>{pairs.some(q=>q.id===p.id)?'✓ ':''}{p.name}</option>)}
        </select>
      </label>
      {current&&<div className="mv-fine">
        <small>Ajustar {current.name} por pixel</small>
        <div>{arrows.map(([Icon,dx,dy,label])=><button key={label} className="mv-icon" aria-label={'Mover para '+label}
          onClick={()=>patch(current,{x:Math.max(0,Math.min(frame.width,current.x+dx)),y:Math.max(0,Math.min(frame.height,current.y+dy))})}><Icon/></button>)}</div>
      </div>}
      <strong>{count} {count===1?'controle':'controles'} de ajuste · {pairs.length-count} de verificação</strong>
      {pairs.length>0&&<div className="mv-marks">
        {pairs.map((p,i)=>{
          const residual=fit?.residuals[i];
          return <div key={p.id} className={p.id===active?'chosen':''}>
            <button className="mv-name" onClick={()=>choose(p.id)}>{i+1} · {p.name}
              <small>{residual?num(residual.px)+' px · '+num(residual.meters)+' m':'Reposicionar'}</small>
            </button>
            <button className="mv-type" aria-label={'Usar '+p.name+' para '+(p.check?'ajuste':'verificação')} aria-pressed={p.check}
              onClick={()=>patch(p,{check:!p.check})}>{p.check?'Verificação':'Ajuste'}</button>
            <button className="mv-icon" aria-label={'Retirar '+p.name} onClick={()=>{change(pairs.filter(q=>q.id!==p.id));choose(p.id);}}><Trash2/></button>
          </div>;
        })}
        <small>Toque em Ajuste ou Verificação para trocar a função de um marco. A verificação fica fora do cálculo.</small>
      </div>}
      {error&&<div role="alert" className="mv-warn">{error}</div>}
      {fit&&<>
        <div className="mv-quality">
          <small>Erro médio quadrático do ajuste</small>
          <strong>{num(fit.rmsPx)} px · {num(fit.rmsMeters)} m</strong>
          <span>Verificação independente · {fit.checkMeters===null?'ausente':num(fit.checkMeters)+' m'}</span>
        </div>
        {fit.warnings.map(w=><p className="mv-warn" key={w}>{w}</p>)}
        <button className="mv-action primary" onClick={()=>apply(false)}><Check/>Aplicar ao quadro</button>
        {canTrack&&<button className="mv-action" onClick={()=>apply(true)}><Video/>Ao vivo no mesmo ponto</button>}
        {live&&!canTrack&&<small>Giro indisponível nesta imagem. Confira a orientação ou recongele a câmera.</small>}
        <p>O ajuste vale para este enquadramento. Ao vivo, apenas gire o tablet sem deslocar a câmera. Se mudar de posição, refaça o ajuste.</p>
      </>}
      {live&&<button className="mv-action" onClick={freeze}><RotateCcw/>Congelar outro quadro</button>}
    </>}
  </>;
}
