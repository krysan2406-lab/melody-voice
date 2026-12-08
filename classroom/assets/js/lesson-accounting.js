(function(){
'use strict';
const $=id=>document.getElementById(id), EVENTS='melodyVoiceTeacherCalendarEvents', PACKAGES='melodyVoiceTeacherPackagesDemoV1', STUDENTS='melodyVoiceTeacherStudentsDemoV1';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=(key,fallback)=>{try{const x=JSON.parse(localStorage.getItem(key)||'null');return x??fallback}catch{return fallback}};
const write=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
let activeLesson=null;
function getStudent(name){return read(STUDENTS,[]).find(s=>s.name===name)||null}
function getPackages(name){const s=getStudent(name);let saved=read(PACKAGES,null);if(!Array.isArray(saved)){saved=s?[{id:'package-seed-'+s.id,studentId:s.id,studentName:s.name,total:Number(s.total)||4,completed:Number(s.completed)||0,status:'active'}]:[]}return saved.filter(p=>(p.studentId&&s&&String(p.studentId)===String(s.id)||p.studentName===name)&&p.status==='active'&&Number(p.total)>Number(p.completed||0))}
function entries(id){return window.MelodyLessonLedger?.entriesForLesson(id)||[]}
function getCompletion(id){return window.MelodyLessonLedger?.activeCompletionForLesson(id)||null}
function inject(){
 if($('lessonAccountingModal'))return;
 const root=document.createElement('div');root.id='lessonAccountingModal';root.className='lesson-accounting-modal';root.hidden=true;
 root.innerHTML='<div class="lesson-accounting-backdrop" data-account-close></div><section class="lesson-accounting-card" role="dialog" aria-modal="true" aria-labelledby="lessonAccountingTitle"><button type="button" class="lesson-accounting-close" data-account-close aria-label="Lukk">×</button><p class="eyebrow">MELODY VOICE · LESSON RECORD</p><h2 id="lessonAccountingTitle">Undervisningstime</h2><p class="lesson-accounting-meta" id="lessonAccountingMeta"></p><div class="lesson-accounting-state" id="lessonAccountingState"></div><div id="lessonAccountingBody"></div></section>';
 document.body.appendChild(root);
 root.addEventListener('click',e=>{if(e.target.closest('[data-account-close]'))close();if(e.target.closest('[data-account-complete]'))complete();if(e.target.closest('[data-account-undo]'))undo()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!root.hidden)close()});
}
function close(){const m=$('lessonAccountingModal');m.hidden=true;document.body.classList.remove('modal-open');activeLesson=null}
function open(lesson){
 inject();activeLesson=lesson;
 const completed=getCompletion(lesson.id), records=entries(lesson.id), packages=getPackages(lesson.name);
 $('lessonAccountingTitle').textContent=lesson.name;
 $('lessonAccountingMeta').textContent=lesson.date+' · '+lesson.time+' · '+lesson.minutes+' min · '+(lesson.subject==='piano'?'Piano':'Vokal');
 const state=$('lessonAccountingState'),body=$('lessonAccountingBody');
 if(completed){
  const note=completed.note||{};
  const activeDebit=window.MelodyLessonLedger?.activeDebitForLesson(lesson.id);\n  state.innerHTML='<span class="lesson-accounting-pill is-complete">GJENNOMFØRT</span><span class="lesson-accounting-pill">'+(activeDebit?'PAKKE DEBITERT': 'IKKE DEBITERT')+'</span>';
  body.innerHTML='<div class="lesson-note-view"><h3>Notater fra timen</h3>'+[['Temaer',note.topics],['Dette fungerte godt',note.wentWell],['Fokus til neste time',note.nextFocus],['Oppsummering',note.summary]].filter(x=>x[1]).map(x=>'<div><span>'+x[0]+'</span><p>'+esc(x[1])+'</p></div>').join('')+'</div><button type="button" class="lesson-accounting-danger" data-account-undo>Angre registrering av gjennomført time</button><p class="lesson-accounting-hint">Angring registreres som en egen korrigering i historikken. Den opprinnelige registreringen slettes ikke.</p>';
 }else{
  state.innerHTML='<span class="lesson-accounting-pill">PLANLAGT TIME</span>';
  const packageMarkup=packages.length?'<label for="accountPackage">Trekk time fra pakke</label><select id="accountPackage">'+packages.map((p,i)=>'<option value="'+esc(p.id)+'" '+(i===0?'selected':'')+'>'+esc(p.studentName||lesson.name)+' · '+(Number(p.total)-Number(p.completed))+' igjen av '+p.total+'</option>').join('')+'</select><p class="lesson-accounting-hint">Velg hvilken aktiv pakke som skal belastes.</p>':'<div class="lesson-accounting-no-package">Ingen aktiv pakke med ledige timer. Timen registreres uten pakketrekk.</div>';
  body.innerHTML='<div class="lesson-accounting-form"><h3>Registrer gjennomført time</h3>'+packageMarkup+'<div class="lesson-note-fields"><label for="accountTopics">Temaer som ble gjennomgått <small>Valgfritt</small></label><input id="accountTopics" placeholder="F.eks. pusteteknikk, intonasjon"><label for="accountWentWell">Dette fungerte godt <small>Valgfritt</small></label><input id="accountWentWell" placeholder="Hva mestret eleven?"><label for="accountNextFocus">Fokus til neste time <small>Valgfritt</small></label><input id="accountNextFocus" placeholder="Hva bør dere jobbe videre med?"><label for="accountSummary">Oppsummering <small>Påkrevd</small></label><textarea id="accountSummary" rows="4" placeholder="Skriv en kort oppsummering av timen…"></textarea></div><p class="lesson-accounting-error" id="accountError" hidden></p><button type="button" class="lesson-accounting-primary" data-account-complete>Registrer gjennomført ↗</button></div>';
 }
 $('lessonAccountingModal').hidden=false;document.body.classList.add('modal-open');
}
function complete(){
 if(!activeLesson)return;
 const summary=$('accountSummary')?.value.trim()||'';
 if(!summary){$('accountError').textContent='Skriv en kort oppsummering før du registrerer timen.';$('accountError').hidden=false;$('accountSummary').focus();return}
 const select=$('accountPackage'),packageId=select?.value||null;
 let packages=read(PACKAGES,null);
 if(!Array.isArray(packages)){
  const students=read(STUDENTS,[]);
  packages=students.map((s,i)=>({id:'package-seed-'+s.id,studentId:s.id,studentName:s.name,subject:s.subject||'voice',duration:Number(s.duration)||45,total:Number(s.total)||4,completed:Number(s.completed)||0,price:null,paid:true,purchasedAt:'2026-12-01',status:Number(s.completed)>=Number(s.total)?'completed':'active',createdAt:new Date(Date.now()-i*86400000).toISOString()}));
  write(PACKAGES,packages);
 }
 const pkg=packageId?packages.find(p=>String(p.id)===String(packageId)):null;
 if(packageId&&(!pkg||Number(pkg.total)<=Number(pkg.completed||0))){$('accountError').textContent='Denne pakken har ingen timer igjen. Velg en annen pakke.';$('accountError').hidden=false;return}
 const student=getStudent(activeLesson.name);
 const lesson={...activeLesson,studentId:student?.id||''};
 const result=window.MelodyLessonLedger.complete(lesson,packageId,{topics:$('accountTopics')?.value||'',wentWell:$('accountWentWell')?.value||'',nextFocus:$('accountNextFocus')?.value||'',summary});
 if(!result.ok){$('accountError').textContent=result.duplicate?'Denne timen er allerede registrert som gjennomført.':'Kunne ikke registrere timen. Kontroller opplysningene.';$('accountError').hidden=false;return}
 if(pkg&&!result.alreadyDebited){pkg.completed=Math.min(Number(pkg.total),Number(pkg.completed||0)+1);if(pkg.completed>=Number(pkg.total))pkg.status='completed';write(PACKAGES,packages);window.dispatchEvent(new Event('melody:packages-updated'));const students=read(STUDENTS,[]),s=students.find(x=>String(x.id)===String(pkg.studentId));if(s){s.completed=pkg.completed;s.total=pkg.total;s.status=pkg.completed>=pkg.total?'PAKKE FULLFØRT':'AKTIV';write(STUDENTS,students);window.dispatchEvent(new Event('melody:students-updated'))}}
 const all=read(EVENTS,[]),item=all.find(x=>String(x.id)===String(activeLesson.id));if(item){item.status='completed';item.completedAt=new Date().toISOString();write(EVENTS,all)}
 window.classroomRenderCalendar?.();open({...activeLesson,status:'completed'});
}
function undo(){
 if(!activeLesson)return;
 const result=window.MelodyLessonLedger.reverseCompletion(activeLesson.id,'Teacher reversed completed lesson');
 if(result.ok){
  const debit=result.debit;
  if(debit){
   const packages=read(PACKAGES,[]),pkg=packages.find(item=>String(item.id)===String(debit.packageId));
   if(pkg){pkg.completed=Math.max(0,Number(pkg.completed||0)-1);if(pkg.status==='completed')pkg.status='active';write(PACKAGES,packages);window.dispatchEvent(new Event('melody:packages-updated'));
    const students=read(STUDENTS,[]),student=students.find(item=>String(item.id)===String(pkg.studentId));
    if(student){student.completed=pkg.completed;student.total=pkg.total;student.status='AKTIV';write(STUDENTS,students);window.dispatchEvent(new Event('melody:students-updated'))}
   }
  }
  const all=read(EVENTS,[]),item=all.find(entry=>String(entry.id)===String(activeLesson.id));
  if(item){item.status='planned';item.reversedAt=new Date().toISOString();write(EVENTS,all)}
  window.classroomRenderCalendar?.();open({...activeLesson,status:'planned'});
 }else{
  const host=$('lessonAccountingBody');host.insertAdjacentHTML('beforeend','<p class="lesson-accounting-hint">Denne registreringen kan ikke angres på nytt.</p>');
 }
}
window.MelodyLessonAccounting={open,close};
inject();
document.addEventListener('click',event=>{
 const card=event.target.closest('#teacherCalendarGrid [data-event]');
 if(!card)return;
 const id=card.dataset.event,events=read(EVENTS,[]),lesson=events.find(x=>String(x.id)===String(id));
 if(!lesson)return;
 event.preventDefault();event.stopPropagation();event.stopImmediatePropagation();open(lesson);
},true);
})();