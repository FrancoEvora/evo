// Older sections already have a self-contained name. For a shared area,
// distinguish each service without repeating a discipline used as its name.
export function serviceLabel(section) {
  if (!section?.areaId) return section?.name || '';
  const parts = [section.name, section.discipline, section.service];
  const seen = new Set();
  return parts.map(value => value?.trim()).filter(value => {
    if (!value) return false;
    const key = value.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join(' · ');
}
