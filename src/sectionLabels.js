// Presentation only. IDs, CAD names and the original generation sequence stay
// untouched in the project, including when a street is renamed in the field.
const meters=new Intl.NumberFormat('pt-BR',{maximumFractionDigits:2});
const clean=value=>typeof value==='string'?value.trim().replace(/\s+/g,' '):'';
const placeholder=/^(?:a classificar|a definir|sem (?:nome|identificação)|não informad[ao]|(?:alignment|alinhamento|planfeature|trecho)\s*[-_]?\s*\(?\d*\)?|[-–—]+)$/iu;
const cadLayer=/^(?:[\w$|.-]*[-_$|.])?(?:a?eixos?|centerline)(?:[-_$|.][\w$|.-]+|\s+\d+)?$/i;
const cadHandle=/[·•]\s*[\da-f]+(?:\/[\da-f]+)*$/i;
const uuid=/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/i;
function readable(value,section){
  if(!value || value===section.id || value===section.source?.objectId || placeholder.test(value))return '';
  if(cadHandle.test(value)||cadLayer.test(value)||uuid.test(value)||/^(?:\d+|[\da-f]{5,})$/i.test(value))return '';
  return value;
}

export const readableStreet=road=>readable(clean(road.name),road);

// Use the full order of the project, before filters or the map's drawing order.
export function sectionLabels(sections){
  const labels=new Map();
  sections.forEach((section,i)=>{
    const number=String(i+1).padStart(2,'0');
    const discipline=clean(section.discipline);
    const title=clean(section.name);
    const generated=title.match(/^(.+?)\s*[•·]\s*trecho\s+\d+$/i);
    const original=generated&&/^(?:av\.?|avenida|rua|alameda|rodovia|travessa|praça|estrada)\s/i.test(generated[1])?generated[1]:'';
    const street=readable(clean(section.street)||original,section);
    const numberedAxis=generated&&(original||generated[1]===street||!readable(generated[1],section));
    let name=numberedAxis?street:readable(title,section);
    // A manual name such as "Drenagem • trecho C3–C4" already has the
    // discipline in the subtitle. Retain the user's actual endpoints.
    if(discipline&&name.toLocaleLowerCase('pt-BR').startsWith(discipline.toLocaleLowerCase('pt-BR'))){
      const rest=name.slice(discipline.length);
      if(!rest||/^\s*[•·:–—-]/.test(rest)){
        name=readable(rest.replace(/^\s*[•·:–—-]\s*/,''),section);
        name=name.charAt(0).toLocaleUpperCase('pt-BR')+name.slice(1);
      }
    }
    const length=section.lengthMeters;
    const distance=Number.isFinite(length)&&length>0?(length<.01?'< 0,01 m':meters.format(length)+' m'):'';
    labels.set(section.id,{
      code:'T'+number,street,name:name||street||'Trecho '+number,
      subtitle:[discipline,distance].filter(Boolean).join(' · ')
    });
  });
  return labels;
}
