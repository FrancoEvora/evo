import {makeSheetCalibration} from './sheetGeo.js';
import {planToMeters} from './geoReference.js';

// One synthetic, searchable engineering sheet. No customer drawings ship with the app.
export function sampleDrawing(data){
 if(!data.demo||!data.coordinationSample)return null;
 const id='jardins-planta-r1',file={id,name:'Jardins de Évora · Planta de implantação',mime:'application/pdf'};
 let calibration;
 try{
   calibration=makeSheetCalibration(data,{fileKey:id,page:1,aspect:740/1040,pairs:[[145,220],[900,220],[900,480],[500,600]].map(([x,y],i)=>{
    const [easting,northing]=planToMeters(data.mapReference,[x,y]);
    return {x:x/1040,y:y/740,easting,northing,check:i===3};
   })});
 }catch{/* An imported drawing may have replaced the demo reference. */}
 return {id,file,revision:'R1',fileId:'',discipline:'',links:[],marks:[],local:true,sample:true,calibrations:calibration?{1:calibration}:{}};
}
export function samplePDF(){
 const draw=['1 J 1 j'];
 const label=(x,y,t,size=14,color='.13 .22 .29')=>draw.push('BT /F '+size+' Tf '+color+' rg '+x+' '+(740-y)+' Td ('+t+') Tj ET');
 function path(points,w,rgb){
   draw.push(rgb+' RG '+w+' w '+points.map(([x,y],i)=>x+' '+(740-y)+(i?' l':' m')).join(' ')+' S');
 }
 const fill=(x,y,w,h,rgb)=>draw.push(rgb+' rg '+x+' '+(740-y-h)+' '+w+' '+h+' re f');
 fill(0,0,1040,740,'.97 .98 .97');
 fill(0,0,1040,61,'.06 .16 .22');
 label(32,38,'JARDINS DE EVORA    /    IMPLANTACAO',21,'1 1 1');
 label(745,36,'DEMONSTRACAO     -     R1     /     01',14,'.47 .95 .83');
 for(const [x,y,w,h] of [[86,85,357,90],[550,85,307,90],[182,270,267,102],[182,433,267,113],[550,270,305,76],[550,427,305,119]]) {
    fill(x,y,w,h,'.87 .91 .86');
    for(let a=x+32;a<x+w;a+=32)path([[a,y],[a,y+h]],1,'.57 .67 .6');
    path([[x,y+h/2],[x+w,y+h/2]],1,'.57 .67 .6');
 }
 for(const pts of [[[69,220],[966,220]],[[69,600],[966,600]],[[500,109],[500,633]],[[900,109],[900,633]],[[145,220],[145,600]]]){
   path(pts,49,'.7 .76 .78');path(pts,45,'.89 .91 .92');
 }
 path([[565,380],[755,380]],43,'.71 .87 .68');
 label(597,386,'PRACA CENTRAL',14);
 label(222,209,'ALAMEDA DOS IPES',13);
 label(194,590,'RUA DOS JACARANDAS',13);
 path([[145,220],[900,220],[900,480]],3,'.06 .41 .67');
 path([[450,160],[450,580]],3,'.02 .57 .48');
 path([[500,220],[500,600]],3,'.85 .43 .1');
 for(const [x,y,txt] of [[145,220,'C3'],[500,220,'C4'],[900,220,'C5'],[900,480,'C6']]){
   fill(x-6,y-6,12,12,'.07 .24 .34');label(x+10,y+18,txt,14);
 }
 label(41,688,'DRENAGEM',16,'.06 .41 .67');label(224,688,'AGUA',16,'.02 .57 .48');label(362,688,'ENERGIA',16,'.78 .36 .05');label(585,688,'PLANTA ILUSTRATIVA    /    SEM VALOR EXECUTIVO',14);
 const stream=draw.join('\n')+'\n';
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 1040 740] /Contents 4 0 R /Resources << /Font << /F 5 0 R >> >> >>',
  '<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream','<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
 let raw='%PDF-1.4\n',xref='xref\n0 6\n0000000000 65535 f \n';
 objects.forEach((val,i)=>{xref+=String(raw.length).padStart(10,'0')+' 00000 n \n';raw+=(i+1)+' 0 obj\n'+val+'\nendobj\n';});
 return new Blob([raw+xref+'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+raw.length+'\n%%EOF'],{type:'application/pdf'});
}
