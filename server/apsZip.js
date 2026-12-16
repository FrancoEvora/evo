// Lê o diretório central apenas. Não descompacta o pacote no servidor ou no tablet.
export function listZipDrawings(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 22 || bytes.length > 10 * 1024 * 1024)
    throw Error('Use um ZIP de até 10 MB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
  const invalid = () => { throw Error('ZIP inválido ou incompleto. Recrie o pacote com as referências externas.'); };
  let end = bytes.length - 22;
  for (; end >= Math.max(0, bytes.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === bytes.length) break;
  }
  if (end < Math.max(0, bytes.length - 65557)) invalid();
  const count = u16(end + 10), start = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || count !== u16(end + 8) || count === 65535 || start === 0xffffffff)
    throw Error('Use um ZIP simples, sem ZIP64 nem volumes separados.');
  if (count > 2000) throw Error('O limite do pacote é de 2.000 entradas.');
  if (start + u32(end + 12) !== end) invalid();
  const drawings = [], seen = new Set();
  const decoder = new TextDecoder('utf-8', {fatal:true});
  let cursor = start, total = 0;
  for (let n = 0; n < count; n++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) invalid();
    const size = u16(cursor + 28), offset = u32(cursor + 42), flags = u16(cursor + 8);
    if ((flags & 1) || ![0,8].includes(u16(cursor + 10)))
      throw Error('Use um ZIP sem senha, sem compressão ou com compressão Deflate.');
    total += u32(cursor + 24);
    if (total > 256 * 1024 * 1024) throw Error('O ZIP declara mais de 256 MB de conteúdo.');
    if (!size || cursor + 46 + size > end || offset + 30 > start || u32(offset) !== 0x04034b50 ||
        u16(offset + 26) !== size || offset + 30 + size + u16(offset + 28) + u32(cursor + 20) > start)
      invalid();
    const raw = bytes.subarray(cursor + 46, cursor + 46 + size);
    if (!raw.every((v,i) => v === bytes[offset + 30 + i])) invalid();
    let name;
    try { name = decoder.decode(raw); }
    catch { throw Error('Use nomes de arquivos em UTF-8 ao criar o ZIP.'); }
    const path = name.replace(/\/$/, '');
    if (/[\\:\x00-\x1f]/.test(path) || path.split('/').some(s => !s || s === '.' || s === '..') ||
        seen.has(path.toLowerCase()) || (u32(cursor + 38) >>> 28) === 10)
      throw Error('O ZIP contém caminhos inválidos, repetidos ou links simbólicos.');
    seen.add(path.toLowerCase());
    if (/\.dwg$/i.test(name) && !name.startsWith('__MACOSX/') && !name.split('/').at(-1).startsWith('._'))
      drawings.push(name);
    cursor += 46 + size + u16(cursor + 30) + u16(cursor + 32);
  }
  if (cursor !== end) invalid();
  if (!drawings.length) throw Error('Nenhum desenho DWG encontrado dentro do ZIP.');
  return drawings;
}
