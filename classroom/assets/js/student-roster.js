import { supabase } from "./assets/js/core/supabase-client.js";
(() => {
 const section=document.getElementById("liveStudentRoster");
 const list=document.getElementById("liveStudentList");
 const count=document.getElementById("liveStudentCount");
 if(!section||!list||!count)return;
 const escapeHtml=value=>String(value??"").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
 async function loadRoster(){
  try{
   const {data:{session},error:sessionError}=await supabase.auth.getSession();
   if(sessionError)throw sessionError;
   if(!session){count.textContent="DEMO";list.innerHTML='<p class="live-student-state">Logg inn med en lærerkonto for å se elever som har godtatt invitasjonen. <a href="./account.html">Åpne lærerkonto ↗</a></p>';return;}
   const {data:members,error:memberError}=await supabase.from("studio_members").select("studio_id,role,status").eq("user_id",session.user.id).eq("status","active");
   if(memberError)throw memberError;
   const studio=(members||[]).find(item=>["owner","teacher"].includes(item.role));
   if(!studio){count.textContent="—";list.innerHTML='<p class="live-student-state">Denne kontoen har ikke et aktivt lærerstudio.</p>';return;}
   const {data:students,error}=await supabase.from("student_profiles")
    .select("id,preferred_name,email,created_at").eq("studio_id",studio.studio_id).order("created_at",{ascending:false});
   if(error)throw error;
   count.textContent=String(students.length).padStart(2,"0");
   if(!students.length){list.innerHTML='<p class="live-student-state">Ingen elever har godtatt invitasjonen ennå. Når en elev oppretter konto og godtar invitasjonen, vises profilen her.</p>';return;}
   list.innerHTML=students.map(student=>{
    const name=student.preferred_name?.trim()||student.email?.split("@")[0]||"Elev";
    const initials=name.split(/\s+/).slice(0,2).map(part=>part.charAt(0)).join("").toUpperCase();
    const date=student.created_at?new Date(student.created_at).toLocaleDateString("no-NO",{day:"numeric",month:"short",year:"numeric"}):"";
    return '<article class="live-student-row"><span class="live-student-avatar">'+escapeHtml(initials)+'</span><span class="live-student-copy"><strong>'+escapeHtml(name)+'</strong><small>'+escapeHtml(student.email)+'</small></span><span class="live-student-meta">Aktiv elev<small>Ble med '+escapeHtml(date)+'</small></span></article>';
   }).join("");
  }catch(error){count.textContent="!";list.innerHTML='<p class="live-student-state">'+escapeHtml(error.message||"Kunne ikke laste elevlisten.")+'</p>';}
 }
 loadRoster();
 supabase.auth.onAuthStateChange((event)=>{if(event==="SIGNED_IN"||event==="SIGNED_OUT")loadRoster();});
 window.addEventListener("focus",loadRoster);
})();
