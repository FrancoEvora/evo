import {serializeDiary,openDiary} from './diary.js';
import {areaCount} from './areaSchema.js';
import {validateData, uid} from './model.js';
import {originalParts,uploadOriginal} from './cadFiles.js';

const table='manny_projects';
const fields='id,owner_id,name,revision,created_at,updated_at';
const projection=fields+',location:data->>location,deleted_at:data->>deletedAt,file_count:data->summary->>files,section_count:data->summary->>sections,trial_version:data->visionTrial->>version';
const gone='A obra não foi encontrada nesta conta. Atualize a lista de empreendimentos.';
const conflict='Existe uma revisão mais recente. Abra o empreendimento novamente antes de salvar. Seus dados não foram sobrescritos.';
export class ProjectConflict extends Error{}
export const dateLabel=date=>date?new Date(date).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}):'';
export const normalizedName=name=>String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().replace(/\s+/g,' ').toLocaleLowerCase('pt-BR');
export function projectIdentity(name,location){
 const clean=String(name||'').trim().replace(/\s+/g,' ');
 if(!clean||clean.length>160)throw Error('Informe um nome de até 160 caracteres.');
 return {name:clean,location:String(location||'').trim()};
}
const storageKey=owner=>'manny-last-project:'+owner;
export function remember(owner,id,storage){
 if(!owner)return;
 try{
   const s=storage||window.localStorage;
   if(id)s.setItem(storageKey(owner),id);else s.removeItem(storageKey(owner));
 }catch{/* A blocked browser preference never invalidates a database write. */}
}
export function lastProject(rows,owner,storage){
 const active=rows.filter(p=>p.owner_id===owner&&!p.deleted_at);
 let last;
 try{last=(storage||window.localStorage).getItem(storageKey(owner));}catch{}
 return active.find(p=>p.id===last)||active[0]||null;
}
export function summary(row){
 const {data,...rest}=row;
 return {...rest,location:data.location||'',deleted_at:data.deletedAt||null,file_count:data.files.length,section_count:areaCount(data),trial_version:data.visionTrial?.version??null};
}
export function mergeProject(rows,row){
 return [summary(row),...rows.filter(p=>p.id!==row.id)].sort((a,b)=>new Date(b.updated_at)-new Date(a.updated_at));
}
export function projectError(err){
 if(err instanceof ProjectConflict)return err;
 if(err?.code==='23505')return Error('Este registro já existe. Atualize a lista e abra a versão salva.');
 if(err?.code==='42501'||err?.code==='PGRST301')return Error('Verifique a conta e entre novamente para salvar na nuvem.');
 if(/fetch|network|timeout|connection|conexão/i.test(err?.message||''))return Error('Não foi possível confirmar a gravação ou leitura. Confira sua conexão e atualize a lista de empreendimentos.');
 return err instanceof Error?err:Error(err?.message||'Não foi possível acessar o empreendimento.');
}
function assertOwner(user,row){
 if(!user?.id||row&&user.id!==row.owner_id)throw Error('Entre na conta proprietária deste empreendimento.');
}
export async function listProjects(client,user){
 assertOwner(user);
 const rows=[];
 const size=200;
 for(let start=0;;start+=size){
  const {data,error}=await client.from(table).select(projection).eq('owner_id',user.id)
    .order('updated_at',{ascending:false}).order('id').range(start,start+size-1);
  if(error)throw projectError(error);
  if(!Array.isArray(data))throw Error('Não foi possível carregar a lista de empreendimentos.');
  rows.push(...data.filter(r=>r.owner_id===user.id));
  if(data.length<size)break;
 }
 return rows;
}
export async function readProject(client,user,id,allowTrash=false){
 assertOwner(user);
 const {data:row,error}=await client.from(table).select(fields+',data').eq('id',id).eq('owner_id',user.id).maybeSingle();
 if(error)throw projectError(error);
 if(!row||row.id!==id)throw Error(gone);
 assertOwner(user,row);
 if(row.data?.deletedAt&&!allowTrash)throw new ProjectConflict('Este empreendimento está na lixeira. Restaure-o antes de abrir.');
 const project=validateData(openDiary(row.data));
 return {...row,data:{...project,demo:false,name:row.name}};
}
export function withAudit(data,action,user){
 const entry={id:uid(),date:new Date().toISOString(),action,actor:user?.email||'Demonstração'};
 return {...data,audit:[entry,...(data.audit||[])].slice(0,2000)};
}
function prepare(data,user,action){
 validateData(data);
 return withAudit({...data,...projectIdentity(data.name,data.location),demo:false,
   summary:{files:data.files.length,sections:areaCount(data)}},action,user);
}
export async function createProject(client,user,id,data,action='Empreendimento criado'){
 assertOwner(user);
 const next=prepare(data,user,action);
 delete next.deletedAt;
 const {data:row,error}=await client.from(table).insert({id,owner_id:user.id,name:next.name,data:serializeDiary(next)}).select(fields).single();
 if(error)throw projectError(error);
 if(!row||row.id!==id||row.owner_id!==user.id||row.revision!==1)throw Error('Inclusão sem confirmação. Atualize a lista de empreendimentos.');
 return {...row,data:next};
}
export async function writeProject(client,user,row,data,action,mode='save'){
 assertOwner(user,row);
 const deleted=!!row.data.deletedAt;
 if((mode==='restore')!==deleted)throw new ProjectConflict(conflict);
 if(!['save','trash','restore'].includes(mode))throw Error('Operação de gravação inválida.');
 const next=prepare(data,user,action);
 if(mode==='trash')next.deletedAt=new Date().toISOString();
 else delete next.deletedAt;
 const revision=row.revision+1;
 const {data:saved,error}=await client.from(table).update({data:serializeDiary(next),name:next.name,revision})
   .eq('id',row.id).eq('owner_id',user.id).eq('revision',row.revision).select(fields).maybeSingle();
 if(error)throw projectError(error);
 if(!saved||saved.id!==row.id||saved.owner_id!==user.id||saved.revision!==revision)throw new ProjectConflict(conflict);
 return {...saved,data:next};
}
export async function moveProject(client,user,selection,restore=false){
 assertOwner(user,selection);
 const row=await readProject(client,user,selection.id,true);
 if(row.revision!==selection.revision)throw new ProjectConflict(conflict);
 return writeProject(client,user,row,row.data,restore?'Empreendimento restaurado':'Empreendimento enviado à lixeira',restore?'restore':'trash');
}

// A reviewed demo import is staged in an empty project. Only bind its immutable
// file IDs to account storage after the user names the destination and confirms.
export async function uploadPreview(client,user,projectId,batch){
 assertOwner(user);
 if(!batch?.steps.length||batch.next.demo||batch.next.sections.length||!projectId)throw Error('Confira os arquivos da prévia.');
 const files=batch.next.files.map(doc=>{
   const {path,parts,...record}=doc;
   return {...record,...originalParts(user.id+'/'+projectId+'/'+doc.id,doc,doc.type)};
 });
 const next=validateData({...batch.next,files});
 const storage=client.storage.from('manny-files');
 for(const doc of files){
   const step=batch.steps.find(s=>s.record.id===doc.id&&s.upload);
   if(!step)throw Error('Não foi possível identificar o original. Selecione os arquivos novamente.');
   await uploadOriginal(storage,doc,step.upload.file,step.completed??=new Set());
 }
 return next;
}

// Fetch only the revision on resume. Large project geometries are downloaded
// again only after an actual change and only when the UI has no draft open.
export async function readNewerProject(client,user,row){
 assertOwner(user,row);
 const {data,error}=await client.from(table).select('revision').eq('id',row.id).eq('owner_id',user.id).maybeSingle();
 if(error)throw projectError(error);
 if(!data)throw Error(gone);
 return data.revision>row.revision?readProject(client,user,row.id):null;
}
