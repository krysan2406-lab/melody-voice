/* Melody Voice Classroom — lesson ledger foundation.
   Demo storage only. Replace persistence with transactional Supabase RPC later. */
(function(){
  'use strict';
  const KEY='melodyVoiceLessonLedgerV1';
  const VERSION=1;
  const read=()=>{try{const value=JSON.parse(localStorage.getItem(KEY)||'null');return value&&value.version===VERSION&&Array.isArray(value.entries)?value:{version:VERSION,entries:[]}}catch{return {version:VERSION,entries:[]}}};
  const write=data=>{localStorage.setItem(KEY,JSON.stringify(data));window.dispatchEvent(new CustomEvent('melody:lesson-ledger-updated',{detail:{key:KEY}}));};
  const id=prefix=>prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
  const append=(entry)=>{
    const data=read();
    if(entry.idempotencyKey&&data.entries.some(item=>item.idempotencyKey===entry.idempotencyKey))return {ok:false,duplicate:true,entry:data.entries.find(item=>item.idempotencyKey===entry.idempotencyKey)};
    const record={id:id('ledger'),createdAt:new Date().toISOString(),...entry};
    data.entries.push(record);write(data);return {ok:true,entry:record};
  };
  const entriesForLesson=lessonId=>read().entries.filter(item=>item.lessonId===String(lessonId));
  const packageNet=packageId=>read().entries.filter(item=>item.packageId===String(packageId)).reduce((sum,item)=>sum+(item.type==='lesson_debit'?1:item.type==='lesson_credit'?-1:0),0);
  const hasDebit=lessonId=>entriesForLesson(lessonId).some(item=>item.type==='lesson_debit'&&!entriesForLesson(lessonId).some(next=>next.type==='lesson_credit'&&next.reversesEntryId===item.id));
  const complete=(lesson,packageId,note)=>{
    if(!lesson||!lesson.id||!packageId||!note||!String(note.summary||'').trim())return {ok:false,reason:'missing_required_data'};
    const result=append({type:'lesson_completed',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),packageId:String(packageId),lessonSnapshot:{date:lesson.date,time:lesson.time,minutes:lesson.minutes,subject:lesson.subject},note:{topics:String(note.topics||'').trim(),wentWell:String(note.wentWell||'').trim(),nextFocus:String(note.nextFocus||'').trim(),summary:String(note.summary).trim()}});
    if(!result.ok)return result;
    const debit=append({type:'lesson_debit',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),packageId:String(packageId),idempotencyKey:'debit:'+lesson.id});
    return {ok:debit.ok,entry:result.entry,duplicate:debit.duplicate};
  };
  const markNoShow=(lesson,charge,packageId,reason='')=>{
    const result=append({type:'lesson_no_show',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),packageId:packageId?String(packageId):null,charge:Boolean(charge),reason:String(reason||'')});
    if(!result.ok)return result;
    if(charge&&packageId)append({type:'lesson_debit',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),packageId:String(packageId),idempotencyKey:'debit:'+lesson.id});
    return result;
  };
  const reverseDebit=(lessonId,reason='Correction')=>{
    const debit=entriesForLesson(lessonId).find(item=>item.type==='lesson_debit');
    if(!debit||entriesForLesson(lessonId).some(item=>item.type==='lesson_credit'&&item.reversesEntryId===debit.id))return {ok:false,reason:'nothing_to_reverse'};
    return append({type:'lesson_credit',lessonId:String(lessonId),studentId:debit.studentId,packageId:debit.packageId,reversesEntryId:debit.id,reason:String(reason)});
  };
  const reschedule=(oldLesson,newLesson)=>{
    if(!oldLesson||!newLesson||!oldLesson.id||!newLesson.id)return {ok:false,reason:'invalid_lessons'};
    const result=append({type:'lesson_rescheduled',lessonId:String(oldLesson.id),replacementLessonId:String(newLesson.id),studentId:String(oldLesson.studentId||''),from:{date:oldLesson.date,time:oldLesson.time},to:{date:newLesson.date,time:newLesson.time}});
    return result;
  };
  window.MelodyLessonLedger={key:KEY,read,append,entriesForLesson,packageNet,hasDebit,complete,markNoShow,reverseDebit,reschedule};
})();