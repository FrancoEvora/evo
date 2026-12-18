// Spatial proximity alone never saves a dependency or replaces an existing
// one. Create an editable draft and let saveCommitment validate the graph.
export function dependencyDraft(data,request,now){
  const {sectionId,predecessorId,commitmentId}=request||{};
  if(!sectionId||!predecessorId||sectionId===predecessorId)return null;
  const target=data.sections.find(s=>s.id===sectionId);
  const previous=data.sections.find(s=>s.id===predecessorId);
  if(!target||!previous)return null;
  const stored=commitmentId&&data.schedule?.find(r=>r.id===commitmentId&&r.sectionId===sectionId&&r.end>=now);
  if(commitmentId&&!stored)return null;
  const original=stored?.predecessorId;
  return {...(stored||{sectionId,start:now,end:now,responsible:target.responsible||''}),
    predecessorId:original||predecessorId,
    suggestedDependency:{sectionId,predecessorId,original}};
}
