import assert from 'node:assert/strict';
import test from 'node:test';
import { inflateRawSync } from 'node:zlib';
import { createJiti } from 'jiti';
const {serverDiagramUrl,serverResponseError}=await createJiti(import.meta.url).import('../src/compare-server.ts');
test('server URL round-trips UTF-8 and preserves the configured base path and query',async()=>{
 const source='@startuml\n甲 -> 乙: 测试\n@enduml';
 for(const dark of [true,false]){
  const url=new URL(await serverDiagramUrl('https://example.invalid/custom/path/?mode=test',source,dark));
  assert.equal(url.origin,'https://example.invalid');assert.equal(url.search,'?mode=test');
  assert.ok(url.pathname.startsWith('/custom/path/'+(dark?'dsvg':'svg')+'/'));
  const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  const b64=Array.from(url.pathname.split('/').at(-1),c=>'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[alphabet.indexOf(c)]).join('');
  assert.equal(inflateRawSync(Buffer.from(b64,'base64')).toString(),source);
 }
});
test('reject HTTP and explicit error metadata, even on an HTTP 200 response',()=>{
 assert.match(serverResponseError(400,{}),/400/);assert.match(serverResponseError(200,{'X-PlantUML-Diagram-Error':'Syntax Error'}),/Syntax Error/);assert.equal(serverResponseError(200,{}),null);
});
