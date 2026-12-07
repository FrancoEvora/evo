import test from 'node:test';
import assert from 'node:assert/strict';
import {validateNativeHeader,inspectNativeFile,nativeSourceMetadata,MAX_NATIVE_BYTES} from '../src/autodesk.js';

const dwg = new TextEncoder().encode('AC1032\0\0');
const rvt = Uint8Array.from([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);
// Header fixtures are not real CAD drawings and must never be called fully validated.
test('DWG intake records only preliminary validation',()=>{
 assert.deepEqual(validateNativeHeader('PROJETO.DWG',dwg,100),{format:'dwg',header:'AC1032',validation:'header-only'});
 assert.equal(validateNativeHeader('modelo.rvt',rvt,100).validation,'header-only');
});
test('renaming a JSON or image to DWG/RVT is rejected',()=>{
 const json = new TextEncoder().encode('{"type":');
 assert.throws(()=>validateNativeHeader('planta.dwg',json,100),/cabeçalho/);
 assert.throws(()=>validateNativeHeader('planta.rvt',dwg,100),/cabeçalho/);
});
test('new engineering sources must be native files within the storage limit',()=>{
 for(const ext of ['geojson','dxf','pdf','ifc','png','json'])assert.throws(()=>validateNativeHeader(`planta.${ext}`,dwg,100),/arquivo original/);
 assert.throws(()=>validateNativeHeader('planta.dwg',dwg,0),/vazio/);
 assert.throws(()=>validateNativeHeader('planta.dwg',dwg,MAX_NATIVE_BYTES+1),/10 MB/);
});
test('checksum identifies original bytes across renames and changes',async()=>{
 const first=await inspectNativeFile(new File([dwg],'a.dwg'));
 const renamed=await inspectNativeFile(new File([dwg],'b.dwg'));
 const changed=await inspectNativeFile(new File([dwg,'different bytes'],'a.dwg'));
 assert.match(first.sha256,/^[a-f0-9]{64}$/);
 assert.equal(first.sha256,renamed.sha256);assert.notEqual(first.sha256,changed.sha256);
});
test('duplicate intake is blocked without overwriting original or creating fake processing state',()=>{
 const inspection={format:'dwg',sha256:'abc',validation:'header-only'};
 const source=nativeSourceMetadata([],'base.dwg',inspection,'roads');
 assert.equal(source.status,'awaiting-integration');assert.equal(source.revision,1);
 const files=[{name:'base.dwg',nativeSource:source}];
 assert.throws(()=>nativeSourceMetadata(files,'renamed.dwg',inspection,'roads'),/já foi recebido/);
 const next=nativeSourceMetadata(files,'BASE.DWG',{...inspection,sha256:'def'},'roads');
 assert.equal(next.revision,2);assert.equal(files[0].nativeSource.sha256,'abc');
});
test('Revit cannot be presented as a Civil 3D road source',()=>{
 assert.throws(()=>nativeSourceMetadata([],'base.rvt',{format:'rvt',sha256:'abc'},'roads'),/DWG/);
 assert.equal(nativeSourceMetadata([],'base.rvt',{format:'rvt',sha256:'abc'},'complementary').role,'complementary');
});
