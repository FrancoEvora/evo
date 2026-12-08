// Explainable, local classification. A layer name is a suggestion, never proof of a native CAD object.
export const cadRoleLabels={roads:'Eixos viários',lots:'Lotes',reference:'Referência',ignore:'Não importar'};
export const normalizeLayer=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/([a-z])([A-Z])/g,'$1 $2').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const has=(s,re)=>re.test(s);
export const ownValue=(object,key)=>Object.hasOwn(object||{},key)?object[key]:undefined;
export const validCadRole=role=>Object.hasOwn(cadRoleLabels,role);
export function classifyCadFeature(feature,format,rules=[]){
 const closed=!!feature.closed;
 const label=normalizeLayer(format==='landxml'?feature.name:feature.layer);
 const result=(role,reason,review=false,semantic='')=>({role,reason,review,semantic});
 // Rules explicitly chosen for this project are reusable, with geometry compatibility checks.
 const learned=format==='dxf'?rules.find(r=>r&&normalizeLayer(r.layer)===label&&validCadRole(r.role)):null;
 if(learned){
  if(learned.role==='lots'&&!closed)return result('ignore','A regra deste projeto indica lotes, mas este contorno está aberto. Revise.',true);
  return {...result(learned.role,'Classificação escolhida anteriormente neste projeto.',true),learned:true};
 }
 if(has(label,/\b(TEXTOS?|TEXT|ANOTACAO|ANOTACOES|ANNOTATION|COTAS?|DIMENSIONS?|DIM|HACHURAS?|HATCH|CARIMBO|LEGENDA|MOLDURA|PRANCHA|FOLHA|TITLE|TITULO|GRID|MALHA|CURVAS? DE NIVEL|CONTOURS?|TOPOGRAFIA|ESTACAS?|TICKS|ARVORES?|TREE|SIMBOLOS?)\b/))return result('ignore','Anotação, apresentação ou detalhe de apoio; não compõe a base de execução.');
 if(has(label,/\b(DRENAGEM|DREN|DRAIN|DRAINAGE|PLUVIAL|PLUVIAIS|ESGOTO|SANITARIO|TUBOS?|TUBULACAO|GALERIAS?|BL|PV)\b/))return result('reference','Indício de rede ou dispositivo de drenagem; manter como referência, sem gerar vias.',false,'drenagem');
 if(has(label,/\b(ENERGIA|ELETRICA|ELETRICO|ELECTRIC|ILUMINACAO|POSTES?|CABOS?|ELETRODUTOS?)\b/))return result('reference','Indício de rede elétrica ou iluminação; manter como referência.',false,'energia');
 if(has(label,/\b(AGUA|ABASTECIMENTO|ADUTORA|WATER)\b/))return result('reference','Indício de rede de água; manter como referência.',false,'agua');
 if(has(label,/\b(BORDAS?|EDGE|EDGES|MEIO FIO|MEIOFIO|SARJETAS?|CALCADAS?|PASSEIOS?|CANTEIROS?|ACOSTAMENTOS?|MUROS?|CERCAS?|PERIMETRO|DIVISA|LIMITES?)\b/))return result('reference','Contorno, borda ou limite; não é eixo central de via.');
 if(has(label,/\b(AREA VERDE|AREAS VERDES|APP|PRESERVACAO|LAZER|PRACAS?|BOSQUE|REPRESA|LAGOS?|INSTITUCIONAL|FAIXA DE DOMINIO|SISTEMA VIARIO|ARRUAMENTO)\b/))return result('reference','Área de contexto do empreendimento; preservar sem tratar como lote vendável.');
 if(feature.kind==='parcel'||has(label,/\b(LOTES?|PARCELS?|PARCELAS?)\b/))return closed?result('lots',feature.kind==='parcel'?'Parcela LandXML com contorno fechado.':'Camada de lotes com contorno fechado.'):result('ignore','Camada de lotes com contorno aberto; exige revisão.',true);
 const explicitAxis=has(label,/\b(EIXOS?|AXIS|AXES|CENTERLINE|CENTER LINE|CENTRELINE|ALINHAMENTOS?|ALIGNMENTS?)\b/)||has(label,/\bC ROAD CL\b/);
 if(explicitAxis||feature.kind==='alignment'){
  if(closed&&!has(label,/\b(ROTATORIA|ROUNDABOUT)\b/))return result('ignore','Contorno fechado em camada de eixos; confirme se representa uma rotatória.',true);
  return result('roads',feature.kind==='alignment'?'Alinhamento LandXML; confira se pertence ao sistema viário.':'Nome da camada indica eixo; geometria compatível. Confira a função no projeto.',feature.kind==='alignment'&&!explicitAxis);
 }
 if(has(label,/\b(QUADRAS?|EDIFICACOES?|CONSTRUCOES?|BUILDING|PORTARIA)\b/))return result('reference','Geometria de contexto do empreendimento.');
 return result('ignore','Função não identificada com segurança. Se necessário, classifique manualmente.',true);
}
export function analyzeCadImport(parsed,rules=[]){
 const decisions=Object.fromEntries(parsed.features.map(f=>[f.id,classifyCadFeature(f,parsed.format,rules)]));
 const roles=Object.fromEntries(Object.entries(decisions).map(([id,d])=>[id,d.role]));
 return {decisions,roles,reviewCount:Object.values(decisions).filter(d=>d.review).length};
}
export function resolveCadRoles(parsed,analysis,{smart=true,overrides={}}={}){
 return Object.fromEntries(parsed.features.map(f=>{
  const group=parsed.format==='landxml'?f.id:f.layer;
  const fallback=smart?analysis.roles[f.id]:(parsed.format==='landxml'?(f.kind==='alignment'?'roads':'lots'):'reference');
  return [f.id,ownValue(overrides,group)||fallback];
 }));
}
export function mergeCadLayerRules(current=[],overrides={}){
 const map=new Map(current.filter(r=>r&&typeof r.layer==='string'&&validCadRole(r.role)).map(r=>[normalizeLayer(r.layer),{layer:r.layer,role:r.role}]));
 for(const [layer,role] of Object.entries(overrides))if(validCadRole(role))map.set(normalizeLayer(layer),{layer,role});
 return [...map.values()].slice(-500);
}
export function resolvedCadDecisions(parsed,analysis,roles,overrides={},smart=true){
 return Object.fromEntries(parsed.features.map(f=>{
  const group=parsed.format==='landxml'?f.id:f.layer;
  const manual=!!ownValue(overrides,group);
  const automatic=analysis.decisions[f.id];
  return [f.id,manual||!smart?{...automatic,role:roles[f.id],reason:manual?'Classificação manual nesta importação.':'Seleção padrão do modo manual; confira a finalidade.',review:!manual}:automatic];
 }));
}
export function cadDecisionReport(parsed,analysis,roles,overrides={},smart=true){
 const counts={roads:0,lots:0,reference:0,ignore:0};let manual=0;
 for(const f of parsed.features){const role=roles[f.id];if(!validCadRole(role))throw Error('Classificação de elemento inválida.');counts[role]++;if(ownValue(overrides,parsed.format==='landxml'?f.id:f.layer))manual++;}
 const decisions=resolvedCadDecisions(parsed,analysis,roles,overrides,smart);
 return {version:1,mode:smart?'automatic':'manual',counts,manual,review:Object.values(decisions).filter(d=>d.review).length};
}
