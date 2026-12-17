import {validateGeo} from './geoRecords.js';

export const MAX_DIARY_FILES = 8;
const MAX_BYTES = 10 * 1024 * 1024;
export const diaryKinds = ['Foto', 'ART', 'Documento', 'Relatório', 'Laudo', 'Nota fiscal', 'Outro'];
const types = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
};
export const diaryAccept = [...Object.keys(types).map(ext=>'.'+ext),...new Set(Object.values(types))].join(',');
const officePart = {docx:'word/document.xml',xlsx:'xl/workbook.xml',pptx:'ppt/presentation.xml'};
const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const validId = id => typeof id === 'string' && uuid.test(id);
const invalid = 'Os dados do anexo estão incorretos.';
const pathFor = (owner, project, id, ext) => [owner, project, 'diary', id+'.'+ext].join('/');

function checkScope({client,owner,project}={}) {
  if (!client?.storage || !validId(owner) || !validId(project))
    throw Error('Acesse sua conta e abra o empreendimento para usar anexos.');
}

function checkCount(items) {
  if (!Array.isArray(items) || items.length > MAX_DIARY_FILES)
    throw Error('Cada lançamento aceita até 8 anexos.');
}

export function diaryFileType({name, size}={}) {
  if (typeof name !== 'string' || name.length > 255 || /[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name))
    throw Error('Confira o nome do arquivo.');
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_BYTES)
    throw Error('Escolha um arquivo com conteúdo e até 10 MB.');
  const ext = name.match(/^.+\.([a-z\d]+)$/i)?.[1].toLowerCase();
  if (!Object.hasOwn(types,ext)) throw Error('Use JPG, PNG, WebP, PDF, DOCX, XLSX ou PPTX.');
  return {ext, mime:types[ext]};
}

export function validateDiaryAttachments(attachments=[]) {
  checkCount(attachments);
  const hashes = new Set(), ids = new Set();
  for (const a of attachments) {
    if (!a || !validId(a.id) || !diaryKinds.includes(a.kind) ||
        typeof a.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(a.sha256) || typeof a.path !== 'string')
      throw Error(invalid);
    const {ext,mime} = diaryFileType(a);
    const [owner,project] = a.path.split('/');
    if (!validId(owner) || !validId(project) || a.mime !== mime || a.path !== pathFor(owner,project,a.id,ext))
      throw Error(invalid);
    if (a.geo!=null) {
      if (a.kind!=='Foto'||!mime.startsWith('image/')) throw Error('Associe a posição somente a uma foto.');
      validateGeo(a.geo);
    }
    if (hashes.has(a.sha256) || ids.has(a.id)) throw Error('Remova o anexo repetido deste lançamento.');
    hashes.add(a.sha256);
    ids.add(a.id);
  }
  return attachments;
}

// Office Open XML files are ZIP containers. Check their directory and local
// headers without expanding user-controlled compressed data.
function isOffice(bytes, required) {
  if (bytes.length < 22) return false;
  const view = new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const u16 = i=>view.getUint16(i,true), u32 = i=>view.getUint32(i,true);
  if (u32(0)!==0x04034b50) return false;
  let end=bytes.length-22;
  const min=Math.max(0,end-65535);
  while (end>=min && u32(end)!==0x06054b50) end--;
  if (end<min || end+22+u16(end+20)!==bytes.length) return false;
  let at=u32(end+16);
  if (at+u32(end+12)!==end) return false;
  const expected = new Set(['[Content_Types].xml',required]);
  const decoder = new TextDecoder();
  for (let i=0;i<u16(end+10);i++) {
    if (at+46>end || u32(at)!==0x02014b50) return false;
    const n=u16(at+28), local=u32(at+42);
    if (at+46+n>end || local+30+n>end || u32(local)!==0x04034b50 || u16(local+26)!==n) return false;
    const name=decoder.decode(bytes.subarray(at+46,at+46+n));
    if (name!==decoder.decode(bytes.subarray(local+30,local+30+n)) || /vbaProject\.bin$/i.test(name)) return false;
    if (u32(at+24)>0) expected.delete(name);
    at+=46+n+u16(at+30)+u16(at+32);
  }
  return at===end && !expected.size;
}

function matchesType(bytes,ext) {
  const starts=(offset,...signature)=>signature.every((v,i)=>bytes[offset+i]===v);
  const ascii=(from,to)=>new TextDecoder().decode(bytes.subarray(from,to));
  switch (ext) {
    case 'jpg': case 'jpeg':
      return starts(0,255,216,255) && bytes.length>12 && bytes.some((b,i)=>i>3 && b===217 && bytes[i-1]===255);
    case 'png':
      return starts(0,137,80,78,71,13,10,26,10) && ascii(12,16)==='IHDR' && ascii(-8,-4)==='IEND';
    case 'webp':
      return bytes.length>=20 && ascii(0,4)==='RIFF' && ascii(8,15)==='WEBPVP8'
        && new DataView(bytes.buffer).getUint32(4,true)+8===bytes.length;
    case 'pdf': return /^%PDF-\d\.\d/.test(ascii(0,8)) && ascii(-1024).includes('%%EOF');
    default: return isOffice(bytes,officePart[ext]);
  }
}

async function fingerprint(file,ext) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length!==file.size || !matchesType(bytes,ext))
    throw Error('O conteúdo do arquivo não corresponde ao formato indicado.');
  // Ask the browser decoder for a small bitmap before persisting images.
  // Magic bytes alone would also match a damaged or truncated photo.
  if (types[ext].startsWith('image/') && typeof createImageBitmap==='function') {
    try {
      const thumbnail=await createImageBitmap(file.slice(0,file.size,types[ext]),{resizeWidth:32,resizeHeight:32});
      thumbnail.close();
    } catch {
      throw Error('Não foi possível ler a imagem. Confira o arquivo original.');
    }
  }
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(hash)].map(b=>b.toString(16).padStart(2,'0')).join('');
}

// File objects are immutable. Retain only their validation and upload receipts
// while this form holds them, including after a failed project revision.
const drafts = new WeakMap();

export async function prepareDiaryFile(file) {
  const {ext,mime}=diaryFileType(file);
  if (!(file instanceof Blob)) throw Error(invalid);
  if (!drafts.has(file)) {
    const ready = fingerprint(file,ext).then(sha256=>({
      id:crypto.randomUUID(),name:file.name,size:file.size,mime,sha256
    }));
    drafts.set(file,{ready,receipts:new Map()});
    ready.catch(()=>drafts.delete(file));
  }
  return drafts.get(file).ready;
}

async function send(storage, a, file) {
  const receipts=drafts.get(file).receipts;
  if (receipts.has(a.path)) return receipts.get(a.path);
  const receipt=(async()=>{
    // The private bucket accepts binary content for Office. Keep the verified
    // MIME in the entry for use only after checking its hash on retrieval.
    const contentType = a.mime.startsWith('application/vnd.')?'application/octet-stream':a.mime;
    try {
      const {error}=await storage.upload(a.path,file.slice(0,file.size,contentType),{contentType,upsert:false});
      if (error) throw error;
    } catch {
      // The server might have stored the object before a network failure.
      // Reuse it only if we can verify the exact bytes. Never overwrite/delete.
      try {
        await verifiedBlob(storage,a);
      } catch {
        throw Error('Falha ao enviar “'+a.name+'”. Confira sua conexão e tente salvar novamente.');
      }
    }
  })();
  receipts.set(a.path,receipt);
  try { await receipt; } catch (error) { receipts.delete(a.path); throw error; }
}

export async function uploadDiaryFiles(context, items=[], existing=[]) {
  checkCount(items);
  if (!items.length) return [];
  checkScope(context);
  checkCount(existing);
  checkCount([...existing,...items]);
  const attachments=[];
  for (const {file,kind,geo} of items) {
    const base=await prepareDiaryFile(file);
    const {ext}=diaryFileType(base);
    // The point belongs to this association. It never changes the file bytes
    // or follows the cached upload receipt into a different record.
    attachments.push({...base,kind,path:pathFor(context.owner,context.project,base.id,ext),
      ...(geo==null?{}:{geo})});
  }
  validateDiaryAttachments([...existing,...attachments]);
  const storage=context.client.storage.from('manny-files');
  for (const [i,a] of attachments.entries()) await send(storage,a,items[i].file);
  return attachments;
}

async function verifiedBlob(storage,a) {
  const {data,error}=await storage.download(a.path);
  if (error || !data) throw Error('Falha ao abrir o anexo. Confira sua conexão e o acesso ao arquivo.');
  const {ext,mime}=diaryFileType(a);
  if (data.size!==a.size || await fingerprint(data,ext)!==a.sha256)
    throw Error('O conteúdo do anexo diverge do original.');
  return data.slice(0,data.size,mime);
}

export async function retrieveDiaryFile(context, attachment) {
  checkScope(context);
  const a={...attachment};
  validateDiaryAttachments([a]);
  const {ext}=diaryFileType(a);
  if (a.path!==pathFor(context.owner,context.project,a.id,ext))
    throw Error('Este anexo pertence a outra conta ou a outro empreendimento.');
  return verifiedBlob(context.client.storage.from('manny-files'),a);
}
