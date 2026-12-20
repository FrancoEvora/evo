// Same worker resources for the Vite server, deployment and Android assets.
import {cpSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
const root=resolve('node_modules/pdfjs-dist');
mkdirSync('public/pdf-assets',{recursive:true});
for(const name of ['standard_fonts','cmaps','wasm','LICENSE']){
  cpSync(resolve(root,name),resolve('public/pdf-assets',name),{recursive:true});
}
