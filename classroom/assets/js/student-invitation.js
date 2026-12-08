import { supabase } from "./assets/js/core/supabase-client.js";
(() => {
  const modal=document.getElementById("studentInviteModal");
  const open=document.getElementById("openStudentInvite");
  const form=document.getElementById("studentInviteForm");
  const email=document.getElementById("studentInviteEmail");
  const feedback=document.getElementById("studentInviteFeedback");
  const submit=document.getElementById("sendStudentInvite");
  if(!modal||!open||!form)return;
  const close=()=>{modal.hidden=true;document.body.classList.remove("modal-open");};
  open.addEventListener("click",()=>{modal.hidden=false;document.body.classList.add("modal-open");feedback.textContent="";email.focus();});
  modal.querySelectorAll("[data-close-invite]").forEach(button=>button.addEventListener("click",close));
  document.addEventListener("keydown",event=>{if(event.key==="Escape"&&!modal.hidden)close();});
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    const address=email.value.trim().toLowerCase();
    if(!address)return;
    submit.disabled=true;feedback.textContent="Sender invitasjonen …";
    try{
      const {data:{session},error:sessionError}=await supabase.auth.getSession();
      if(sessionError)throw sessionError;
      if(!session){throw new Error("Logg inn med lærerkontoen din før du inviterer elever.");}
      const {data:members,error:memberError}=await supabase.from("studio_members")
        .select("studio_id,role,status").eq("user_id",session.user.id).eq("status","active");
      if(memberError)throw memberError;
      const studio=(members||[]).find(item=>["owner","teacher"].includes(item.role));
      if(!studio)throw new Error("Kontoen din er ikke koblet til et lærerstudio ennå. Opprett studioet først.");
      const {data,error}=await supabase.functions.invoke("create-student-invitation",{
        body:{studio_id:studio.studio_id,email:address}
      });
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      feedback.textContent="Invitasjonen er sendt. Eleven kan opprette konto eller logge inn med denne e-postadressen.";
      form.reset();
    }catch(error){
      feedback.textContent=error.message||"Kunne ikke sende invitasjonen. Prøv igjen.";
    }finally{submit.disabled=false;}
  });
})();
