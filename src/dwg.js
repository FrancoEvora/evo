import {validateDwgHeader} from './autodesk.js';

// Keep the CAD reader off the main thread and out of the initial application bundle.
export async function parseDwgFile(file,unitOverride='',signal){
 const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());
 validateDwgHeader(bytes,file.size);
 const source=await file.arrayBuffer();
 if(signal?.aborted)throw Error('Leitura cancelada.');
 return new Promise((resolve,reject)=>{
  const worker=new Worker(new URL('./dwg.worker.js',import.meta.url),{type:'module'});
  const cancel=()=>finish('Leitura cancelada.');
  const timer=setTimeout(()=>finish('O DWG excedeu 60 segundos. Separe uma área menor ou exporte a geometria em LandXML/DXF.'),60000);
  function finish(error,parsed){
   clearTimeout(timer);
   signal?.removeEventListener('abort',cancel);
   worker.terminate();
   if(error)reject(Error(error));else resolve(parsed);
  }
  signal?.addEventListener('abort',cancel,{once:true});
  worker.onmessage=({data})=>finish(data.error,data.parsed);
  worker.onerror=worker.onmessageerror=()=>finish('Não foi possível iniciar ou concluir a leitura do DWG. Confira o arquivo ou exporte LandXML/DXF.');
  worker.postMessage({source,unitOverride},[source]);
 });
}
