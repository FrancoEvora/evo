import {today} from './model.js';
import {shiftDay} from './schedule.js';

// Separate from project import. Only the built-in, local demonstration gets
// this fixture. Never reinterpret an imported drawing or a real survey.
export function enhanceDemo(data,now=today()){
  if(!data.demo || data.coordinationSample || data.mapReference || data.cadSources?.length || data.cadDetails?.length ||
    !data.sections.some(s=>s.id==='D01') || data.sections.some(s=>s.id==='A01'||s.source?.fileId))return data;
  const sections=data.sections.map(s=>({...s}));
  const schedule=[...(data.schedule||[])];
  const resources=[...data.resources];
  const start=schedule.find(r=>r.id==='week-D01')?.start||now;
  const water={id:'A01',name:'Água • ramal da praça',street:'Travessa das Flores',discipline:'Água',unit:'m',
    target:140,points:[[450,160],[450,580]],responsible:'Equipe 04',deadline:shiftDay(start,6),notes:'Ramal fictício para o ensaio de interferências.'};
  sections.push(water);
  schedule.push({id:'week-A01',sectionId:'A01',start:shiftDay(start,3),end:shiftDay(start,6),unit:'m',capacity:35,quantity:140,responsible:water.responsible});
  resources.push({id:'water-fixture',sectionId:'A01',category:'Material',name:'Tubo de distribuição',unit:'m',
    quantity:140,price:78,used:0,stock:60,source:'Exemplo fictício',priceDate:start});
  const cadSources=[['drenagem','Galerias pluviais'],['agua','Abastecimento'],['pavimentacao','Sistema viário'],['energia','Eletrodutos']]
    .map(([discipline,name],i)=>({fileId:'exemplo-'+discipline,name:name+(i<2?'.xml':'.dwg'),discipline,revision:1,format:i<2?'landxml':'dwg'}));
  const cadDetails=[];
  function add(id,file,layer,name,points,sourceType,properties,closed=false){
    const source={...cadSources[file],layer,sourceType,objectId:id};
    const item={id:'exemplo-'+id,name,points,source,layer,properties,closed,semantic:source.discipline};
    cadDetails.push(item);
    const service=sections.find(s=>s.id===id);
    if(service)service.source=source;
  }
  function tube(id,file,points,levels){
    const network=file?'Rede de água':'Rede pluvial',name=(file?'Ramal ':'Coletor ')+id;
    const refStart=id+'-1',refEnd=id+'-2';
    add(id,file,file?'REDE_AGUA':'TUBO_DRENAGEM',name,points,'pipe',
      {shape:'CircPipe',network,networkType:file?'water':'storm',diameterMeters:file ? .15 : .6,thicknessMeters:file ? .01 : .06,refStart,refEnd});
    [refStart,refEnd].forEach((ref,i)=>add(ref,file,file?'REGISTROS':'POÇOS DE VISITA',ref,[points[i]],'structure',
      {network,networkType:file?'water':'storm',inverts:[{refPipe:name,elevationMeters:levels[i]}]}));
  }
  tube('D01',0,[[145,220],[500,220]],[100.5,100.2]);
  tube('D02',0,[[500,220],[900,220]],[100.2,99.9]);
  tube('D03',0,[[900,220],[900,480]],[99.9,99.7]);
  tube('A01',1,water.points,[100.75,100.33]);
  // The second crossing intentionally lacks elevation data for comparison.
  add('A02',1,'REDE_AGUA','Distribuição leste',[[765,175],[765,420]],'drawing',{});
  for(const [id,y,x2,area] of [['P01',220,900,2400],['P02',600,750,1800]]){
    const half=area*9/(2*(x2-145));
    add(id,2,'PAVIMENTO','Pista '+id,[[145,y-half],[x2,y-half],[x2,y+half],[145,y+half],[145,y-half]],'drawing',{},true);
  }
  add('E01',3,'ELETRODUTOS','Energia subterrânea',[[500,220],[500,600]],'drawing',{});
  // Match the dates shown on the dashboard to the original sample's weekly
  // commitments. Never fill in a date a user removed from a saved demo.
  const areaPlan={...data.areaPlan};
  if(!data.areaPlan&&data.audit?.length===1&&data.audit[0].id==='initial'){
    for(const row of schedule)areaPlan[row.sectionId]={date:row.end};
    if(sections.some(s=>s.id==='T01'))areaPlan.T01={date:data.entries.find(e=>e.sectionId==='T01')?.date||start};
  }
  return {...data,sections,schedule,resources,areaPlan,cadDetails,cadSources,coordinationSample:true,
    mapReference:{coordinateMode:'meters',minX:0,minY:0,ratio:1,scale:3,metersPerUnit:1/3,crs:null}};
}
