import React,{memo} from 'react';
import {formatTarget} from './sectionMap.js';

export const colors={'Concluído':'#00865c','Em execução':'#ca710d','Previsto':'#4c7192','Bloqueado':'#bf413d','Sem serviço':'#806396'};
const stroke={fill:'none',vectorEffect:'non-scaling-stroke',strokeLinecap:'round',strokeLinejoin:'round'};
const Shape=memo(function Shape({item,active,select,editing,scale}){
 const {id,label,section,shapes,status}=item;
 const color=colors[status];
 const description=section.definitionOnly?[label.code,label.name,status].join(' · '):[label.code,label.name,label.subtitle,status,'Meta '+formatTarget(section)].join(' · ');
 return <g data-hit="section" data-section={id} className={'map-section'+(active?' is-selected':'')} tabIndex={editing?-1:0}
  role="button" aria-pressed={active} aria-label={description}
  onKeyDown={e=>{if(['Enter',' '].includes(e.key)&&!editing){e.preventDefault();select(id);}}}
  onClick={e=>{if(e.detail===0&&!editing)select(id);}}>
  <title>{description}</title>
  {item.paths.map((d,i)=>{
    const {points,area}=shapes[i],point=points.length===1;
    const width=point?7:active?4:2.6;
    return <g key={i}>
      {area&&<path data-interior={id} d={d} fill={color} fillOpacity={active ? .29 : .12}/>}
      <path {...stroke} d={d} stroke="white" strokeWidth={width+(active?3:2)} opacity=".87"/>
      <path {...stroke} d={d} stroke={color}
        strokeWidth={width} strokeDasharray={status==='Previsto'&&!active&&!point?'5 5':undefined} className="section-stroke"/>
      {active&&!area&&!point&&shapes.length===1&&[points[0],points.at(-1)].map(([x,y],j)=>
        <circle key={j} cx={x} cy={y} r={3.8/scale} fill={color} stroke="white" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/>)}
    </g>;
  })}
 </g>;
});

export function sectionPath(shape){
 const {points,area}=shape;
 return 'M'+points.map(p=>p.join(',')).join('L')+(points.length===1?'h0':area?'Z':'');
}

export default function SectionLayer({items,badges,selected,scale,select,editing}){
 return <g className="section-layer" pointerEvents={editing?'none':undefined}>
  {items.map(item=><Shape key={item.id} item={item} active={item.id===selected} scale={item.id===selected?scale:1} select={select} editing={editing}/>)}
  {!editing&&badges.map(({id,w,h,anchor,dx,dy,text,active})=>
    <g key={id} className="section-badge" data-hit="section" data-badge={id} aria-hidden="true"
      transform={'translate('+anchor.x+' '+anchor.y+') scale('+1/scale+')'}>
      <line x2={dx} y2={dy} stroke={active?'#123f42':'#627e8b'} strokeWidth="1.2"/>
      <rect x={dx-w/2} y={dy-h/2} width={w} height={h} rx="5" fill={active?'#123f42':'#ffffff'} stroke={active?'white':'#97aeb8'} strokeWidth="1"/>
      <text x={dx} y={dy+.4} textAnchor="middle" dominantBaseline="central" fill={active?'white':'#264d64'} fontSize={active?12:10.5} fontWeight="700">{text}</text>
    </g>)}
 </g>;
}
