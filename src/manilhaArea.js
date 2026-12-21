import {takeoffChanged,takeoffInventory} from './takeoff.js';
import {manilhaRows,drainage} from './takeoffDrainage.js';

// A service can measure pipes on a different drawing from the saved outline.
// Collect actual CAD links once, without converting a service goal to pieces.
export function areaManilhas(data,area,inventory){
 const selections=[area.selection,...(area.services||[]).map(s=>s.takeoff)].filter(t=>t?.baseUnit==='m');
 if(!selections.length)return [];
 const rows=inventory??takeoffInventory(data).rows;
 const ids=new Set();
 for(const t of selections){
  if(takeoffChanged({takeoff:t,target:t.target,unit:t.unit},rows))continue;
  for(const ref of t.items)ids.add(ref.id);
 }
 const picked=rows.filter(row=>ids.has(row.id));
 const estimates=manilhaRows(picked,data.manilhas);
 return picked.flatMap(row=>{
  const line=estimates.get(row.id);
  if(!line||line.duplicate)return [];
  const d=drainage(row);
  const name=String(data.cadAliases?.[row.id]?.name||d.label||row.item.name||row.id);
  const link=[d.from,d.to].filter(Boolean).join(' → ');
  return [{...line,id:row.id,name:link&&!name.includes(link)?name+' · '+link:name}];
 });
}
