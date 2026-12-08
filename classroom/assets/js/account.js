import { supabase } from "./core/supabase-client.js";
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
 if((members||[]).some(m=>m.role==="student")){
  status("Du er logget inn som elev. Logg ut av elevkontoen for å fortsette med lærerkontoen.");
  let switchButton=$("switchAccountButton");
  if(!switchButton){
   switchButton=document.createElement("button");
   switchButton.id="switchAccountButton";
   switchButton.type="button";
   switchButton.className="account-submit";
   switchButton.textContent="Logg ut og bytt til lærerkonto";
   $("accountStatus").appendChild(switchButton);
   switchButton.addEventListener("click",async()=>{
    switchButton.disabled=true;
    const {error}=await supabase.auth.signOut();
    if(error){status("Kunne ikke logge ut. Prøv igjen.");switchButton.disabled=false;return;}
    $("accountEmail").value="";
    $("accountPassword").value="";
    $("studioSetup").hidden=true;
    setMode("login");
    status("Du er logget ut av elevkontoen. Logg nå inn med e-postadressen og passordet til lærerkontoen.");
   });
  }
  switchButton.hidden=false;
  return;
 }
 const existingSwitch=$("switchAccountButton");
 if(existingSwitch)existingSwitch.hidden=true;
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
   if(error) {
    if (error.code === "email_address_not_authorized") {
      throw new Error("Supabase sin standard e-posttjeneste tillater foreløpig bare utsending til prosjektets teammedlemmer. Kontoen ble ikke opprettet. Vi må konfigurere egen SMTP før du kan registrere deg med Gmail.");
    }
    throw error;
   }
   if (!data.user) {
    status("Vi kunne ikke bekrefte at kontoen ble opprettet. Prøv igjen om litt.");
    return;
   }
   if(!data.session){
    status("Registreringen er mottatt. Sjekk innboksen og søppelposten til " + email + " etter en bekreftelseslenke. Når du har bekreftet e-posten, kan du logge inn med samme passord.");
    return;
   }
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
