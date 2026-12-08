import { supabase } from "./assets/js/core/supabase-client.js";
const $=id=>document.getElementById(id);
const token=new URLSearchParams(location.search).get("token")||"";
let mode="login",busy=false;
function status(message){$("inviteStatus").textContent=message;$("inviteStatus").hidden=false;}
function setMode(next){mode=next;const signup=mode==="signup";$("inviteSignupExtra").hidden=!signup;$("inviteName").required=signup;$("invitePassword").autocomplete=signup?"new-password":"current-password";$("inviteSubmit").textContent=signup?"Opprett konto og fortsett":"Logg inn og godta invitasjon";$("inviteStatus").hidden=true;}
async function accept(){
 if(busy)return;busy=true;$("inviteSubmit").disabled=true;
 try{
  const {data,error}=await supabase.rpc("accept_student_invitation",{p_token:token});
  if(error)throw error;
  status("Invitasjonen er godtatt. Kontoen din er nå koblet til studioet.");
  setTimeout(()=>location.href="./dashboard.html",900);
 }catch(error){status(error.message||"Kunne ikke godta invitasjonen. Kontroller at du bruker riktig e-postadresse.");}
 finally{busy=false;$("inviteSubmit").disabled=false;}
}
$("inviteShowSignup").addEventListener("click",()=>setMode("signup"));
$("inviteShowLogin").addEventListener("click",()=>setMode("login"));
$("inviteAuthForm").addEventListener("submit",async event=>{
 event.preventDefault();if(!token){status("Invitasjonslenken mangler eller er ugyldig.");return;}
 const email=$("inviteEmail").value.trim().toLowerCase(),password=$("invitePassword").value;
 $("inviteSubmit").disabled=true;
 try{
  if(mode==="signup"){
   const {data,error}=await supabase.auth.signUp({email,password,options:{data:{display_name:$("inviteName").value.trim()},emailRedirectTo:location.href}});
   if(error)throw error;
   if(!data.session){status("Vi har sendt en bekreftelseslenke til e-posten din. Åpne den på denne enheten for å fullføre invitasjonen.");return;}
  }else{
   const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;
  }
  await accept();
 }catch(error){status(error.message||"Kunne ikke logge inn eller opprette kontoen.");}
 finally{$("inviteSubmit").disabled=false;}
});
supabase.auth.getSession().then(({data})=>{if(data.session&&token)accept();});
if(!token){$("inviteSubmit").disabled=true;status("Invitasjonslenken mangler token. Be læreren sende en ny invitasjon.");}
