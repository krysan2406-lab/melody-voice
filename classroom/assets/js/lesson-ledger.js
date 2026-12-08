(function(){
  'use strict';
  const KEY='melodyVoiceLessonLedgerV1',VERSION=1;
  const read=()=>{
    try{
      const value=JSON.parse(localStorage.getItem(KEY)||'null');
      return value&&value.version===VERSION&&Array.isArray(value.entries)?value:{version:VERSION,entries:[]};
    }catch{return {version:VERSION,entries:[]}}
  };
  const write=data=>{
    try{
      localStorage.setItem(KEY,JSON.stringify(data));
      window.dispatchEvent(new CustomEvent('melody:lesson-ledger-updated',{detail:{key:KEY}}));
      return true;
    }catch{return false}
  };
  const makeId=prefix=>prefix+'-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,8);
  const entriesForLesson=id=>read().entries.filter(entry=>String(entry.lessonId)===String(id));
  const activeCompletionForLesson=id=>{
    const entries=entriesForLesson(id);
    const reversed=new Set(entries.filter(entry=>entry.type==='lesson_completion_reversed').map(entry=>entry.reversesEntryId));
    return entries.slice().reverse().find(entry=>entry.type==='lesson_completed'&&!reversed.has(entry.id))||null;
  };
  const activeDebitForLesson=id=>{
    const entries=entriesForLesson(id);
    const reversed=new Set(entries.filter(entry=>entry.type==='lesson_credit').map(entry=>entry.reversesEntryId));
    return entries.slice().reverse().find(entry=>entry.type==='lesson_debit'&&!reversed.has(entry.id))||null;
  };
  const append=entry=>{
    const data=read();
    if(entry.idempotencyKey){
      const previous=data.entries.find(item=>item.idempotencyKey===entry.idempotencyKey);
      if(previous)return {ok:false,duplicate:true,entry:previous};
    }
    const saved={id:makeId('ledger'),createdAt:new Date().toISOString(),...entry};
    data.entries.push(saved);
    return write(data)?{ok:true,entry:saved}:{ok:false,reason:'storage_unavailable'};
  };
  const packageNet=id=>read().entries.filter(entry=>String(entry.packageId)===String(id)).reduce((sum,entry)=>sum+(entry.type==='lesson_debit'?1:entry.type==='lesson_credit'?-1:0),0);
  const hasDebit=id=>Boolean(activeDebitForLesson(id));
  const complete=(lesson,packageId,note)=>{
    if(!lesson||!lesson.id||!note||!String(note.summary||'').trim())return {ok:false,reason:'missing_required_data'};
    if(activeCompletionForLesson(lesson.id))return {ok:false,duplicate:true,reason:'already_completed'};
    const existingDebit=activeDebitForLesson(lesson.id);
    if(existingDebit&&packageId&&String(existingDebit.packageId)!==String(packageId)){
      return {ok:false,reason:'already_debited_to_another_package',debit:existingDebit};
    }
    const completed=append({
      type:'lesson_completed',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),
      packageId:packageId?String(packageId):(existingDebit?.packageId||null),
      lessonSnapshot:{date:lesson.date,time:lesson.time,minutes:lesson.minutes,subject:lesson.subject},
      note:{topics:String(note.topics||'').trim(),wentWell:String(note.wentWell||'').trim(),nextFocus:String(note.nextFocus||'').trim(),summary:String(note.summary).trim()}
    });
    if(!completed.ok)return completed;
    if(!packageId)return completed;
    if(existingDebit)return {...completed,debit:existingDebit,alreadyDebited:true};
    const debit=append({
      type:'lesson_debit',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),
      packageId:String(packageId),idempotencyKey:'debit:'+lesson.id+':'+completed.entry.id
    });
    if(!debit.ok){
      append({type:'lesson_completion_reversed',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),reversesEntryId:completed.entry.id,reason:'Automatic rollback: package debit could not be saved'});
      return {ok:false,reason:'package_debit_failed'};
    }
    return {...completed,debit:debit.entry};
  };
  const markNoShow=(lesson,charge,packageId,reason='')=>{
    if(!lesson||!lesson.id)return {ok:false,reason:'invalid_lesson'};
    if(entriesForLesson(lesson.id).some(entry=>entry.type==='lesson_no_show'))return {ok:false,duplicate:true,reason:'already_marked_no_show'};
    const result=append({type:'lesson_no_show',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),packageId:packageId?String(packageId):null,charge:Boolean(charge),reason:String(reason||'')});
    if(!result.ok)return result;
    if(!charge||!packageId)return result;
    const existing=activeDebitForLesson(lesson.id);
    if(existing)return {...result,debit:existing,alreadyDebited:true};
    const debit=append({type:'lesson_debit',lessonId:String(lesson.id),studentId:String(lesson.studentId||''),packageId:String(packageId),idempotencyKey:'no-show-debit:'+result.entry.id});
    return debit.ok?{...result,debit:debit.entry}:{...result,debitFailed:true};
  };
  const reverseDebit=(lessonId,reason='Correction')=>{
    const debit=activeDebitForLesson(lessonId);
    if(!debit)return {ok:false,reason:'nothing_to_reverse'};
    return append({type:'lesson_credit',lessonId:String(lessonId),studentId:debit.studentId,packageId:debit.packageId,reversesEntryId:debit.id,idempotencyKey:'credit:'+debit.id,reason:String(reason)});
  };
  const reverseCompletion=(lessonId,reason='Teacher reversed completed lesson')=>{
    const completion=activeCompletionForLesson(lessonId);
    if(!completion)return {ok:false,reason:'nothing_to_reverse'};
    const debit=activeDebitForLesson(lessonId);
    if(debit){
      const credit=reverseDebit(lessonId,reason);
      if(!credit.ok)return credit;
    }
    const reversal=append({
      type:'lesson_completion_reversed',lessonId:String(lessonId),studentId:completion.studentId,
      reversesEntryId:completion.id,reason:String(reason)
    });
    return reversal.ok?{...reversal,debit}:reversal;
  };
  const reschedule=(oldLesson,newLesson)=>append({
    type:'lesson_rescheduled',lessonId:String(oldLesson.id),replacementLessonId:String(newLesson.id),
    studentId:String(oldLesson.studentId||newLesson.studentId||''),
    from:{date:oldLesson.date,time:oldLesson.time},to:{date:newLesson.date,time:newLesson.time}
  });
  window.MelodyLessonLedger={key:KEY,read,append,entriesForLesson,activeCompletionForLesson,activeDebitForLesson,packageNet,hasDebit,complete,markNoShow,reverseDebit,reverseCompletion,reschedule};
})();
