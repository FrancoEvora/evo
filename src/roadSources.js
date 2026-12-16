import {projectRoads} from './roads.js';

export function roadSources(data) {
  const sources=new Map();
  const linked=new Set(data.sections.map(s=>s.roadId));
  for (const road of projectRoads(data)) {
    const src=road.source, id=src?.fileId||'local';
    if(!sources.has(id)) sources.set(id,{id,label:src?.name||'Eixos sem arquivo',roads:[],linked:0,typed:0,length:0});
    const group=sources.get(id);
    group.roads.push(road);
    if(linked.has(road.id))group.linked++;
    if(src?.sourceType==='alignment'||src?.discipline==='viario')group.typed++;
    group.length+=src?.sourceLengthMeters||0;
  }
  // Avoid combining different representations of the same street without review.
  return [...sources.values()].sort((a,b)=>b.linked-a.linked||b.typed-a.typed||b.length-a.length);
}
