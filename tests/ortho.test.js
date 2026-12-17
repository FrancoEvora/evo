import {test} from 'node:test';
import assert from 'node:assert/strict';
import {checkOrthoCRS,orthoMatrix,readWorld,validateOrthophoto,worldFromBounds} from '../src/ortho.js';
import {retrieveDiaryFile,uploadDiaryFiles} from '../src/diaryFiles.js';

const crs='EPSG:31983',ref={coordinateMode:'meters',minX:500000,minY:7900000,scale:2,ratio:1,metersPerUnit:0.5,crs,
  sourceExtent:[500000,7900000,500100,7900050]};
const northUp={width:200,height:100,source:'world',crs,world:[0.5,0,0,-0.5,500000.25,7900049.75]};

test('Ortofoto: JGW/PGW/TFW/WLD e limites UTM usam o centro do primeiro pixel',async()=>{
  for (const ext of ['jgw','PgW','tfw','WLD']) {
    const sidecar=new File(['\uFEFF5e-1\r\n0\n0\n-0,5\n500000,25\n7900049.75\n'],'mapa.'+ext);
    assert.deepEqual(await readWorld(sidecar),northUp.world);
  }
  assert.deepEqual(worldFromBounds(ref.sourceExtent,200,100),northUp.world);
  assert.deepEqual(orthoMatrix(northUp,ref),[1,0,0,1,60,640]);
  assert.deepEqual(orthoMatrix(northUp,{...ref,minX:499990,scale:1,metersPerUnit:1}),[0.5,0,0,0.5,70,690]);
});

test('Ortofoto: rotação e interseção real do quadrilátero, não do retângulo envolvente',()=>{
  const rotated={...northUp,world:[0.5,0.5,0.5,-0.5,500000.5,7900000]};
  assert.deepEqual(orthoMatrix(rotated,ref),[1,-1,1,1,60,740]);
  assert.throws(()=>orthoMatrix(rotated,ref,[500005,7900095,500010,7900099]),/fora/);
  assert.throws(()=>orthoMatrix(northUp,ref,[510000,7900000,510001,7900100]),/fora/);
  assert.throws(()=>orthoMatrix(northUp,{...ref,crs:'EPSG:31984'}),/UTM/);
  assert.throws(()=>orthoMatrix(northUp,{...ref,crs:null}),/UTM/);
  assert.throws(()=>orthoMatrix(northUp,{...ref,scale:3}),/escala/);
});

test('Ortofoto: bloqueia posições ambíguas, deformadas ou sem escala e dimensões exageradas',async()=>{
  for (const text of ['1 0 0 -1 500000','1 0 0 1 500000 7900000','1 0 0 -1 abc 7900000','1 -1 1 -1 500000 7900000','0 0 0 0 0 0','x'.repeat(4100)])
    await assert.rejects(readWorld(new File([text],'mapa.wld')));
  assert.throws(()=>worldFromBounds(ref.sourceExtent,200,10),/deformar/);
  assert.throws(()=>worldFromBounds(['',0,1,1],1,1),/numéricas/);
  assert.throws(()=>worldFromBounds([1,0,0,1],1,1),/menores/);
  assert.throws(()=>worldFromBounds(ref.sourceExtent,5000,4000),/megapixels/);
  assert.throws(()=>worldFromBounds(ref.sourceExtent,8193,50),/megapixels/);
  assert.throws(()=>checkOrthoCRS('SA-SIR-23S','EPSG:32723'),/GeoTIFF/);
  assert.throws(()=>checkOrthoCRS('SA-SIR-23S','EPSG:31984'),/GeoTIFF/);
  checkOrthoCRS('SA-SIR-23S','EPSG:31983');
});

test('Ortofoto: metadados e arquivo privado com verificação por hash, projeto e conta',async()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64');
  let data;
  const bucket={upload(path,blob){ data=blob;return {}; },download(){ return {data}; }};
  const context={client:{storage:{from(name){ assert.equal(name,'manny-files');return bucket; }}},owner:crypto.randomUUID(),project:crypto.randomUUID()};
  const [file]=await uploadDiaryFiles(context,[{file:new File([png],'obra.png'),kind:'Foto'}]);
  const meta={...northUp,width:1,height:1,file};
  assert.equal(validateOrthophoto(),undefined);
  assert.deepEqual(validateOrthophoto(JSON.parse(JSON.stringify(meta))),meta);
  assert.throws(()=>validateOrthophoto({...meta,file:{...file,path:'https://example.com'}}));
  assert.throws(()=>validateOrthophoto({...meta,file:{...file,kind:'ART'}}));
  assert.throws(()=>validateOrthophoto({...meta,crs:'EPSG:4326'}));
  assert.throws(()=>validateOrthophoto({...meta,source:'geotiff'}));
  await assert.rejects(retrieveDiaryFile({...context,project:crypto.randomUUID()},file),/outra conta/);
  await assert.rejects(retrieveDiaryFile({...context,owner:crypto.randomUUID()},file),/outra conta/);
  assert.equal((await retrieveDiaryFile(context,file)).type,'image/png');
  png[36]^=1;data=new Blob([png]);
  await assert.rejects(retrieveDiaryFile(context,file),/diverge/);
});
