import {visionLayers} from './visionLayers.js';
import {manualPose,gpsMatrix,rotateCalibration} from './visionPose.js';
import {azimuth} from './visionGuide.js';
import {preparePaths,projectFrame} from './visionFrame.js';

const rad=Math.PI/180;
const eyeHeight=1.6;
const ahead=10;

// Test positions never enter the location, measurement or occurrence APIs.
// Anchor on an actual edge, even if a polygon's centroid lies outside it.
export function practiceRoutes(data){
  if(!data?.demo)return [];
  return preparePaths(visionLayers(data,'planning')).flatMap(item=>{
    const {points,closed}=item;
    let length=0,point,heading;
    for(let i=closed?0:1;i<points.length;i++){
      const [x,y]=points[(i+points.length-1)%points.length],[u,v]=points[i];
      const size=Math.hypot(u-x,v-y);
      if(size<=length)continue;
      length=size;point=[(x+u)/2,(y+v)/2];heading=azimuth(u-x,v-y);
    }
    if(!length)return [];
    // The simulated road follows the chosen edge. Offset the observer
    // slightly laterally so that the alignment has a distinct vanishing point.
    const angle=heading*rad,s=Math.sin(angle),c=Math.cos(angle),shift=1.35;
    const station={easting:point[0]-ahead*s-shift*c,northing:point[1]-ahead*c+shift*s};
    const bearing=azimuth(point[0]-station.easting,point[1]-station.northing);
    const pitch=-Math.atan2(eyeHeight,Math.hypot(ahead,shift))/rad;
    return [{item:{...item,color:'#59ffda',dash:false},point,heading,station,bearing,pitch,shift,eyeHeight}];
  });
}

export function practiceView(route,{width,height,fov,turn=0,anchor,pose,context=[]}){
  if(!route)throw Error('Escolha um trecho da demonstração.');
  const base=manualPose(route.bearing+turn,route.pitch);
  const matrix=gpsMatrix({width,height,fov,eyeHeight,...route.station,pose:base});
  const projection=anchor&&pose?rotateCalibration({matrix,width,height,fov,anchor,pose}):matrix;
  return projectFrame([...context,route.item],projection,width,height,{fix:route.station,radius:route.free?180:85});
}
