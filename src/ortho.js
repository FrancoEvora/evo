import {resolveCRS, metersToPlan, unprojectGPS} from './geoReference.js';
import {validateDiaryAttachments} from './diaryFiles.js';

export function checkImageSize(width,height) {
  if (![width,height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=8192) || width*height>12_000_000)
    throw Error('Use uma ortofoto de até 12 megapixels e 8.192 pixels por lado.');
}

function number(value) {
  const text=String(value).trim().replace(',','.');
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) || !Number.isFinite(Number(text)))
    throw Error('Informe coordenadas numéricas sem separador de milhar.');
  return Number(text);
}

// World file order is A,D,B,E,C,F. C,F describe the centre of pixel (0,0).
function checkWorld(world) {
  if (!Array.isArray(world)||world.length!==6||!Array.from(world).every(Number.isFinite))
    throw Error('O arquivo de posição precisa de seis coeficientes.');
  const [a,d,b,e,c,f]=world;
  const dx=Math.hypot(a,d),dy=Math.hypot(b,e);
  if (Math.min(dx,dy)<0.00001||Math.max(dx,dy)>1000||a*e-b*d>=-0.01*dx*dy)
    throw Error('Escala ou orientação inválida. Confira a resolução e a posição dos pixels.');
  if (c<0||c>1_000_000||f<0||f>10_000_000)
    throw Error('O arquivo precisa estar em UTM, com coordenadas em metros.');
  return world;
}

export async function readWorld(file) {
  if (!file || !/\.(jgw|jpgw|pgw|pngw|tfw|wld|webpw)$/i.test(file.name)||!file.size||file.size>4096)
    throw Error('Selecione um arquivo de posição JGW, PGW, TFW ou WLD de até 4 KB.');
  return checkWorld((await file.text()).trim().split(/\s+/).map(number));
}

export function worldFromBounds(bounds,width,height) {
  checkImageSize(width,height);
  const [west,south,east,north]=bounds.map(number);
  const dx=(east-west)/width,dy=(north-south)/height;
  if (!(dx>0&&dy>0)) throw Error('Oeste e sul devem ser menores que leste e norte.');
  if (Math.max(dx,dy)>Math.min(dx,dy)*1.05)
    throw Error('Os limites deformariam a imagem. Confira as bordas ou use o arquivo de posição.');
  return checkWorld([dx,0,0,-dy,west+dx/2,north-dy/2]);
}

export function checkOrthoCRS(crs,sourceCrs) {
  const ref=resolveCRS(crs),tiff=resolveCRS(sourceCrs);
  if (!ref||!tiff||ref.code!==crs||tiff.code!==sourceCrs||!sourceCrs.startsWith('EPSG:')||
      (ref.code!==tiff.code&&!(ref.epochUnknown&&tiff.datum==='SIRGAS 2000'&&
      ref.zone===tiff.zone&&ref.hemisphere===tiff.hemisphere)))
    throw Error('A referência do GeoTIFF não corresponde à planta. Reprojete a imagem antes do vínculo.');
}

export function validateOrthophoto(meta) {
  if (meta===undefined) return;
  if (!meta || !['bounds','world','geotiff'].includes(meta.source) ||
      typeof meta.crs!=='string'||resolveCRS(meta.crs)?.code!==meta.crs)
    throw Error('Referência da ortofoto inválida.');
  if (meta.source==='geotiff') checkOrthoCRS(meta.crs,meta.sourceCrs);
  checkImageSize(meta.width,meta.height);
  const [a,d,b,e,c,f]=checkWorld(meta.world);
  if (meta.source==='bounds'&&(a<=0||e>=0||d!==0||b!==0||Math.max(a,-e)>Math.min(a,-e)*1.05))
    throw Error('A calibração manual precisa de pixels proporcionais e norte para cima.');
  unprojectGPS(meta.crs,[c,f]);
  validateDiaryAttachments([meta.file]);
  if (meta.file.kind!=='Foto'||!['image/jpeg','image/png','image/webp'].includes(meta.file.mime))
    throw Error('O vínculo da ortofoto deve apontar para uma imagem.');
  return meta;
}

// Check separation along both map axes and both image normals. A rotated
// raster can miss the site completely even when its bounding boxes overlap.
export function orthoMatrix({width,height,world,crs},ref,extent=ref?.sourceExtent) {
  const code=resolveCRS(ref)?.code;
  const toPlan=pt=>metersToPlan(ref,pt);
  if (!code || code!==crs)
    throw Error('Confirme o mesmo sistema UTM na planta e na ortofoto antes de sobrepor.');
  if (!Array.isArray(extent)||extent.length!==4||!Array.from(extent).every(Number.isFinite)||
      extent[0]>extent[2]||extent[1]>extent[3])
    throw Error('Importe uma planta com limites métricos válidos.');
  checkImageSize(width,height);
  const [a,d,b,e,c,f]=checkWorld(world);
  const x=c-(a+b)/2,y=f-(d+e)/2;
  const [w,s,r,n]=extent;
  const image=[[0,0],[width,0],[0,height],[width,height]].map(([i,j])=>[x+i*a+j*b,y+i*d+j*e]);
  for (const corner of image) unprojectGPS(ref,corner);
  const site=[[w,s],[w,n],[r,s],[r,n]];
  for (const [u,v] of [[1,0],[0,1],[d,-a],[e,-b]]) {
    const dot=([east,north])=>(east-x)*u+(north-y)*v;
    const left=image.map(dot),right=site.map(dot);
    if (Math.max(...left)<=Math.min(...right)||Math.min(...left)>=Math.max(...right))
      throw Error('A ortofoto está fora dos limites da planta. Confira o fuso e as coordenadas.');
  }
  const [x0,y0]=toPlan(image[0]),[x1,y1]=toPlan(image[1]),[x2,y2]=toPlan(image[2]);
  const matrix=[(x1-x0)/width,(y1-y0)/width,(x2-x0)/height,(y2-y0)/height,x0,y0];
  if (!matrix.every(Number.isFinite)||matrix[0]*matrix[3]<=matrix[1]*matrix[2])
    throw Error('Calibração da planta incompatível com a ortofoto.');
  return matrix;
}
