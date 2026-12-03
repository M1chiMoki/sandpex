import { createClient } from "npm:@supabase/supabase-js@2.120.0";
const origin = "https://m1chimoki.github.io";
const headers = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,error?:string)=>new Response(JSON.stringify(error?{error}:{ok:true}),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST"||req.headers.get("origin")&&req.headers.get("origin")!==origin)return reply(403,"Недоступно");
 const token=req.headers.get("authorization")?.replace(/^Bearer\s+/i,"");if(!token)return reply(401,"Войдите в аккаунт");
 const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_ANON_KEY")!,service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
 const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
 const auth=createClient(url,key,opts),admin=createClient(url,service,opts);
 try{
  const {data:{user},error}=await auth.auth.getUser(token);if(error||!user?.email)return reply(401,"Сессия истекла");
  const input=await req.json();if(input?.confirm!=="DELETE"||typeof input.password!=="string"||input.password.length<1||input.password.length>256)return reply(400,"Введите пароль аккаунта");
  if(user.factors?.some(f=>f.status==="verified")){
   const payload=JSON.parse(atob(token.split(".")[1].replace(/-/g,"+").replace(/_/g,"/")));if(payload.aal!=="aal2")return reply(403,"Сначала подтвердите двухфакторную защиту");
  }
  const reauth=await auth.auth.signInWithPassword({email:user.email,password:input.password});if(reauth.error||reauth.data.user?.id!==user.id)return reply(403,"Неверный пароль или пароль ещё не установлен");
  // Only the server sees the service-role key. Remove this user's objects through Storage API,
  // then remove the authentication identity (FK cascades remove associated profile data).
  for(const bucket of ["avatars","memories","support-media"]){
   for(let batch=0;batch<100;batch++){
    const {data, error}=await admin.storage.from(bucket).list(user.id,{limit:100});
    if(error)return reply(500,"Не удалось подготовить удаление файлов");
    if(!data?.length)break;
    const {error:removeError}=await admin.storage.from(bucket).remove(data.map(x=>user.id+"/"+x.name));
    if(removeError)return reply(500,"Не удалось удалить файлы");
   }
  }
  const {error:deleteError}=await admin.auth.admin.deleteUser(user.id);
  if(deleteError)return reply(500,"Удаление не завершено. Обратитесь в поддержку.");
  return reply(200);
 }catch{return reply(500,"Не удалось завершить удаление")}
});
