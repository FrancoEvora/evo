import {normalizeLayer} from './cadIntelligence.js';

export const cadDisciplines = {
  urbanismo: 'Urbanístico', viario: 'Sistema viário', drenagem: 'Drenagem',
  pavimentacao: 'Pavimentação', terraplanagem: 'Terraplenagem', energia: 'Energia',
  paisagismo: 'Paisagismo', sinalizacao: 'Sinalização', agua: 'Água', esgoto: 'Esgoto', outros: 'Outros / multidisciplinar',
};

export function cadCountLabel({roads,lots,reference}) {
  const amount=(value,singular,plural)=>value>0&&value.toLocaleString('pt-BR')+' '+(value===1?singular:plural);
  return [amount(roads,'eixo','eixos'),amount(lots,'lote','lotes'),amount(reference,'referência','referências')].filter(Boolean).join(' · ');
}

export function guessDiscipline(filename, parsed) {
  const name = normalizeLayer(filename);
  if (/\b(PAISAGISMO|PAISAGISTICO)\b/.test(name)) return 'paisagismo';
  if (/\b(SINALIZACAO|SINAL)\b/.test(name)) return 'sinalizacao';
  if (/\b(DRENAGEM|SDU|DREN|PLUVIAL|PLUVIAIS)\b/.test(name)) return 'drenagem';
  if (/\b(PAVIMENTACAO|PAV|PAVIMENTO)\b/.test(name)) return 'pavimentacao';
  if (/\b(TERRAPLENAGEM|TERRAPLANAGEM)\b/.test(name)) return 'terraplanagem';
  if (/\b(ESGOTO|ESGOTOS|SES)\b/.test(name)) return 'esgoto';
  if (/\b(ABASTECIMENTO|AGUA|SAA)\b/.test(name)) return 'agua';
  if (/\b(ENERGIA|ELETRICA|ILUMINACAO)\b/.test(name)) return 'energia';
  if (/\b(URBANISTIC[OA]|URBANISMO|URB|LOTEAMENTO|PARCELAMENTO)\b/.test(name)) return 'urbanismo';
  if (/\b(GEOMETRICO|VIARIO|EIXOS|ALINHAMENTOS)\b/.test(name)) return 'viario';
  const layers = new Set((parsed?.features || []).map(f => normalizeLayer(f.semantic || f.layer)));
  if ([...layers].some(l=>/\b(DRENAGEM|H TUBO|SDU|PLUVIAL)\b/.test(l))) return 'drenagem';
  if ([...layers].some(l=>/\b(LOTES|QUADRAS|PARCEL)\b/.test(l))) return 'urbanismo';
  return 'outros';
}

// Keep file order stable within each group. The first approved drawing fixes the origin.
export function orderCadFiles(files) {
  const priority = file => ({urbanismo: 0, viario: 1})[guessDiscipline(file.name)] ?? 2;
  return Array.from(files).sort((a,b)=>priority(a)-priority(b));
}
