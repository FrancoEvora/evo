import React from 'react';
import {flowMarks} from './flowMarks.js';
import {flowSummary} from './hydraulics.js';
import {isPipe,drainLabels} from './drainage.js';

const path=points=>points.map(p=>p.join(',')).join(' ');

export function HydraulicLayer({index,visible,records,draining,highlight,current,inspection,viewport,scale,zoom,pan}){
 const {width,height}=viewport;
 const ox=(600-pan.x)/zoom-width/(2*scale),oy=(400-pan.y)/zoom-height/(2*scale);
 const pixel=([x,y])=>[(x-ox)*scale,(y-oy)*scale];
 const taken=[],objects=[],skipped=new Set(),ends=[];
 const selected=current?.entry.item.id||inspection?.item.id;
 if(draining){
  for(const {x,y,dx,dy,width:w} of drainLabels(records,viewport,pan,zoom,current,highlight)){
   const [u,v]=pixel([x,y]);taken.push([u+dx-w/2-1,v+dy-10,u+dx+w/2+1,v+dy+10]);
  }
 }
 function add(entry,points){
   const id=entry.item.id,hydraulic=index.get(id);
   if(!hydraulic)return;
   const pixels=points.map(pixel);
   if(selected===id&&hydraulic.first==='A'&&hydraulic.last==='B'){
     for(const [label,[x,y]] of [['A',pixels[0]],['B',pixels.at(-1)]]){
       ends.push({label,x,y});taken.push([x-12,y-12,x+12,y+12]);
     }
   }
   const lines=[];
   for(let i=1;i<pixels.length;i++)lines.push([pixels[i-1],pixels[i]]);
   objects.push({item:{id,hydraulic,color:entry.style.color},lines});
 }
 for(const r of records){
   if(!isPipe(r.d))continue;
   for(const i of r.indices)skipped.add(i);
   if(!draining||!highlight||highlight===r.d.kind||current===r)add(r.entry,r.points);
 }
 for(const [i,e] of visible.entries()){
   if(skipped.has(i))continue;
   if(e.item.points.length===1&&e.item.semantic){
     const [x,y]=pixel(e.item.points[0]);if(x>=0&&x<width&&y>=0&&y<height)taken.push([x-6,y-6,x+6,y+6]);
   }else add(e,e.item.points);
 }
 const marks=flowMarks(objects,width,height,1,taken,selected,55);
 return <g className="hydraulic-layer" pointerEvents="none" transform={'translate('+ox+' '+oy+') scale('+1/scale+')'}
   strokeLinejoin="round" strokeLinecap="round" textAnchor="middle" fontSize="11" fontWeight="750">
  {marks.map(({item,shaft,badge},i)=><g key={i} data-flow={item.hydraulic.flow} data-fall={item.hydraulic.fall}>
   <title>{flowSummary(item.hydraulic)}</title>
   {shaft&&<polyline fill="none" points={path(shaft)} stroke="white" strokeWidth="6"/>}
   {shaft&&<polyline fill="none" points={path(shaft)} stroke={item.color} strokeWidth="3"/>}
   {badge&&<>
    <rect x={badge.x-badge.width/2} y={badge.y-10} width={badge.width} height="20" rx="5"
      fill={item.hydraulic.conflict?'#ffefc9':'#fff'} stroke={item.color} strokeWidth=".9"/>
    {badge.fall&&<polyline fill="none" points={path(badge.fall)} stroke="#a24a04" strokeWidth="2.2"/>}
    <text x={badge.tx} y={badge.y+3.8} fill="#12323c">{badge.text}</text>
   </>}
  </g>)}
  {ends.map(({label,x,y})=><g key={label}>
    <circle cx={x} cy={y} r="11" fill="#122f3b" stroke="#fff" strokeWidth="2"/>
    <text x={x} y={y+4} fill="#fff">{label}</text>
  </g>)}
 </g>;
}
