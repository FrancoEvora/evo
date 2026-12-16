import {parseDWG} from './dwgReader.js';

self.onmessage=({data:{source,unitOverride}})=>{
 try{self.postMessage({parsed:parseDWG(source,unitOverride)});}
 catch(error){self.postMessage({error:error.message||'Não foi possível ler o DWG.'});}
};
