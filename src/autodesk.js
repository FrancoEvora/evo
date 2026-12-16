// This module verifies intake metadata only. It does not parse CAD/BIM objects.
export const NATIVE_ACCEPT = '.dwg,.rvt,.zip';
export const MAX_NATIVE_BYTES = 10 * 1024 * 1024;
export const nativeFormat = name => String(name || '').split('.').at(-1).toLowerCase();
export const MAX_DWG_BYTES=50 * 1024 * 1024;
export function validateDwgHeader(bytes,size){
 if(!Number.isFinite(size)||size>MAX_DWG_BYTES)throw Error('O limite para leitura de DWG é de 50 MB.');
 return inspectSignature('origem.dwg',bytes,size);
}
export function validateNativeHeader(name, bytes, size) {
 if (size > MAX_NATIVE_BYTES) throw Error('O limite para este anexo é de 10 MB.');
 return inspectSignature(name,bytes,size);
}
function inspectSignature(name, bytes, size) {
 const format = nativeFormat(name);
 if (!['dwg', 'rvt'].includes(format)) throw Error('Use o arquivo original DWG ou RVT. Para LandXML ou DXF, use Importar XML ou DXF.');
 if (!Number.isFinite(size) || size < 8) throw Error('O arquivo está vazio ou incompleto.');
 const header = String.fromCharCode(...bytes.slice(0, 6));
 if (format === 'dwg' && !/^AC10\d{2}$/.test(header)) throw Error('O cabeçalho não corresponde a um DWG. Selecione o arquivo original salvo pelo AutoCAD ou Civil 3D.');
 const ole = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
 if (format === 'rvt' && !ole.every((v, i) => bytes[i] === v)) throw Error('O cabeçalho não corresponde ao contêiner esperado de um RVT. Selecione o arquivo original do Revit.');
 // A valid header alone is not proof of a valid drawing/model.
 return {format, header: format === 'dwg' ? header : 'OLE', validation: 'header-only'};
}
export async function inspectNativeFile(file) {
 const result = validateNativeHeader(file.name, new Uint8Array(await file.slice(0, 8).arrayBuffer()), file.size);
 const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
 return {...result, sha256: [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')};
}
export function nativeSourceMetadata(files, name, inspection, role) {
 if (!['roads', 'complementary'].includes(role) || (role === 'roads' && inspection.format !== 'dwg')) throw Error('A base viária deve ser um DWG do AutoCAD ou Civil 3D.');
 if (files.some(f => f.nativeSource?.sha256 === inspection.sha256 && f.nativeSource?.role === role)) throw Error('Este mesmo arquivo já foi recebido para esta finalidade. Consulte os originais do projeto.');
 const revisions = files.filter(f => f.name.toLowerCase() === name.toLowerCase() && f.nativeSource?.role === role).map(f => f.nativeSource.revision || 1);
 return {...inspection, role, revision: Math.max(0, ...revisions) + 1, status: 'awaiting-integration', receivedAt: new Date().toISOString()};
}
export const nativeRoleLabel = role => role === 'roads' ? 'Sistema viário' : 'Projeto complementar';
