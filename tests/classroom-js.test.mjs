import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPages, readInBatches } from '../classroom/assets/js/core/query-pages.js';
import { createQueuedRefresh, bindRefreshLifecycle } from '../classroom/assets/js/core/refresh-lifecycle.js';

const deferred = () => {
  let resolve, reject;
  const promise = new Promise((a,b) => { resolve=a; reject=b; });
  return { promise, resolve, reject };
};
const queryFor = (rows, requests = []) => () => ({
  range: async (start,end) => {
    requests.push([start,end]);
    return { data: rows.slice(start,end+1), error:null };
  }
});
test('pagination does not silently truncate >1000 rows', async () => {
  const rows = Array.from({length:1251},(_,i)=>({id:i}));
  const requests=[];
  assert.deepEqual(await readPages(queryFor(rows,requests)), rows);
  assert.deepEqual(requests, [[0,499],[500,999],[1000,1499]]);
});
test('pagination handles exact boundary and empty data', async () => {
  const rows = Array.from({length:500},(_,i)=>i);
  const requests=[];
  assert.deepEqual(await readPages(queryFor(rows,requests)),rows);
  assert.deepEqual(requests,[[0,499],[500,999]]);
  assert.deepEqual(await readPages(queryFor([])),[]);
});
test('pagination propagates errors instead of returning incomplete results', async () => {
  const error = new Error('network failure');
  await assert.rejects(readPages(()=>({range:async()=>({error})})),error);
  await assert.rejects(readPages(queryFor([]),0),RangeError);
});
test('IN filters deduplicate and split at bounded size', async () => {
  const ids = Array.from({length:221},(_,i)=>i);
  const batches=[];
  const data=await readInBatches([...ids,0,1],batch=>{
    batches.push(batch);
    return queryFor(batch)();
  });
  assert.deepEqual(data,ids);
  assert.deepEqual(batches.map(b=>b.length),[100,100,21]);
  assert.deepEqual(await readInBatches([],()=>{throw Error('unexpected call')}),[]);
});
test('queued refresh joins concurrent requests and preserves one trailing update', async () => {
  const first=deferred(); let calls=0, active=0, maxActive=0;
  const refresh=createQueuedRefresh(async()=>{
    calls++; active++; maxActive=Math.max(maxActive,active);
    if(calls===1) await first.promise;
    active--;
  });
  const a=refresh();
  await Promise.resolve();
  assert.equal(calls,1);
  const b=refresh(), c=refresh();
  assert.equal(a,b); assert.equal(b,c);
  first.resolve();
  await Promise.all([a,b,c]);
  assert.equal(calls,2); assert.equal(maxActive,1);
});
test('queued refresh can recover after a failed request', async () => {
  let calls=0;
  const refresh=createQueuedRefresh(async()=>{if(++calls===1) throw Error('offline');});
  await assert.rejects(refresh(),/offline/);
  await refresh();
  assert.equal(calls,2);
});

test('page lifecycle retains channel for BFCache and removes it on real navigation', async () => {
  const oldWindow=globalThis.window, oldDocument=globalThis.document;
  const fakeWindow=new EventTarget(), fakeDocument=new EventTarget();
  fakeDocument.visibilityState='visible';
  globalThis.window=fakeWindow; globalThis.document=fakeDocument;
  let removed=0, refreshed=0;
  const channel={};
  try {
    bindRefreshLifecycle({removeChannel: async actual=>{assert.equal(actual,channel);removed++;}},channel,()=>{refreshed++;});
    const cached=new Event('pagehide'); Object.defineProperty(cached,'persisted',{value:true});
    fakeWindow.dispatchEvent(cached);
    assert.equal(removed,0);
    const restored=new Event('pageshow'); Object.defineProperty(restored,'persisted',{value:true});
    fakeWindow.dispatchEvent(restored);
    await Promise.resolve(); await Promise.resolve();
    assert.equal(refreshed,1);
    fakeWindow.dispatchEvent(new Event('pagehide'));
    assert.equal(removed,1);
    fakeWindow.dispatchEvent(new Event('focus'));
    await Promise.resolve(); await Promise.resolve();
    assert.equal(refreshed,1);
  } finally {
    if(oldWindow===undefined) delete globalThis.window; else globalThis.window=oldWindow;
    if(oldDocument===undefined) delete globalThis.document; else globalThis.document=oldDocument;
  }
});
