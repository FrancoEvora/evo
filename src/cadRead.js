import {parseDwgFile} from './dwg.js';
import {MAX_DWG_BYTES,MAX_NATIVE_BYTES,nativeFormat} from './autodesk.js';
import {parseCadFile} from './cadImport.js';
import {fileHash} from './cadFiles.js';

export async function readDrawing(file, signal) {
  const ext = nativeFormat(file.name);
  if (!['dwg','dxf','xml','landxml'].includes(ext)) throw Error('Selecione um DWG, DXF ou LandXML.');
  if (!file.size||file.size>(ext==='dwg'?MAX_DWG_BYTES:MAX_NATIVE_BYTES)) throw Error('Use DWG de até 50 MB ou DXF e LandXML de até 10 MB.');
  const sha256=await fileHash(file);
  if(signal.aborted)throw Error('Leitura cancelada.');
  if(ext==='dwg')return {sha256,parsed:await parseDwgFile(file,'',signal)};
  const bytes=new Uint8Array(await file.arrayBuffer());
  let encoding=bytes[0]===255&&bytes[1]===254?'utf-16le':bytes[0]===254&&bytes[1]===255?'utf-16be':'utf-8';
  if(ext==='dxf'&&encoding==='utf-8'&&/ANSI_1252/.test(new TextDecoder().decode(bytes.slice(0,15000))))encoding='windows-1252';
  const text=new TextDecoder(encoding,{fatal:true}).decode(bytes);
  return {sha256,text,parsed:await parseCadFile(text,ext==='dxf'?'dxf':'landxml')};
}
