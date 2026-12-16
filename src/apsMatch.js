export const apsPageSize = 25;

// DWG handles are hexadecimal strings. Numeric JSON values are ambiguous
// (decimal vs hex); IDs inside nested blocks have a path, not a single handle.
export function dwgHandle(value) {
  if (typeof value!=='string' || !/^[a-f0-9]{1,16}$/i.test(value.trim())) return '';
  return value.trim().toUpperCase().replace(/^0+/,'');
}

// Only model-space geometry of this exact imported revision is comparable.
// A duplicate on either side is ambiguous. Never infer from APS objectid,
// externalId, display text, geometry proximity, or a coincident layer.
export function importedByHandle(data,file,result) {
  const byHandle = new Map();
  const sourceHash = file.cadImport?.sha256;
  if (!data || file.type!=='dwg' || !file.id || !sourceHash || file.cadImport.supersededBy ||
      sourceHash!==result.sourceHash || !/^(model|modelo)( space)?$/i.test(result.view) ||
      result.targeted) return byHandle;
  for (const [key,kind] of [['roads','Eixo'],['lots','Lote'],['cadDetails','Referência']]) {
    for (const entry of data[key] || []) {
      const source = entry.source;
      if (source?.fileId!==file.id || source.format!=='dwg' || source.sha256!==sourceHash) continue;
      const handle = dwgHandle(source.objectId);
      if (!handle) continue;
      byHandle.set(handle,byHandle.has(handle)?null:{
        kind,name:entry.label || entry.name,layer:source.layer
      });
    }
  }
  return byHandle;
}
