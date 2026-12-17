import {resolveCRS} from './geoReference.js';
import {checkImageSize} from './ortho.js';

// Restricted GeoTIFF reader for orthomosaics. Decode the full-resolution IFD
// only. Allow reduced previews, but never silently drop a transparency mask.
const maxBytes = 10 * 1024 * 1024;
const invalid = 'GeoTIFF incompatível ou incompleto.';
const fallback = ' Exporte um recorte ortorretificado em JPG + JGW.';
function check(ok, reason = invalid) {
  if (!ok) throw Error(reason + fallback);
}

function directory(buffer) {
  const view = new DataView(buffer);
  const little = view.getUint16(0) === 0x4949;
  const short = p => view.getUint16(p, little);
  const long = p => view.getUint32(p, little);
  check((little || short(0) === 0x4d4d) && short(2) === 42);
  function readDirectory(start) {
    check(start >= 8 && start + 2 <= buffer.byteLength);
    const size = short(start);
    check(size <= 256 && start + 6 + size * 12 <= buffer.byteLength);
    const fields = new Map();
    for (let p = start + 2; p < start + 2 + size * 12; p += 12) {
      check(!fields.has(short(p)));
      fields.set(short(p), p);
    }
    check(!fields.has(330));
    return {fields, next:long(start + 2 + size * 12)};
  }
  const {fields, next} = readDirectory(long(4));
  let preview = next;
  for (let depth = 0; preview; depth++) {
    check(depth < 24);
    const child = readDirectory(preview);
    const flag = child.fields.get(254);
    check(flag && short(flag+2) === 4 && long(flag+4) === 1 && long(flag+8) === 1,
      'Use um GeoTIFF de imagem única, sem máscara de transparência.');
    preview = child.next;
  }
  function values(tag, count, types = [3, 4]) {
    const p = fields.get(tag);
    check(p !== undefined);
    const type = short(p + 2), n = long(p + 4);
    check(types.includes(type) && (count === null ? n > 0 && n <= 4096 : n === count));
    const bytes = {3:2, 4:4, 12:8}[type];
    const offset = n * bytes <= 4 ? p + 8 : long(p + 8);
    check(offset + n * bytes <= buffer.byteLength);
    const read = type === 3 ? short : type === 4 ? long : i => view.getFloat64(i, little);
    return Array.from({length:n}, (_, i) => read(offset + bytes * i));
  }
  const has = key => fields.has(key);
  const scalar = (key, defaultValue) => has(key) ? values(key, 1)[0] : defaultValue;
  return {has, scalar, values};
}

function reference({has, values}) {
  const reason = 'Use um GeoTIFF em UTM, com EPSG em metros e norte para cima.';
  check(has(34735) && has(33550) && has(33922) && !has(34264), reason);
  const keys = values(34735, null, [3]);
  check(keys[0] === 1 && keys[1] === 1 && keys.length >= 4 + keys[3] * 4, reason);
  const geo = new Map();
  for (let p = 4; p < 4 + keys[3] * 4; p += 4) {
    const key = keys[p];
    if (![1024, 1025, 3072, 3076].includes(key)) continue;
    check(!geo.has(key) && keys[p+1] === 0 && keys[p+2] === 1, reason);
    geo.set(key, keys[p+3]);
  }
  const epsg = 'EPSG:' + geo.get(3072), raster = geo.get(1025) ?? 1;
  // A defined UTM CRS supplies its own metre unit when the optional key is absent.
  check(geo.get(1024) === 1 && resolveCRS(epsg) && (raster === 1 || raster === 2)
    && (!geo.has(3076) || geo.get(3076) === 9001), reason);
  const [sx, sy] = values(33550, 3, [12]);
  const [i, j, , x, y] = values(33922, 6, [12]);
  // PixelIsArea references a corner, whereas a world file references a centre.
  const offset = raster === 1 ? 0.5 : 0;
  const world = [sx, 0, 0, -sy, x + (offset - i) * sx, y - (offset - j) * sy];
  check(sx > 0 && sy > 0 && world.every(Number.isFinite), reason);
  return {epsg, world};
}

async function inflate(source, size) {
  const dest = new Uint8Array(size);
  // Bound the native inflater's working set as well as its output buffer.
  let start = 0;
  const input = new ReadableStream({
    pull(controller) {
      if (start >= source.length) return controller.close();
      controller.enqueue(source.subarray(start, start + 4096));
      start += 4096;
    }
  });
  const reader = input.pipeThrough(new DecompressionStream('deflate')).getReader();
  let offset = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) break;
      check(value.byteLength <= size - offset);
      dest.set(value, offset);
      offset += value.byteLength;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  check(offset === size);
  return dest;
}

async function rasterData(file) {
  check(file?.size >= 8 && file.size <= maxBytes, 'O GeoTIFF deve ter até 10 MB.');
  const buffer = await file.arrayBuffer();
  check(buffer.byteLength === file.size);
  const tags = directory(buffer);
  const {has, scalar, values} = tags;
  const width = scalar(256), height = scalar(257);
  try { checkImageSize(width, height); } catch (e) { throw Error(e.message + fallback); }
  const compression = scalar(259, 1), predictor = scalar(317, 1);
  check([1,8,32946].includes(compression) && [1,2].includes(predictor),
    'Use GeoTIFF sem compressão ou com Deflate.');
  check(scalar(254, 0) === 0 && !has(42113) && !has(338) && scalar(262) === 2 && scalar(277) === 3 &&
    scalar(274, 1) === 1 && scalar(284, 1) === 1 && scalar(266, 1) === 1 &&
    values(258, 3, [3]).every(v => v === 8) && (!has(339) || values(339, 3, [3]).every(v => v === 1)),
    'Use GeoTIFF RGB de 8 bits, sem transparência nem NoData.');
  const ref = reference(tags);
  const tiled = has(324);
  check(tiled ? !has(273) && !has(279) : !has(322) && !has(323) && !has(325));
  const cols = tiled ? scalar(322) : width;
  const rows = tiled ? scalar(323) : Math.min(height, scalar(278, height));
  check(cols > 0 && cols <= 8192 && rows > 0 && rows <= 8192);
  const across = Math.ceil(width / cols), down = Math.ceil(height / rows), count = across * down;
  check(count <= 8192 && (!tiled || count * cols * rows <= 20000000));
  const offsets = values(tiled ? 324 : 273, count);
  const lengths = values(tiled ? 325 : 279, count);
  check(lengths.reduce((sum, n) => sum + n, 0) <= buffer.byteLength);
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let k = 0; k < count; ++k) {
    const x = k % across * cols, y = Math.floor(k / across) * rows;
    const expected = 3 * cols * (tiled ? rows : Math.min(rows, height - y));
    check(lengths[k] > 0 && offsets[k] >= 8 && offsets[k] + lengths[k] <= buffer.byteLength);
    const source = new Uint8Array(buffer, offsets[k], lengths[k]);
    const block = compression === 1 ? source : await inflate(source, expected);
    check(block.length === expected);
    for (let r = 0; r < rows && y+r < height; ++r) {
      let p = r * cols * 3, dest = ((y+r) * width + x) * 4;
      for (let c = 0; c < cols && x+c < width; ++c) {
        for (let channel = 0; channel < 3; ++channel, ++p) {
          const prev = predictor === 2 && c > 0 ? rgba[dest-4] : 0;
          rgba[dest++] = (block[p] + prev) & 255;
        }
        rgba[dest++] = 255;
      }
    }
  }
  return {...ref, width, height, rgba};
}

export async function readOrthoTiff(file) {
  try {
    return await rasterData(file);
  } catch (e) {
    if (e?.message?.endsWith(fallback)) throw e;
    throw Error(invalid + fallback);
  }
}

export async function decodeOrthoTiff(file) {
  const {epsg, world, width, height, rgba} = await readOrthoTiff(file);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const ctx = canvas.getContext('2d');
    check(ctx, 'Não foi possível converter a ortofoto.');
    ctx.putImageData(new ImageData(rgba, width, height), 0, 0);
    const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    check(png?.size && png.size <= maxBytes, 'A conversão para PNG deve caber em 10 MB.');
    const name = file.name.replace(/\.tiff?$/i, '') + '.png';
    return {file:new File([png], name, {type:'image/png'}), epsg, world};
  } finally {
    canvas.width = 0;
  }
}
