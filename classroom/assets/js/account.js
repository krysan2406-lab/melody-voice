import { supabase } from "./assets/js/core/supabase-client.js";
const $=id=>document.getElementById(id);
let mode="signup";
function status(message){$("accountStatus").textContent=message;$("accountStatus").hidden=false;}
function setMode(next){mode=next;const signup=mode==="signup";$("accountTitle").textContent=signup?"Opprett lærerkonto.":"Velkommen tilbake."; $("accountIntro").textContent=signup?"Opprett en personlig konto for ditt lærerstudio.":"Logg inn for å åpne lærerstudioet ditt."; $("accountSubmit").textContent=signup?"Opprett konto":"Logg inn";$("accountPassword").autocomplete=signup?"new-password":"current-password";$("accountSignupExtra").hidden=!signup;$("accountName").required=signup;$("accountStatus").hidden=true;}
async function continueSetup(){
 const {data:{user}}=await supabase.auth.getUser();
 if(!user)return;
 const {data:members,error}=await supabase.from("studio_members").select("studio_id,role,status").eq("user_id",user.id).eq("status","active");
 if(error){status("Kunne ikke hente kontotilgangen. Prøv igjen.");return;}
 const staff=(members||[]).find(m=>["owner","teacher"].includes(m.role));
 if(staff){location.href="./teacher-dashboard.html";return;}
 if((members||[]).some(m=>m.role==="student")){location.href="./dashboard.html";return;}
 $("studioSetup").hidden=false;
}
$("showSignup").addEventListener("click",()=>setMode("signup"));
$("showLogin").addEventListener("click",()=>setMode("login"));
$("accountForm").addEventListener("submit",async event=>{
 event.preventDefault();$("accountSubmit").disabled=true;$("accountStatus").hidden=true;
 const email=$("accountEmail").value.trim().toLowerCase(),password=$("accountPassword").value;
 try{
  if(mode==="signup"){
   const {data,error}=await supabase.auth.signUp({email,password,options:{data:{display_name:$("accountName").value.trim()},emailRedirectTo:location.origin+location.pathname}});
   if(error)throw error;
   if(!data.session){status("Vi har sendt en bekreftelseslenke til e-posten din. Bekreft adressen, og logg deretter inn her.");return;}
  }else{
   const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;
  }
  await continueSetup();
 }catch(error){status(error.message||"Kunne ikke logge inn. Kontroller opplysningene.");}
 finally{$("accountSubmit").disabled=false;}
});
$("studioForm").addEventListener("submit",async event=>{
 event.preventDefault();const button=event.submitter;button.disabled=true;
 try{
  const {data,error}=await supabase.rpc("create_classroom_studio",{p_name:$("studioName").value.trim(),p_timezone:"Europe/Oslo"});
  if(error)throw error;
  if(!data)throw new Error("Studioet ble ikke opprettet.");
  location.href="./teacher-dashboard.html";
 }catch(error){status(error.message||"Kunne ikke opprette studioet.");}
 finally{button.disabled=false;}
});
supabase.auth.getSession().then(({data})=>{if(data.session)continueSetup();});
