// Child lookups are namespace independent. Restrict point and network references to their proper scope.
export const children=(n,name)=>Array.from(n?.childNodes||[]).filter(c=>c.nodeType===1&&(!name||c.localName===name));
export const child=(n,name)=>children(n,name)[0];
export const descendants=(n,name)=>Array.from(n.getElementsByTagName('*')).filter(c=>c.localName===name);
export const attr=(n,name)=>n?.getAttribute(name)?.trim()||'';
export const number=(v,label)=>{if(!String(v).trim()||!Number.isFinite(Number(v)))throw Error(`${label} inválido.`);return Number(v);};
const factors={meter:1,millimeter:.001,centimeter:.01,kilometer:1000,foot:.3048,USSurveyFoot:1200/3937,inch:.0254,mile:1609.344};
export const metricFactor=unit=>Object.hasOwn(factors,unit)?factors[unit]:null;
