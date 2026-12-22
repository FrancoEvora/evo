import {metersToPlan,planToMeters} from './geoReference.js';
import {atDistance,routeLine} from './visionNavigation.js';
import {kerb,trialEnabled} from './streetTrial.js';

const utilities=[
  {semantic:'agua',layer:'Água',device:'Registro',code:'AG',side:-1},
  {semantic:'energia',layer:'Energia subterrânea',device:'Caixa',code:'EL',side:1,sidewalk:true},
  {semantic:'esgoto',layer:'Esgoto',device:'Poço',code:'ES',side:1},
  {semantic:'rede',layer:'Telecomunicações',device:'Caixa',code:'TC',side:-1,sidewalk:true}
];

// Both CAD items and paths returned by visionLayers carry the synthetic ID.
export const isTrialUtility=item=>/^(cad:)?trial-utility-/.test(item?.id);

// This is a display model for the existing street exercise. Never pass it to
// a project write, quantity takeoff or export. No actual depths are inferred.
export function withTrialNetworks(data){
  if(!trialEnabled(data)||data.cadDetails.some(isTrialUtility))return data;
  const {roadId,width}=data.visionTrial;
  if(!Number.isFinite(width)||width<2||width>30)return data;
  const road=data.roads.find(item=>item.id===roadId);
  if(!Array.isArray(road.points))return data;
  let axis;
  try{axis=routeLine({points:road.points.map(p=>planToMeters(data.mapReference,p))});}
  catch{return data;}
  if(!(axis?.length>=20))return data;

  const details=[...data.cadDetails];
  const stations=Math.min(128,Math.max(1,Math.round(axis.length/40)));
  for(const [index,{semantic,layer,device,code,side,sidewalk}] of utilities.entries()){
    // Lay the two pipes between the central drain and the kerbs. Put ducts
    // on the two verges. All offsets and chainages use projected metres.
    const line=routeLine({points:kerb(axis,side*(sidewalk?width/2+.85:width/4))});
    if(!line?.length)continue;
    const fileId='trial-utility-'+semantic;
    const name=layer+' · rede fictícia';
    function add(objectId,label,coords){
      const source={fileId,name,objectId,layer,revision:1,discipline:semantic==='rede'?'outros':semantic,
        sourceType:coords.length===1?'structure':'drawing'};
      details.push({id:fileId+'-'+objectId,source,semantic,layer,label,name:label,
        points:coords.map(p=>metersToPlan(data.mapReference,p))});
    }
    add(code,name,line.points);
    // Stagger the devices across networks to keep their touch targets apart.
    const phase=(index+.5)/utilities.length;
    for(let i=0;i<stations;i++){
      const id=code+String(i+1).padStart(2,'0');
      const {point}=atDistance(line,line.length*(i+phase)/stations);
      add(id,device+' '+id+' · '+(device==='Caixa'?'fictícia':'fictício'),[point]);
    }
  }
  return {...data,cadDetails:details};
}
