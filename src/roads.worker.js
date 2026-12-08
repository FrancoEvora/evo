import {generateSections} from './roads.js';
self.onmessage=({data:{data,options}})=>{
 try{self.postMessage(generateSections(data,options));}
 catch(error){self.postMessage({error:error.message,candidates:[]});}
};
