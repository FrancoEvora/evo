// A saved, pre-existing section tied to a CAD axis in older project backups.
export function withLegacySection(data) {
  const axis=data.roads[0];
  const length=axis.source?.sourceLengthMeters??100;
  return {...data,sections:[{
    id:'legacy-01',name:'Acesso • trecho 01',street:axis.name,discipline:'Drenagem',
    roadId:axis.id,level:0,points:structuredClone(axis.points),source:structuredClone(axis.source),
    origin:'automatic',generationKey:'legacy-key',generationInterval:[0,length],
    lengthMeters:length,chainageStartMeters:0,chainageEndMeters:length,
    target:1,unit:'un',needsQuantityReview:true,responsible:'A definir',
    deadline:'',blocked:false,notes:''
  }]};
}
