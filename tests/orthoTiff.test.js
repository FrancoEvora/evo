import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateSync} from 'node:zlib';
import {readOrthoTiff} from '../src/orthoTiff.js';

// Minimal first IFD with two rows and one strip per row. The tiled case
// includes padding on the right and bottom of the image.
function fixture({little=true, tiled=false, compressed=false, edits={}, raster=1,
  unit=9001, projected=31983, extra=false, childType, loop=false}={}) {
  const pixels = [[11, 20, 30, 4, 1, 250], [70, 90, 90, 3, 9, 1]];
  if (extra) pixels[0] = Array(65536).fill(0);
  const parts = (tiled ? [[...pixels[0], 0,0,0, ...pixels[1], ...Array(12).fill(0)]] : pixels)
    .map(p => compressed ? deflateSync(Buffer.from(p)) : Buffer.from(p));
  const positions = parts.map((_, i) => 1024 + (i ? parts[0].length : 0));
  const counts = parts.map(p => p.length);
  const tags = {
    256:[3,2], 257:[3,2], 258:[3,8,8,8], 259:[3,compressed ? 8 : 1],
    262:[3,2], 277:[3,3], 317:[3,compressed ? 2 : 1],
    33550:[12,0.5,0.75,0], 33922:[12,2,3,0,400000,7600000,0],
    34735:[3,1,1,0,4, 1024,0,1,1, 1025,0,1,raster, 3072,0,1,projected, 3076,0,1,unit],
    ...(tiled ? {322:[3,3],323:[3,3],324:[4,...positions],325:[4,...counts]}
      : {273:[4,...positions],278:[3,1],279:[4,...counts]}),
    ...edits
  };
  const bytes = new ArrayBuffer(1024 + counts.reduce((a,b)=>a+b,0));
  const view = new DataView(bytes);
  const short = (p,v) => view.setUint16(p,v,little);
  const long = (p,v) => view.setUint32(p,v,little);
  short(0,little ? 0x4949 : 0x4d4d);
  short(2,42);
  long(4,8);
  short(8,Object.keys(tags).length);
  let offset = 512, pos = 10;
  for (const [tag,[type,...data]] of Object.entries(tags)) {
    short(pos, Number(tag));
    short(pos+2, type);
    long(pos+4, data.length);
    const step = {3:2,4:4,12:8}[type];
    let p = pos+8;
    if (data.length*step > 4) {
      long(pos+8, offset);
      p = offset;
      offset += data.length*step;
    }
    for (const value of data) {
      if (type === 3) short(p,value);
      else if (type === 4) long(p,value);
      else view.setFloat64(p,value,little);
      p += step;
    }
    pos += 12;
  }
  if (childType !== undefined) {
    long(pos, 850);
    short(850, 1);
    short(852, 254);
    short(854, 4);
    long(856, 1);
    long(860, childType);
    long(864, loop ? 850 : 0);
  }
  for (let i=0; i<parts.length; i++) new Uint8Array(bytes).set(parts[i], positions[i]);
  return new File([bytes],'planta.tif',{type:'image/tiff'});
}

test('GeoTIFF RGB usa o centro do pixel e considera o deslocamento do tiepoint', async () => {
  const result = await readOrthoTiff(fixture());
  assert.equal(result.epsg,'EPSG:31983');
  assert.deepEqual(result.world, [0.5,0,0,-0.75,399999.25,7600001.875]);
  assert.deepEqual([...result.rgba], [11,20,30,255,4,1,250,255,70,90,90,255,3,9,1,255]);
});

test('GeoTIFF big-endian com Deflate restaura o preditor por linha e corta as bordas dos blocos', async () => {
  for (const tiled of [false,true]) {
    const result = await readOrthoTiff(fixture({little:false,compressed:true,tiled,raster:2}));
    assert.deepEqual(result.world, [0.5,0,0,-0.75,399999,7600002.25]);
    assert.deepEqual([...result.rgba], [11,20,30,255,15,21,24,255,70,90,90,255,73,99,91,255]);
  }
});

test('GeoTIFF aceita miniaturas e recusa máscara interna, múltiplas páginas e ciclos', async () => {
  const {width} = await readOrthoTiff(fixture({childType:1}));
  assert.equal(width, 2);
  for (const options of [{childType:4}, {childType:2}, {childType:1, loop:true}])
    await assert.rejects(readOrthoTiff(fixture(options)), /JPG \+ JGW/);
});

test('GeoTIFF recusa referências ambíguas, NoData, rotação, bandas e tamanhos inválidos', async () => {
  for (const options of [
    {unit:9002}, {projected:32767}, {projected:4326}, {raster:3}, {compressed:true,extra:true},
    {edits:{42113:[3,0]}}, {edits:{34264:[3,1]}}, {edits:{277:[3,4]}},
    {edits:{256:[3,8193]}}, {edits:{256:[3,5000],257:[3,3000]}},
    {edits:{33550:[12,-1,1,0]}}, {edits:{259:[3,5]}},
    {edits:{273:[4,0xffffffff,50]}}, {edits:{278:[4,0]}}
  ]) await assert.rejects(readOrthoTiff(fixture(options)), /JPG \+ JGW/);
  await assert.rejects(readOrthoTiff(fixture().slice(0,60)), /JPG \+ JGW/);
  await assert.rejects(readOrthoTiff({size:10485761}), /10 MB/);
});
