import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { readPages, readInBatches } from '../classroom/assets/js/core/query-pages.js';
import { createQueuedRefresh, bindRefreshLifecycle } from '../classroom/assets/js/core/refresh-lifecycle.js';
import { createRealtimeStatusHandler } from '../classroom/assets/js/core/realtime-status.js';
import { readMembershipWithRetry } from '../classroom/assets/js/core/membership-verification.js';
import { createStudentMaterialsRealtimeChannels } from '../classroom/assets/js/student-materials-realtime.js';
import { createStudentCalendarRealtimeChannels } from '../classroom/assets/js/student-calendar-realtime.js';
import { validateWorkspacePayload } from '../classroom/assets/js/core/workspace-realtime.js';
import { createFairTimeSession, createFairTimeDisplayClock, createFairTimeFinalizer } from '../classroom/assets/js/core/fair-time.js';

const subscriptionPageSource = readFileSync(new URL('../classroom/teacher-subscription.html', import.meta.url), 'utf8');
const subscriptionCheckoutSource = readFileSync(new URL('../supabase/functions/create-teacher-subscription-checkout/index.ts', import.meta.url), 'utf8');

const subscriptionWebhookSource = readFileSync(new URL('../supabase/functions/stripe-teacher-subscription-webhook/index.ts', import.meta.url), 'utf8');
const subscriptionCurrencyMigration = readFileSync(new URL('../supabase/migrations/20261222121937_add_teacher_subscription_currency.sql', import.meta.url), 'utf8');
const subscriptionAccessMigration = readFileSync(new URL('../supabase/migrations/20261222124333_grant_teacher_subscription_read_access.sql', import.meta.url), 'utf8');

test('teacher subscription prices switch by interface language and Checkout currency', () => {
  for (const [nok, eurCents] of [[11900, 1117], [17900, 1680], [34900, 3276]]) {
    assert.ok(subscriptionCheckoutSource.includes(`nokAmount: ${nok}`), `missing NOK amount ${nok}`);
    assert.ok(subscriptionCheckoutSource.includes(`eurAmount: ${eurCents}`), `missing EUR amount ${eurCents}`);
  }
  assert.ok(subscriptionPageSource.includes('const selectedCurrency = () => currentLanguage() === "no" ? "NOK" : "EUR"'));
  assert.ok(subscriptionPageSource.includes('formatPlanPrice'));
  assert.ok(subscriptionPageSource.includes('currency: selectedCurrency().toLowerCase()'));
  assert.ok(subscriptionPageSource.includes('.select("plan_key,status,currency,trial_end,current_period_end,cancel_at_period_end")'));
  assert.ok(subscriptionCheckoutSource.includes('const currency = body.currency === undefined ? "nok" : body.currency'));
  assert.ok(subscriptionCheckoutSource.includes('"line_items[0][price_data][currency]": currency'));
  assert.ok(subscriptionCheckoutSource.includes('teacher-subscription-v2-${currency}-'));
  assert.ok(!subscriptionCheckoutSource.includes('"line_items[0][price_data][currency]": "usd"'));
  assert.ok(subscriptionWebhookSource.includes('price?.currency'));
  assert.ok(subscriptionWebhookSource.includes('update.currency = checkoutCurrency'));
  assert.ok(subscriptionPageSource.includes('data.currency === "eur" ? "EUR" : data.currency === "nok" ? "NOK" : selectedCurrency()'));
  assert.ok(subscriptionCurrencyMigration.includes("add column if not exists currency text"));
  assert.ok(subscriptionCurrencyMigration.includes("currency in ('nok', 'eur')"));
  assert.ok(subscriptionAccessMigration.includes('grant select ('));
  for (const column of ['studio_id','plan_key','status','currency','trial_end','current_period_end','cancel_at_period_end']) {
    assert.ok(subscriptionAccessMigration.includes(column), `subscription read grant is missing ${column}`);
  }
  assert.ok(subscriptionAccessMigration.includes('to authenticated'));
  assert.ok(!subscriptionAccessMigration.includes('stripe_customer_id'));
  assert.ok(!subscriptionAccessMigration.includes('stripe_subscription_id'));
  assert.ok(!subscriptionPageSource.includes('$7'));
  assert.ok(!subscriptionPageSource.includes('$15'));
  assert.ok(!subscriptionPageSource.includes('$29'));
});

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


test('Realtime status handler classifies all supported channel states consistently', () => {
  const events = [];
  const handler = createRealtimeStatusHandler({
    onConnected: event => events.push(['connected', event.status]),
    onDisconnected: event => events.push(['disconnected', event.status]),
    onOther: event => events.push(['other', event.status])
  });
  assert.equal(handler('SUBSCRIBED'), 'connected');
  for (const status of ['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']) {
    assert.equal(handler(status), 'disconnected');
  }
  assert.equal(handler('JOINING'), 'other');
  assert.deepEqual(events, [
    ['connected', 'SUBSCRIBED'],
    ['disconnected', 'CHANNEL_ERROR'],
    ['disconnected', 'TIMED_OUT'],
    ['disconnected', 'CLOSED'],
    ['other', 'JOINING']
  ]);
});

test('membership verification retries a transient error immediately and returns the active row', async () => {
  let calls = 0;
  const waits = [];
  const membership = { id: 'member-1', status: 'active' };
  const result = await readMembershipWithRetry(async () => {
    calls += 1;
    if (calls === 1) return { data: null, error: Error('temporary network error') };
    return { data: membership, error: null };
  }, { wait: async delay => waits.push(delay) });
  assert.equal(result, membership);
  assert.equal(calls, 2);
  assert.deepEqual(waits, [0]);
});

test('membership verification does not turn repeated network errors into a revoked membership', async () => {
  let calls = 0;
  const waits = [];
  await assert.rejects(
    readMembershipWithRetry(async () => {
      calls += 1;
      return { data: null, error: Error('offline') };
    }, { wait: async delay => waits.push(delay) }),
    /offline/
  );
  assert.equal(calls, 4);
  assert.deepEqual(waits, [0, 400, 1200]);
});

test('page lifecycle refreshes immediately when the browser reports network recovery', async () => {
  const oldWindow=globalThis.window, oldDocument=globalThis.document;
  const fakeWindow=new EventTarget(), fakeDocument=new EventTarget();
  fakeDocument.visibilityState='visible';
  globalThis.window=fakeWindow; globalThis.document=fakeDocument;
  let removed=0, refreshed=0, online=0, offline=0;
  const channel={};
  try {
    bindRefreshLifecycle(
      {removeChannel: async actual=>{assert.equal(actual,channel);removed++;}},
      channel,
      ()=>{refreshed++;},
      {onOnline:()=>{online++;},onOffline:()=>{offline++;}}
    );
    fakeWindow.dispatchEvent(new Event('offline'));
    assert.equal(offline,1);
    fakeWindow.dispatchEvent(new Event('online'));
    await Promise.resolve(); await Promise.resolve();
    assert.equal(online,1);
    assert.equal(refreshed,1);
    fakeWindow.dispatchEvent(new Event('pagehide'));
    assert.equal(removed,1);
  } finally {
    if(oldWindow===undefined) delete globalThis.window; else globalThis.window=oldWindow;
    if(oldDocument===undefined) delete globalThis.document; else globalThis.document=oldDocument;
  }
});


test('student material change listeners isolate studio filters from per-student read filters', () => {
  const channels = [];
  const client = {
    channel(name) {
      const channel = { name, handlers: [], statusHandler: null };
      channel.on = (type, filter, callback) => {
        channel.handlers.push({ type, filter, callback });
        return channel;
      };
      channel.subscribe = handler => {
        channel.statusHandler = handler;
        return channel;
      };
      channels.push(channel);
      return channel;
    }
  };
  const refresh = () => {};
  const [materials, reads] = createStudentMaterialsRealtimeChannels(client, {
    studioId: 'studio-123',
    studentId: 'student-456',
    onRefresh: refresh
  });

  assert.equal(channels.length, 2);
  assert.equal(materials, channels[0]);
  assert.equal(reads, channels[1]);
  assert.notEqual(materials.name, reads.name);
  assert.deepEqual(materials.handlers.map(item => ({
    type: item.type,
    table: item.filter.table,
    filter: item.filter.filter
  })), [
    { type: 'postgres_changes', table: 'classroom_materials', filter: 'studio_id=eq.studio-123' },
    { type: 'postgres_changes', table: 'classroom_material_assignments', filter: 'studio_id=eq.studio-123' }
  ]);
  assert.deepEqual(reads.handlers.map(item => ({
    type: item.type,
    table: item.filter.table,
    filter: item.filter.filter
  })), [
    { type: 'postgres_changes', table: 'student_material_reads', filter: 'student_profile_id=eq.student-456' }
  ]);
});

test('page lifecycle removes every channel in a grouped subscription on real navigation', async () => {
  const oldWindow=globalThis.window, oldDocument=globalThis.document;
  const fakeWindow=new EventTarget(), fakeDocument=new EventTarget();
  fakeDocument.visibilityState='visible';
  globalThis.window=fakeWindow; globalThis.document=fakeDocument;
  const channels=[{},{}], removed=[];
  try {
    bindRefreshLifecycle({removeChannel:async channel=>removed.push(channel)},channels,()=>{});
    const cached=new Event('pagehide'); Object.defineProperty(cached,'persisted',{value:true});
    fakeWindow.dispatchEvent(cached);
    assert.equal(removed.length,0);
    fakeWindow.dispatchEvent(new Event('pagehide'));
    assert.deepEqual(removed,channels);
  } finally {
    if(oldWindow===undefined) delete globalThis.window; else globalThis.window=oldWindow;
    if(oldDocument===undefined) delete globalThis.document; else globalThis.document=oldDocument;
  }
});


test('Fair Time pauses outside the server window and schedules one retry at the opening boundary', async () => {
  let currentTime = Date.parse('2026-12-18T10:00:00.000Z');
  const lessonStartsAt = new Date(currentTime + 30 * 60 * 1000).toISOString();
  const actions = [];
  const statuses = [];
  let nextId = 0;
  const intervals = new Map();
  const timeouts = new Map();
  const schedule = (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; };
  const cancel = id => intervals.delete(id);
  const scheduleTimeout = (fn, ms) => { const id = ++nextId; timeouts.set(id, { fn, ms }); return id; };
  const cancelTimeout = id => timeouts.delete(id);
  const client = {
    rpc: async (_name, args) => {
      actions.push(args.p_action);
      if (actions.length === 1) return { data: null, error: { code: '23514', message: 'FAIR_TIME_OUTSIDE_WINDOW' } };
      return { data: { actual_ms: 0, planned_ms: 3600000, both_active: false }, error: null };
    }
  };
  const session = createFairTimeSession({
    client, lessonId: 'lesson-1', lessonStartsAt,
    onStatus: status => statuses.push(status),
    makeId: () => 'connection-1',
    now: () => currentTime,
    schedule, cancel, scheduleTimeout, cancelTimeout
  });

  session.start();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.deepEqual(actions, ['join']);
  assert.ok(statuses.includes('scheduled'));
  assert.equal(intervals.size, 0);
  assert.equal(timeouts.size, 1);
  const [retryId, retry] = [...timeouts.entries()][0];
  assert.equal(retry.ms, 15 * 60 * 1000 + 1500);

  currentTime = Date.parse(lessonStartsAt) - 15 * 60 * 1000 + 1500;
  timeouts.delete(retryId);
  retry.fn();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.deepEqual(actions, ['join', 'join']);
  assert.equal(intervals.size, 1);

  await session.stop();
  assert.deepEqual(actions, ['join', 'join', 'leave']);
  assert.equal(timeouts.size, 0);
  assert.equal(intervals.size, 0);
});

test('Fair Time does not retry or send leave after the allowed window has ended', async () => {
  let calls = 0;
  let nextId = 0;
  const intervals = new Map();
  const timeouts = new Map();
  const schedule = (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; };
  const cancel = id => intervals.delete(id);
  const scheduleTimeout = (fn, ms) => { const id = ++nextId; timeouts.set(id, { fn, ms }); return id; };
  const cancelTimeout = id => timeouts.delete(id);
  const now = Date.parse('2026-12-18T15:00:00.000Z');
  const client = {
    rpc: async () => { calls++; return { data: null, error: { code: '23514', message: 'FAIR_TIME_OUTSIDE_WINDOW' } }; }
  };
  const session = createFairTimeSession({
    client,
    lessonId: 'lesson-2',
    lessonStartsAt: '2026-12-18T10:00:00.000Z',
    makeId: () => 'connection-2',
    now: () => now,
    schedule, cancel, scheduleTimeout, cancelTimeout
  });

  session.start();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  session.start();
  await session.stop();

  assert.equal(calls, 1);
  assert.equal(timeouts.size, 0);
  assert.equal(intervals.size, 0);
});


test('Fair Time does not send a leave request when an active session expires outside the server window', async () => {
  let calls = 0;
  let nextId = 0;
  const intervals = new Map();
  const timeouts = new Map();
  const schedule = (fn, ms) => { const id = ++nextId; intervals.set(id, { fn, ms }); return id; };
  const cancel = id => intervals.delete(id);
  const scheduleTimeout = (fn, ms) => { const id = ++nextId; timeouts.set(id, { fn, ms }); return id; };
  const cancelTimeout = id => timeouts.delete(id);
  const client = {
    rpc: async (_name, args) => {
      calls++;
      if (args.p_action === 'join') return { data: { actual_ms: 0, planned_ms: 3600000, both_active: false }, error: null };
      return { data: null, error: { code: '23514', message: 'FAIR_TIME_OUTSIDE_WINDOW' } };
    }
  };
  const session = createFairTimeSession({
    client,
    lessonId: 'lesson-3',
    lessonStartsAt: '2026-12-18T10:00:00.000Z',
    makeId: () => 'connection-3',
    now: () => Date.parse('2026-12-18T15:00:00.000Z'),
    schedule, cancel, scheduleTimeout, cancelTimeout
  });

  session.start();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(calls, 1);
  const heartbeat = [...intervals.values()][0];
  heartbeat.fn();
  for (let i = 0; i < 10; i++) await Promise.resolve();
  assert.equal(calls, 2);
  assert.equal(intervals.size, 0);
  assert.equal(timeouts.size, 0);

  await session.stop();
  assert.equal(calls, 2);
});


test('Fair Time display interpolates from the shared server timestamp once per second', () => {
  let current=1000000, nextId=0;
  const timers=new Map();
  const schedule=(fn,ms)=>{const id=++nextId;timers.set(id,{fn,ms});return id;};
  const cancel=id=>timers.delete(id);
  const updates=[];
  const clock=createFairTimeDisplayClock({now:()=>current,schedule,cancel,onUpdate:value=>updates.push(value)});
  clock.update({actual_ms:5000,planned_ms:1800000,both_active:true,server_now:new Date(current).toISOString(),_serverOffsetMs:0});
  clock.start();
  assert.equal(timers.size,1);
  current+=3000;
  [...timers.values()][0].fn();
  assert.equal(updates.at(-1).actual_ms,8000);
  clock.pause();
  current+=5000;
  assert.equal(clock.actualMs,8000);
  clock.stop();
  assert.equal(timers.size,0);
});

test('Fair Time display freezes without both active presence and caps interpolation at one heartbeat', () => {
  let current=2000000, nextId=0;
  const timers=new Map();
  const schedule=(fn,ms)=>{const id=++nextId;timers.set(id,{fn,ms});return id;};
  const cancel=id=>timers.delete(id);
  const clock=createFairTimeDisplayClock({now:()=>current,schedule,cancel,maxProjectionMs:10000});
  clock.update({actual_ms:12000,planned_ms:1800000,both_active:false,server_now:new Date(current).toISOString()});
  assert.equal(clock.actualMs,12000);
  clock.update({actual_ms:12000,planned_ms:1800000,both_active:true,server_now:new Date(current).toISOString(),_serverOffsetMs:0});
  current+=25000;
  assert.equal(clock.actualMs,22000);
  clock.update({actual_ms:22000,planned_ms:1800000,both_active:false,server_now:new Date(current).toISOString()});
  current+=5000;
  assert.equal(clock.actualMs,22000);
});


test('Fair Time finalizer keeps polling until the server confirms both participants have left', async () => {
  let now=1000,nextId=0,calls=0;
  const timers=new Map(),updates=[];
  const scheduleTimeout=(fn,ms)=>{const id=++nextId;timers.set(id,{fn,ms});return id;};
  const cancelTimeout=id=>timers.delete(id);
  const client={rpc:async()=>({data:{actual_ms:12000,planned_ms:1800000,finalized:++calls===3},error:null})};
  const finalizer=createFairTimeFinalizer({client,lessonId:'lesson-1',interval:2000,maxWait:10000,now:()=>now,scheduleTimeout,cancelTimeout,onUpdate:value=>updates.push(value)});
  finalizer.start();
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls,1);
  assert.equal(updates[0].finalized,false);
  const first=[...timers.values()][0];timers.clear();now+=2000;first.fn();
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls,2);
  const second=[...timers.values()][0];timers.clear();now+=2000;second.fn();
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(calls,3);
  assert.equal(updates.at(-1).finalized,true);
  assert.equal(finalizer.running,false);
  assert.equal(timers.size,0);
});

test('Fair Time finalizer reports pending when the other participant does not leave before timeout', async () => {
  let now=1000,nextId=0;
  const timers=new Map(),updates=[];
  const scheduleTimeout=(fn,ms)=>{const id=++nextId;timers.set(id,{fn,ms});return id;};
  const cancelTimeout=id=>timers.delete(id);
  const finalizer=createFairTimeFinalizer({
    client:{rpc:async()=>({data:{actual_ms:5000,planned_ms:1800000,finalized:false},error:null})},
    lessonId:'lesson-2',interval:2000,maxWait:1000,now:()=>now,scheduleTimeout,cancelTimeout,onUpdate:value=>updates.push(value)
  });
  finalizer.start();
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(updates.at(-1).finalized,false);
  assert.equal(timers.size,1);
  const pending=[...timers.values()][0];
  timers.clear();
  now+=2000;
  pending.fn();
  for(let i=0;i<10;i++)await Promise.resolve();
  assert.equal(timers.size,0);
  assert.equal(finalizer.running,false);
  assert.equal(updates.at(-1).timed_out,true);
});


test('PDF document selection and state restoration accept only the expected room participant', () => {
  const localId='11111111-1111-4111-8111-111111111111';
  const remoteId='22222222-2222-4222-8222-222222222222';
  const materialId='33333333-3333-4333-8333-333333333333';
  const base={userId:remoteId,role:'student',materialId,pageNumber:2};
  const context={localId,remoteId,remoteRole:'student',lessonId:'44444444-4444-4444-8444-444444444444'};
  assert.equal(validateWorkspacePayload('pdf-open',base,context),true);
  assert.equal(validateWorkspacePayload('pdf-state',base,context),true);
  assert.equal(validateWorkspacePayload('pdf-state-request',{userId:remoteId,role:'student'},context),true);
  assert.equal(validateWorkspacePayload('pdf-state',{...base,role:'teacher'},context),false);
  assert.equal(validateWorkspacePayload('pdf-state',{...base,materialId:'bad-id'},context),false);
});

test('student calendar realtime channels isolate student filters from the studio-only ledger filter', () => {
  const channels = [];
  const client = {
    channel(name) {
      const channel = { name, handlers: [], statusHandler: null };
      channel.on = (type, filter, callback) => {
        channel.handlers.push({ type, filter, callback });
        return channel;
      };
      channel.subscribe = handler => {
        channel.statusHandler = handler;
        return channel;
      };
      channels.push(channel);
      return channel;
    }
  };
  const refresh = () => {};
  const [student, ledger] = createStudentCalendarRealtimeChannels(client, {
    studentId: 'student-456',
    studioId: 'studio-123',
    onRefresh: refresh
  });

  assert.equal(channels.length, 2);
  assert.equal(student, channels[0]);
  assert.equal(ledger, channels[1]);
  assert.deepEqual(student.handlers.map(item => ({
    table: item.filter.table,
    filter: item.filter.filter
  })), [
    { table: 'lessons', filter: 'student_profile_id=eq.student-456' },
    { table: 'lesson_packages', filter: 'student_profile_id=eq.student-456' },
    { table: 'student_notifications', filter: 'student_profile_id=eq.student-456' }
  ]);
  assert.deepEqual(ledger.handlers.map(item => ({
    table: item.filter.table,
    filter: item.filter.filter
  })), [
    { table: 'lesson_package_ledger', filter: 'studio_id=eq.studio-123' }
  ]);
});

test('student realtime fixes use fresh page and helper module cache keys', () => {
  const materialsPage = readFileSync(new URL('../classroom/student-materials.html', import.meta.url), 'utf8');
  const materialsModule = readFileSync(new URL('../classroom/assets/js/student-materials-live.js', import.meta.url), 'utf8');
  const calendarPage = readFileSync(new URL('../classroom/student-calendar.html', import.meta.url), 'utf8');
  const calendarModule = readFileSync(new URL('../classroom/assets/js/student-calendar-live.js', import.meta.url), 'utf8');
  assert.match(materialsPage, /student-materials-live\.js\?v=20261220-realtime-filter-fix1/);
  assert.match(materialsModule, /student-materials-realtime\.js\?v=20261220-realtime-filter-fix1/);
  assert.match(calendarPage, /student-calendar-live\.js\?v=20270101-financial-audit1/);
  assert.match(calendarModule, /student-calendar-realtime\.js\?v=20261220-realtime-split1/);
});

test('student and teacher workspace logos route to the matching role dashboard', () => {
  const profilePages = [
    'classroom/dashboard.html',
    'classroom/student-calendar.html',
    'classroom/student-lesson-room.html',
    'classroom/student-materials.html',
    'classroom/student-messages.html',
    'classroom/settings.html',
    'classroom/help-support.html',
    'classroom/teacher-dashboard.html',
    'classroom/teacher-calendar.html',
    'classroom/teacher-materials.html',
    'classroom/teacher-messages.html',
    'classroom/teacher-packages.html',
    'classroom/teacher-revenue.html',
    'classroom/teacher-settings.html',
    'classroom/teacher-students.html',
    'classroom/teacher-subscription.html'
  ];

  for (const page of profilePages) {
    const html = readFileSync(new URL('../' + page, import.meta.url), 'utf8');
    const brand = html.match(/<a\b[^>]*class=["'][^"']*\bbrand-mark\b[^"']*["'][^>]*>/);
    assert.ok(brand, page + ' must contain a workspace logo link');
    const expectedDashboard = page.includes('/teacher-')
      ? 'href="./teacher-dashboard.html#overview"'
      : 'href="./dashboard.html#overview"';
    assert.ok(brand[0].includes(expectedDashboard), page + ' logo must return to the matching role dashboard');
    assert.doesNotMatch(brand[0], /data-classroom-logout|signout-link|teacher-profile-logout/);
  }

  const publicLanding = readFileSync(new URL('../classroom/index.html', import.meta.url), 'utf8');
  const publicBrand = publicLanding.match(/<a\b[^>]*class=["'][^"']*\bbrand-mark\b[^"']*["'][^>]*>/);
  assert.ok(publicBrand);
  assert.ok(publicBrand[0].includes('href="./index.html"') || publicBrand[0].includes("href='./index.html'"));
});

test('student message preview uses the warm bronze palette in dark mode', () => {
  const page = readFileSync(new URL('../classroom/dashboard.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../classroom/assets/css/student-dashboard-refinement.css', import.meta.url), 'utf8');

  assert.ok(page.includes('student-dashboard-refinement.css?v=20261220-student-stat-links1'));
  assert.ok(css.includes(':root[data-theme="dark"] .student-dashboard .student-message-preview-row'));
  assert.ok(css.includes('background:linear-gradient(110deg,#393126,#302b24)'));
  assert.ok(css.includes(':root[data-theme="dark"] .student-dashboard .student-message-preview-row:hover'));
  assert.ok(css.includes('background:linear-gradient(110deg,#443a2d,#393126)'));
  assert.ok(css.includes(':root[data-theme="dark"] .student-dashboard .student-message-preview-avatar'));
  assert.ok(css.includes('background:#403729'));
  assert.ok(css.includes('color:#e0c79f'));
  assert.ok(css.includes(':root[data-theme="dark"] .student-dashboard .student-message-preview-meta'));
});

test('student overview metric cards navigate to the relevant classroom sections', () => {
  const page = readFileSync(new URL('../classroom/dashboard.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../classroom/assets/css/student-dashboard-refinement.css', import.meta.url), 'utf8');
  const cardMarker = '<a class="stat-card student-empty-metric student-stat-card-link"';
  const cardLinks = page.split(cardMarker).slice(1).map(fragment => cardMarker + fragment.split('>')[0] + '>');

  assert.equal(cardLinks.length, 4, 'all four student overview metrics must be links');
  assert.ok(cardLinks[0].includes('href="./student-calendar.html#studentCalendarGrid"'));
  assert.ok(cardLinks[0].includes('aria-label="Åpne undervisningskalenderen"'));
  assert.ok(cardLinks[1].includes('href="./student-calendar.html#studentCalendarGrid"'));
  assert.ok(cardLinks[1].includes('aria-label="Se gjennomførte undervisningstimer i kalenderen"'));
  assert.ok(cardLinks[2].includes('href="./student-materials.html"'));
  assert.ok(cardLinks[2].includes('aria-label="Åpne læringsmateriell"'));
  assert.ok(cardLinks[3].includes('href="./student-messages.html"'));
  assert.ok(cardLinks[3].includes('aria-label="Åpne meldingene dine"'));

  const calendar = readFileSync(new URL('../classroom/student-calendar.html', import.meta.url), 'utf8');
  assert.ok(calendar.includes('id="studentCalendarGrid"'));
  assert.ok(calendar.includes('Se alle planlagte og tidligere undervisningstimer'));
  assert.ok(page.includes('student-dashboard-refinement.css?v=20261220-student-stat-links1'));
  assert.ok(css.includes('.student-dashboard .student-stat-card-link:focus-visible'));
  assert.ok(css.includes('text-decoration:none'));
});

test('student messages show the active teacher profile avatar and remove the redundant inbox note', () => {
  const page = readFileSync(new URL('../classroom/student-messages.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../classroom/assets/css/student-messages.css', import.meta.url), 'utf8');
  const script = readFileSync(new URL('../classroom/assets/js/student-messages-live.js', import.meta.url), 'utf8');
  const migration = readFileSync(new URL('../supabase/migrations/20261220174643_get_student_teacher_avatar_path.sql', import.meta.url), 'utf8');

  assert.doesNotMatch(page, /student-inbox-note/);
  assert.equal((page.match(/data-avatar-state="loading"/g) || []).length, 2);
  assert.ok(page.includes('student-messages.css?v=20261220-teacher-avatar1'));
  assert.ok(page.includes('student-messages-live.js?v=20261220-teacher-avatar1'));

  assert.ok(script.includes('"get_student_teacher_avatar_path"'));
  assert.ok(script.includes('p_studio_id: state.studioId'));
  assert.ok(script.includes('supabase.storage.from("teacher-avatars").getPublicUrl(path)'));
  assert.ok(script.includes('await loadTeacherAvatar();'));
  assert.ok(script.includes('node.dataset.avatarState = "fallback"'));

  assert.ok(css.includes('.student-messages-workspace .teacher-avatar img'));
  assert.ok(css.includes(':root[data-theme="dark"] .student-messages-workspace .teacher-avatar'));

  assert.ok(migration.includes('security definer'));
  assert.ok(migration.includes("set search_path = ''"));
  assert.ok(migration.includes('student_member.user_id = (select auth.uid())'));
  assert.ok(migration.includes("student_member.role = 'student'"));
  assert.ok(migration.includes("student_member.status = 'active'"));
  assert.ok(migration.includes("staff_member.role in ('owner', 'teacher')"));
  assert.ok(migration.includes('revoke all on function public.get_student_teacher_avatar_path(uuid) from public'));
  assert.ok(migration.includes('grant execute on function public.get_student_teacher_avatar_path(uuid) to authenticated'));
});

test('teacher dashboard hides decorative navigation arrows on mobile only', () => {
  const page = readFileSync(new URL('../classroom/teacher-dashboard.html', import.meta.url), 'utf8');
  const script = readFileSync(new URL('../classroom/assets/js/teacher-dashboard-live.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../classroom/assets/css/teacher-dashboard.css', import.meta.url), 'utf8');

  assert.ok(page.includes('>Administrer elever</a>'));
  assert.ok(!page.includes('Administrer elever <span class="teacher-link-arrow"'));
  assert.ok(page.includes('>Administrer / oppgrader plan</a>'));
  assert.ok(!page.includes('Administrer / oppgrader plan <span class="teacher-link-arrow"'));
  const language = readFileSync(new URL('../classroom/assets/js/language.js', import.meta.url), 'utf8');
  assert.ok(language.includes('"Administrer elever": "Керувати учнями"'));
  assert.ok(language.includes('"Administrer elever": "Управлять учениками"'));
  assert.ok(language.includes('"Administrer elever":"Manage students"'));
  assert.ok(!page.includes('class="teacher-primary-button" href="./teacher-students.html">Administrer elever <span'));
  assert.ok(!page.includes('class="teacher-plan-manage-link" href="./teacher-subscription.html">Administrer / oppgrader plan <span'));
  assert.ok(script.includes('<span class="teacher-link-arrow" aria-hidden="true">↗</span>'));
  assert.match(css, /@media\s*\(max-width:\s*720px\)[\s\S]*?\.teacher-link-arrow\s*\{\s*display:\s*none/);
  assert.ok(css.includes('.teacher-students-panel .teacher-link-arrow'));
});


test('teacher student package balances translate dynamic labels and use the selected locale for minutes', () => {
  const roster = readFileSync(new URL('../classroom/assets/js/student-roster.js', import.meta.url), 'utf8');
  const language = readFileSync(new URL('../classroom/assets/js/language.js', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../classroom/teacher-students.html', import.meta.url), 'utf8');
  const packageTime = readFileSync(new URL('../classroom/assets/js/core/package-time.js', import.meta.url), 'utf8');
  assert.ok(roster.includes('window.classroomTranslateText?.(value)'));
  assert.ok(roster.includes('translateRosterText("igjen")'));
  assert.ok(roster.includes('translateRosterText("planlagt")'));
  assert.ok(roster.includes('translateRosterText("Overtrukket")'));
  assert.ok(roster.includes('formatPackageTime(milliseconds, window.classroomLocale?.())'));
  assert.ok(language.includes('"planlagt": "planned"'));
  assert.ok(language.includes('"planlagt": "заплановано"'));
  assert.ok(language.includes('"planlagt": "запланировано"'));
  assert.ok(packageTime.includes('language.startsWith("uk") ? "хв"'));
  assert.ok(page.includes('language.js?v=20261222-roster-joined-i18n1'));
  assert.ok(page.includes('student-roster.js?v=20261222-roster-joined-i18n1'));
});


test('teacher student roster count is translated for singular, plural and filtered states', () => {
  const roster = readFileSync(new URL('../classroom/assets/js/student-roster.js', import.meta.url), 'utf8');
  const language = readFileSync(new URL('../classroom/assets/js/language.js', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../classroom/teacher-students.html', import.meta.url), 'utf8');
  assert.ok(roster.includes('window.classroomTranslateText?.(countTemplate)'));
  assert.ok(roster.includes('Viser {count} av {total} elever'));
  assert.ok(language.includes('"Viser {count} elev": "Показано {count} учня"'));
  assert.ok(language.includes('"Viser {count} elever": "Показано {count} учнів"'));
  assert.ok(language.includes('"Viser {count} elev": "Показан {count} ученик"'));
  assert.ok(language.includes('"Viser {count} elever": "Показано {count} учеников"'));
  assert.ok(language.includes('"Viser {count} elev": "Showing {count} student"'));
  assert.ok(language.includes('"Viser {count} elever": "Showing {count} students"'));
  assert.ok(page.includes('student-roster.js?v=20261222-roster-joined-i18n1'));
  assert.ok(page.includes('language.js?v=20261222-roster-joined-i18n1'));
});


test('teacher student joined date prefix is translated in every supported language', () => {
  const roster = readFileSync(new URL('../classroom/assets/js/student-roster.js', import.meta.url), 'utf8');
  const language = readFileSync(new URL('../classroom/assets/js/language.js', import.meta.url), 'utf8');
  const page = readFileSync(new URL('../classroom/teacher-students.html', import.meta.url), 'utf8');
  assert.ok(roster.includes('classroomTranslateText?.("Ble med")'));
  assert.ok(language.includes('"Ble med": "Приєднався"' ));
  assert.ok(language.includes('"Ble med": "Присоединился"' ));
  assert.ok(language.includes('"Ble med": "Joined"' ));
  assert.ok(page.includes('student-roster.js?v=20261222-roster-joined-i18n1'));
  assert.ok(page.includes('language.js?v=20261222-roster-joined-i18n1'));
});
