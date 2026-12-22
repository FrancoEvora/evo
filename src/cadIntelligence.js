// Explainable, local classification. A layer name is a suggestion, never proof of a native CAD object.
export const cadRoleLabels={roads:'Eixos viários',lots:'Lotes',reference:'Referência',ignore:'Não importar'};
export const normalizeLayer=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/([a-z])([A-Z])/g,'$1 $2').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
const has=(s,re)=>re.test(s);
export const ownValue=(object,key)=>Object.hasOwn(object||{},key)?object[key]:undefined;
export const validCadRole=role=>Object.hasOwn(cadRoleLabels,role);
export function classifyCadFeature(feature,format,rules=[],discipline='outros'){
 const closed=!!feature.closed;
 const label=normalizeLayer(format==='landxml'?feature.name:feature.layer);
 const result=(role,reason,review=false,semantic='')=>({role,reason,review,semantic});
 // Rules explicitly chosen for this project are reusable, with geometry compatibility checks.
 if(feature.kind==='structure'||feature.kind==='pipe')return result('reference',feature.kind==='pipe'?'Conduto da rede em planta.':'Posição do dispositivo na rede.',false,feature.semantic||'rede');
 if(feature.properties?.landUse==='institucional'||feature.properties?.landUse==='area_verde')return result('reference','O texto interno indica uso institucional ou área verde. Confira o rótulo.',true,feature.properties.landUse==='area_verde'?'verde':'institucional');
 // Old unscoped rules are retained for unclassified files. An urbanistic
 // drawing must not mask a network just because both have a layer named "0".
 const learned=['dxf','dwg'].includes(format)?rules.find(r=>r&&(r.discipline||'outros')===discipline&&normalizeLayer(r.layer)===label&&validCadRole(r.role)):null;
 if(learned && !(['drenagem','agua','esgoto','energia'].includes(discipline) && ['roads','lots'].includes(learned.role))){
  if(learned.role==='lots'&&!closed)return result('ignore','A regra deste projeto indica lotes, mas este contorno está aberto. Revise.',true);
  // Reusing a display role must not discard the object's network semantics.
  const semantic=learned.role==='reference'?classifyCadFeature(feature,format,[],discipline).semantic:'';
  return {...result(learned.role,'Classificação escolhida anteriormente para esta disciplina.',true,semantic),learned:true};
 }
 const network=['drenagem','agua','esgoto','energia'].includes(discipline);
 if((network||['pavimentacao','terraplanagem'].includes(discipline)) && /^(URB|URBANISMO|URBANISTICO)\b/.test(label))return result('ignore','Desenho urbanístico de apoio dentro de uma rede. A base já pode ter outra revisão.',true);
 if(has(label,/\b(SECOES TRANSVERSAIS|DET SIN|DET PAV|QUADRO DE AREAS|PERFIL|PERFIS|LAYOUT|VIEWPORT|ANGULOS?|DADOS|LABELS?|SELO|MARCO|NOMES?|LOGOTIPO|FORMATO|TEXTO|AESTACAS|ESTAQUEAMENTO|SIMBOLO|PLANTA DE SITUACAO|SENTIDO FLUXO|DETALHES DE EXECUCAO|INVISIVEL|TEXTOS?|TEXT|ANOTACAO|ANOTACOES|ANNOTATION|COTAS?|DIMENSIONS?|DIM|HACHURAS?|HATCH|CARIMBO|LEGENDA|MOLDURA|PRANCHA|FOLHA|TITLE|TITULO|GRID|MALHA|CURVAS? DE NIVEL|CONTOURS?|TOPOGRAFIA|ESTACAS?|TICKS|ARVORES?|TREE|SIMBOLOS?)\b/))return result('ignore','Anotação, apresentação ou detalhe de apoio; não compõe a base de execução.');
 if(has(label,/\b(SIN C SH|SIN C PLACAS?|SIN C SUPORTES?|SINALIZACAO|RAMPAS?)\b/))return result('reference','Sinalização ou acessibilidade em planta.',true,'sinalizacao');
 if((network||['pavimentacao','terraplanagem','sinalizacao'].includes(discipline))&&has(label,/\b(DIVISAS?|LOTES?|CORREGO|AREA VERDE|QUADRAS?)\b/))return result('ignore','Base urbanística de apoio. Mantenha a revisão do urbanístico como referência.',true);
 if(has(label,/\b(ESGOTOS?|SANITARIO|SES)\b/))return result('reference','Rede de esgoto. Conferir a função na planta.',false,'esgoto');
 if(has(label,/\b(AGUA|ABASTECIMENTO|ADUTORA|WATER|SAA)\b/))return result('reference','Rede de água. Conferir a função na planta.',false,'agua');
 if(has(label,/\b(SDU|BOCAS? DE LOBO|H2 DISPOSITIVO|GRELHAS?|H TUBO|DRENAGEM|DREN|DRAIN|DRAINAGE|PLUVIAL|PLUVIAIS|GALERIAS?|BL)\b/))return result('reference','Indício de rede ou dispositivo de drenagem; manter como referência, sem gerar vias.',false,'drenagem');
 if(has(label,/\b(TELECOM|TELECOMUNICACOES|TELEFONIA|FIBRAS? (?:OPTICA|OTICA)S?|FTTH)\b/))return result('reference','Indício de rede de telecomunicações. Confira a camada.',true,'rede');
 if(has(label,/\b(ENERGIA|ELETRICA|ELETRICO|ELECTRIC|ILUMINACAO|POSTES?|CABOS?|ELETRODUTOS?)\b/))return result('reference','Indício de rede elétrica ou iluminação; manter como referência.',false,'energia');
 if(has(label,/\b(TUBOS?|TUBULACOES|TUBULACAO|PIPES?|RAMAL|RAMAIS|PV|INFRA ALINHAMENTOS|REDES?|DISPOSITIVOS?)\b/))return result('reference','Possível rede ou alinhamento de infraestrutura. Confira antes de usar.',true,network?discipline:'rede');
 if(feature.entityType==='CIRCLE'&&has(label,/\b(QUADRAS?)\b/))return result('ignore','Símbolo de identificação de quadra.');
 if(has(label,/\b(QUADRAS?)\b/))return result('reference','Limite de quadra. Não gera trechos.',false,'quadra');
 if(has(label,/\b(AREA VERDE|AREAS VERDES|A P P|APP|PRESERVACAO|BOSQUE|PRACAS?|LAZER|CORREGO|REPRESA|LAGOS?)\b/))return result('reference','Área de contexto ou preservação.',false,'verde');
 if(has(label,/\b(POLIGONOS? (DE )?(RUAS?|VIAS?)|PAVIMENTACAO|PAVIMENTO|BORDO|ESTACIONAMENTO)\b/))return result('reference','Contorno de via ou pavimento. Não representa o eixo.',false,'pavimentacao');
 if(has(label,/\b(CERCAS?)\b/))return result('ignore','Cerca de apoio. Se delimitar a obra, selecione como referência.',true);
 if(has(label,/\b(TALUDES?|CORTES?|ATERROS?|TERRAPLENAGEM|TERRAPLANAGEM)\b/))return result('reference','Referência de terraplenagem, sem cálculo de volume.',true,'terraplanagem');
 if(has(label,/\b(BORDAS?|EDGE|EDGES|MEIO FIO|MEIOFIO|SARJETAS?|CALCADAS?|PASSEIOS?|CANTEIROS?|ACOSTAMENTOS?|MUROS?|CERCAS?|PERIMETRO|DIVISA|LIMITES?)\b/))return result('reference','Contorno, borda ou limite; não é eixo central de via.');
 if(has(label,/\b(AREA VERDE|AREAS VERDES|APP|PRESERVACAO|LAZER|PRACAS?|BOSQUE|REPRESA|LAGOS?|INSTITUCIONAL|FAIXA DE DOMINIO|SISTEMA VIARIO|ARRUAMENTO)\b/))return result('reference','Área de contexto do empreendimento; preservar sem tratar como lote vendável.');
 if(network && (feature.kind==='parcel'||/\b(LOTES?|PARCELS?|PARCELAS?)\b/.test(label)))return result('ignore','Parcela de apoio no arquivo de rede. Confira a base urbanística.',true);
 if(feature.kind==='parcel'||has(label,/\b(LOTES?|PARCELS?|PARCELAS?)\b/))return closed?result('lots',feature.kind==='parcel'?'Parcela LandXML com contorno fechado.':'Camada de lotes com contorno fechado.'):result('ignore','Camada de lotes com contorno aberto; exige revisão.',true);
 const explicitAxis=has(label,/\b(AEIXOS?|EIXOS?|AXIS|AXES|CENTERLINE|CENTER LINE|CENTRELINE|ALINHAMENTOS?|ALIGNMENTS?)\b/)||has(label,/\bC ROAD CL\b/);
 if(explicitAxis||feature.kind==='alignment'){
  if(network||['sinalizacao','pavimentacao'].includes(discipline))return result('reference','Eixo presente em projeto complementar. Classifique como eixo viário somente após conferir o traçado.',true,'viario');
  if(closed&&!has(label,/\b(ROTATORIA|ROUNDABOUT)\b/))return result('ignore','Contorno fechado em camada de eixos; confirme se representa uma rotatória.',true);
  return result('roads',feature.kind==='alignment'?'Alinhamento LandXML; confira se pertence ao sistema viário.':'Nome da camada indica eixo; geometria compatível. Confira a função no projeto.',feature.kind==='alignment'&&!explicitAxis);
 }
 if(feature.kind==='planFeature')return result('reference','Geometria complementar LandXML.',true);
 if(has(label,/\b(QUADRAS?|EDIFICACOES?|CONSTRUCOES?|BUILDING|PORTARIA)\b/))return result('reference','Geometria de contexto do empreendimento.');
 return result('ignore','Função não identificada com segurança. Se necessário, classifique manualmente.',true);
}
export function analyzeCadImport(parsed,rules=[],extent=null){
 const hasBlocks=parsed.format==='dwg'&&parsed.features.some(f=>
  f.properties?.blockHandle||f.closed&&f.properties?.labelHandle&&/^Quadra /i.test(f.name)&&/\bQUADRAS?\b/.test(normalizeLayer(f.layer))
 );
 const decisions=Object.fromEntries(parsed.features.map(f=>{
  let decision=classifyCadFeature(f,parsed.format,rules,parsed.discipline);
  if(hasBlocks&&decision.role==='lots'&&!f.properties?.blockHandle&&!f.properties?.labelHandle&&/\bLOTES?\b/.test(normalizeLayer(f.layer))){
   decision={role:'reference',review:true,reason:'Contorno sem identificação de lote nem vínculo com quadra. Confira se pertence à legenda ou à planta.'};
  }
  if(extent&&decision.role!=='ignore'){
   const [x,y,X,Y]=extent;
   const margin=Math.hypot(X-x,Y-y)*.05;
   if([p=>p[0]<x-margin,p=>p[0]>X+margin,p=>p[1]<y-margin,p=>p[1]>Y+margin].some(out=>f.points.every(out)))
    return [f.id,{...decision,role:'ignore',reason:'Fora dos limites da base. Confira se é uma legenda, detalhe ou extensão real.',outside:true,review:true}];
  }
  return [f.id,decision];
 }));
 const roles=Object.fromEntries(Object.entries(decisions).map(([id,d])=>[id,d.role]));
 return {decisions,roles,reviewCount:Object.values(decisions).filter(d=>d.review).length};
}
export function resolveCadRoles(parsed,analysis,{smart=true,overrides={},items={}}={}){
 return Object.fromEntries(parsed.features.map(f=>{
  const group=parsed.format==='landxml'?f.id:f.layer;
  const fallback=smart?analysis.roles[f.id]:(parsed.format==='landxml'?(f.kind==='alignment'?'roads':f.kind==='parcel'?'lots':'reference'):'reference');
  return [f.id,ownValue(items,f.id)||ownValue(overrides,group)||fallback];
 }));
}
export function mergeCadLayerRules(current=[],overrides={},discipline){
 const key=(layer,scope)=>JSON.stringify([scope||'outros',normalizeLayer(layer)]);
 const rule=(layer,role,scope)=>scope?{layer,role,discipline:scope}:{layer,role};
 const map=new Map(current.filter(r=>r&&typeof r.layer==='string'&&validCadRole(r.role)).map(r=>[key(r.layer,r.discipline),rule(r.layer,r.role,r.discipline)]));
 for(const [layer,role] of Object.entries(overrides))if(validCadRole(role))map.set(key(layer,discipline),rule(layer,role,discipline));
 return [...map.values()].slice(-500);
}
export function resolvedCadDecisions(parsed,analysis,roles,overrides={},smart=true,items={}){
 return Object.fromEntries(parsed.features.map(f=>{
  const group=parsed.format==='landxml'?f.id:f.layer;
  const manual=!!(ownValue(items,f.id)||ownValue(overrides,group));
  const automatic=analysis.decisions[f.id];
  return [f.id,manual||!smart?{...automatic,role:roles[f.id],reason:manual?'Classificação manual nesta importação.':'Seleção padrão do modo manual; confira a finalidade.',review:!manual}:automatic];
 }));
}
export function cadDecisionReport(parsed,analysis,roles,overrides={},smart=true,items={}){
 const counts={roads:0,lots:0,reference:0,ignore:0};let manual=0;
 for(const f of parsed.features){const role=roles[f.id];if(!validCadRole(role))throw Error('Classificação de elemento inválida.');counts[role]++;if(ownValue(items,f.id)||ownValue(overrides,parsed.format==='landxml'?f.id:f.layer))manual++;}
 const decisions=resolvedCadDecisions(parsed,analysis,roles,overrides,smart,items);
 return {version:1,mode:smart?'automatic':'manual',counts,manual,review:Object.values(decisions).filter(d=>d.review).length};
}
