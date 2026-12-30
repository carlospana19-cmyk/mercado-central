import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import { handler } from "./handler.mjs";
const url=Deno.env.get("SUPABASE_URL")!;
const serviceKey=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const anonKey=Deno.env.get("SUPABASE_ANON_KEY")!;
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const service=createClient(url,serviceKey,opts);
function checked<T>(result:{data:T,error:unknown}):T {if(result.error)throw result.error;return result.data}
const duplicate=()=>Object.assign(new Error("duplicate"),{code:"duplicate"});
Deno.serve(handler({
 async getCaller(token:string){
  const userClient=createClient(url,anonKey,{...opts,global:{headers:{Authorization:"Bearer "+token}}});
  const {data,error}=await userClient.auth.getUser(token);if(error||!data.user)return null;
  const admin=await userClient.rpc("fn_es_admin");
  return {id:data.user.id,email:data.user.email,admin:!admin.error&&admin.data===true};
 },
 privileged:{
  async membership(id:string){return checked(await service.from("crm_memberships").select("active,must_change_password").eq("user_id",id).maybeSingle())},
  async createUser({email,password,name}:{email:string,password:string,name:string}){
   const result=await service.auth.admin.createUser({email,password,email_confirm:true,user_metadata:{nombre_completo:name}});
   if(result.error){if(result.error.code==="email_exists"||result.error.code==="user_already_exists")throw duplicate();throw result.error}
   if(!result.data.user)throw new Error("missing user");return result.data.user;
  },
  async createProfile(id:string,{email,name}:{email:string,name:string}){
   checked(await service.from("profiles").upsert({id,email,nombre_completo:name},{onConflict:"id"}));
  },
  async insertMembership(m:Record<string,unknown>){
   const result=await service.from("crm_memberships").insert(m);if(result.error?.code==="23505")throw duplicate();checked(result);
  },
  async deleteNewUser(id:string){checked(await service.auth.admin.deleteUser(id))},
  async listContacts(source:string|null,page:number){
   const q=service.from("crm_contacts").select("id,owner_id,name,phone,email,interest,budget,stage,followup_date,expiration_date,notes,created_at,archived_at",{count:"exact"});
   const result=await (source===null?q.is("owner_id",null):q.eq("owner_id",source)).order("created_at",{ascending:false}).order("id").range(page*25,page*25+24);
   return {contacts:checked(result),count:result.count??0};
  },
  async restoreContact(source:string|null,id:string){
   const q=service.from("crm_contacts").update({archived_at:null}).eq("id",id).not("archived_at","is",null);
   const result=await (source===null?q.is("owner_id",null):q.eq("owner_id",source)).select("id").maybeSingle();
   return Boolean(checked(result));
  },
  async transfer(actor:string,source:string|null,target:string,contact:string|null){
   return checked(await service.rpc("crm_transfer_contacts",{p_actor:actor,p_source:source,p_target:target,p_contact:contact}));
  },
  async setActive(id:string,active:boolean){checked(await service.from("crm_memberships").update({active}).eq("user_id",id).select("user_id").single())},
  async verifyPassword(email:string,password:string,id:string){
   const client=createClient(url,anonKey,opts);
   const {data,error}=await client.auth.signInWithPassword({email,password});
   return !error&&data.user?.id===id;
  },
  async updatePassword(id:string,password:string){checked(await service.auth.admin.updateUserById(id,{password}))},
  async finishRotation(id:string){checked(await service.from("crm_memberships").update({must_change_password:false}).eq("user_id",id).eq("must_change_password",true).select("user_id").single())}
 }
}));
