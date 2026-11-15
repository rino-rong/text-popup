import assert from 'node:assert/strict';
import test from 'node:test';
import { createJiti } from 'jiti';
const {PreviewRequestQueue}=await createJiti(import.meta.url).import('../src/preview-request-queue.ts');
function gate(){
 let resolve, reject;
 const promise=new Promise((yes,no)=>{resolve=yes;reject=no});
 return {promise,resolve,reject};
}
test('a slow failing request releases its slot to the latest waiting revision only',async()=>{
 const q=new PreviewRequestQueue(), g=gate(), calls=[];
 const first=q.submit(()=>{calls.push('A');return g.promise});
 const skipped=assert.rejects(q.submit(async()=>{calls.push('B')}),/superseded/);
 const latest=q.submit(async()=>{calls.push('C');return 'latest'});
 assert.deepEqual(calls,['A']);
 const failed=assert.rejects(first,/failed/);g.reject(new Error('failed'));
 await Promise.all([skipped,failed]);assert.equal(await latest,'latest');
 assert.deepEqual(calls,['A','C']);
});
test('clearing unsent work does not release an active slot; independent previews proceed',async()=>{
 const q=new PreviewRequestQueue(), other=new PreviewRequestQueue(), g=gate(), calls=[];
 const active=q.submit(()=>g.promise);
 const stale=assert.rejects(q.submit(async()=>{calls.push('stale')}),/superseded/);
 q.clearPending();await stale;
 const reopened=q.submit(async()=>{calls.push('reopened')});
 await other.submit(async()=>{calls.push('other')});assert.deepEqual(calls,['other']);
 g.resolve();await Promise.all([active,reopened]);assert.deepEqual(calls,['other','reopened']);
});
