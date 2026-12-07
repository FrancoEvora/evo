import {parseLandXML} from './landxml';
import {parseDXF} from './dxf';
self.onmessage=({data})=>{try{self.postMessage({parsed:data.format==='landxml'?parseLandXML(data.text):parseDXF(data.text,data.unit)});}catch(error){self.postMessage({error:error.message});}};
