import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "https://esm.sh/@supabase/supabase-js@2";
import {renderReminder} from "./template.mjs";
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
Deno.serve(async(req)=>{
 if(req.method!=="POST")return json({error:"Method not allowed"},405);
 const hook=req.headers.get("x-classroom-email-hook-secret");
 if(!hook)return json({error:"Unauthorized"},401);
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return json({error:"Server configuration missing"},503);
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:authorized,error:authError}=await admin.rpc("verify_classroom_message_email_hook_secret",{p_secret:hook});
 if(authError||authorized!==true)return json({error:"Unauthorized"},401);
 const resend=Deno.env.get("RESEND_API_KEY"),sender=Deno.env.get("RESEND_FROM_EMAIL"),base=Deno.env.get("APP_BASE_URL");
 if(!resend||!sender||!base)return json({error:"Email configuration missing"},503);
 let app:URL;
 try{app=new URL(base);if(app.protocol!=="https:")throw Error("HTTPS required");}catch{return json({error:"Invalid application URL"},503);}
 const {data,error}=await admin.rpc("claim_lesson_reminders",{p_limit:10});
 if(error)return json({error:"Claim failed",code:error.code},500);
 const result={claimed:data?.length||0,sent:0,retried:0,failed:0,suppressed:0,unmarked:0};
 for(const job of data||[]){
  const finish=async(status:string,provider:string|null=null,reason:string|null=null)=>{
   const {data:ok,error}=await admin.rpc("finish_lesson_reminder",{p_id:job.outbox_id,p_lease:job.lease_id,p_status:status,p_provider_id:provider,p_error:reason});
   if(error||ok!==true)result.unmarked++;else if(status==="sent")result.sent++;else if(status==="retry")result.retried++;else if(status==="suppressed")result.suppressed++;else result.failed++;
  };
  try{
   const {data:valid,error:checkError}=await admin.rpc("validate_lesson_reminder",{p_id:job.outbox_id,p_lease:job.lease_id});
   if(checkError){await finish("retry",null,"Validation temporarily unavailable");continue;}
   if(valid!==true){await finish("suppressed",null,"Lesson or notification preferences changed");continue;}
   const row=job.payload;if(!row?.recipient_email||!/^\S+@\S+\.\S+$/.test(row.recipient_email)){await finish("failed",null,"Invalid recipient");continue;}
   const email=renderReminder(row,app);
   const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+resend,"Content-Type":"application/json","Idempotency-Key":"melody-voice-lesson-reminder-"+job.outbox_id},body:JSON.stringify({from:sender,to:[row.recipient_email],...email}),signal:AbortSignal.timeout(8000)});
   if(!response.ok){await finish(response.status===429||response.status===409||response.status>=500?"retry":"failed",null,"Resend HTTP "+response.status);continue;}
   const body=await response.json().catch(()=>null);
   if(!body?.id){await finish("retry",null,"Provider acceptance not confirmed");continue;}
   await finish("sent",body.id);
  }catch{await finish("retry",null,"Temporary processing error");}
  await new Promise(resolve=>setTimeout(resolve,200));
 }
 return json({success:true,app_origin:app.origin,...result});
});
