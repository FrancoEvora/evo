import {MAX_NATIVE_BYTES, MAX_DWG_BYTES} from './autodesk.js';
import {uid} from './model.js';

export async function fileHash(file) {
  const hash = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(hash)].map(n=>n.toString(16).padStart(2,'0')).join('');
}

export function originalParts(prefix,file,ext) {
  if (!file.size || file.size > (ext==='dwg'?MAX_DWG_BYTES:MAX_NATIVE_BYTES)) throw Error('Tamanho do arquivo inválido.');
  if (file.size <= MAX_NATIVE_BYTES) return {path:prefix+'.'+ext};
  // Existing private bucket accepts a maximum of 10 MiB per object.
  const parts=[];
  for (let start=0;start<file.size;start+=6*1024*1024) {
    parts.push({path:prefix+'-'+parts.length+'.part',start,end:Math.min(start+6*1024*1024,file.size)});
  }
  return {parts};
}

export async function uploadOriginal(storage,doc,file,completed=new Set()) {
  const parts=doc.parts||[{path:doc.path,start:0,end:file.size}];
  for (const {path,start,end} of parts) {
    if(completed.has(path))continue;
    const {error}=await storage.upload(path,file.slice(start,end),{contentType:'application/octet-stream',upsert:false});
    if (error) throw error;
    completed.add(path);
  }
}

export async function retrieveOriginal(storage,doc) {
  const parts=doc.parts||[{path:doc.path,start:0,end:doc.size}];
  if (!Array.isArray(parts)||!parts.length||parts.length>9) throw Error('Lista de partes inválida.');
  const blobs=[];
  let position=0;
  for (const {path,start,end} of parts) {
    if (position!==start||end<=start||end>MAX_DWG_BYTES) throw Error('Intervalo do original inválido.');
    const {data,error}=await storage.download(path);
    if (error) throw error;
    if (data.size!==end-start) throw Error('Parte do original incompleta. Confira o arquivo.');
    blobs.push(data);
    position=end;
  }
  const file=new File(blobs,doc.name,{type:blobs[0].type});
  const hash=doc.cadImport?.sha256||doc.nativeSource?.sha256;
  if (file.size!==doc.size||(hash && await fileHash(file)!==hash)) throw Error('O arquivo diverge do original recebido.');
  return file;
}

export function newOriginal(file,ext,owner,project) {
  const id=uid();
  return {id,type:ext,name:file.name,size:file.size,...originalParts(owner+'/'+project+'/'+id,file,ext)};
}
