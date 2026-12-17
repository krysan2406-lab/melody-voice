import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const code=fs.readFileSync(new URL('../classroom/assets/js/teacher-revenue-live.js',import.meta.url),'utf8');
test('archiving a student does not change total or per-student revenue',()=>{
  const source=code.slice(code.indexOf('const state='),code.indexOf('function renderKpis'));
  const context=vm.createContext({Intl,Date,Map});
  vm.runInContext(source+ '\n globalThis.model={state,aggregate};',context);
  const {state,aggregate}=context.model;
  const now=new Date().toISOString();
  state.students=[{id:'s',preferred_name:'Fixture'}];
  state.packages=[{id:'p',student_profile_id:'s',payment_status:'paid',price_amount:1200,total_lessons:4,purchased_at:now}];
  state.lessons=[{student_profile_id:'s',package_id:'p',duration_minutes:30,starts_at:now,completed_at:now}];
  for(const period of ['week','month','quarter','half','year']){
    state.period=period;
    const before=aggregate();
    state.students[0].archived_at=now;
    const after=aggregate();
    assert.equal(after.paid,before.paid);
    assert.equal(after.earned,before.earned);
    assert.equal(after.rows.get('s').paid,1200);
    assert.equal(after.rows.get('s').earned,300);
    state.student='s';
    assert.equal(aggregate().paid,1200);
    assert.equal(aggregate().lessons.length,1);
    state.student='all';
    delete state.students[0].archived_at;
  }
});
test('archive UI uses an authorized RPC and historical revenue does not filter active students',()=>{
  const roster=fs.readFileSync(new URL('../classroom/assets/js/student-roster.js',import.meta.url),'utf8');
  assert.match(roster,/rpc\("manage_student_archive"/);
  assert.doesNotMatch(roster,/\.delete\(/);
  assert.match(code,/select\("id,status,archived_at"\)/);
  assert.doesNotMatch(code,/eq\("role","student"\)\.eq\("status","active"\)/);
});
