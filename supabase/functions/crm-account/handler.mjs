const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const emailRe = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const validPassword = p => typeof p === 'string' && p.length >= 12 && p.length <= 72 && new TextEncoder().encode(p).length <= 72;
const clean = (v,max) => typeof v === 'string' ? v.trim().slice(0,max+1) : '';
export function handler({getCaller, privileged}) {
 const headers={'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
 const reply=(status,code,extra={})=>new Response(JSON.stringify({code,...extra}),{status,headers});
 return async req=>{
  if(req.method==='OPTIONS') return new Response(null,{status:204,headers});
  if(req.method!=='POST') return reply(405,'method');
  const token=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token) return reply(401,'unauthorized');
  try{
   const caller=await getCaller(token);
   if(!caller?.id) return reply(401,'unauthorized');
   const raw=await req.text(); if(raw.length>8192) return reply(413,'invalid');
   let b;try{b=JSON.parse(raw)}catch{return reply(400,'invalid')}
   if(!b || typeof b!=='object')return reply(400,'invalid');
   if(b.action==='rotate'){
    if(!validPassword(b.password)||!validPassword(b.currentPassword)||b.password===b.currentPassword)return reply(400,'invalid_password');
    const membership=await privileged.membership(caller.id);
    if(!membership?.active||!membership.must_change_password)return reply(403,'forbidden');
    // Reauthenticate the current temporary credential; never trust the browser's flag.
    if(!await privileged.verifyPassword(caller.email,b.currentPassword,caller.id))return reply(403,'invalid_current');
    await privileged.updatePassword(caller.id,b.password);
    await privileged.finishRotation(caller.id);
    return reply(200,'rotated');
   }
   if(caller.admin!==true)return reply(403,'forbidden');
   if(b.action==='create'){
    const email=clean(b.email,254).toLowerCase(),name=clean(b.name,120),business=clean(b.business,120);
    if(!emailRe.test(email)||email.length>254||!name||name.length>120||!business||business.length>120||!validPassword(b.password)||b.verified!==true)return reply(400,'invalid');
    const user=await privileged.createUser({email,password:b.password,name,business});
    // Only compensate a user that this request actually created.
    try{await privileged.createProfile(user.id,{email,name,business});await privileged.insertMembership({user_id:user.id,business_name:business,email,created_by:caller.id,must_change_password:true})}
    catch{try{await privileged.deleteNewUser(user.id)}catch{}return reply(500,'provision_failed')}
    return reply(201,'created',{id:user.id});
   }
   if(b.action==='enable'){
    if(!uuid.test(b.userId??''))return reply(400,'invalid');
    const target=await privileged.existingUser(b.userId);
    if(!target?.email||target.isAdmin)return reply(400,'invalid');
    await privileged.insertMembership({user_id:target.id,business_name:target.business,email:target.email,created_by:caller.id,must_change_password:false});
    return reply(200,'enabled');
   }
   if(b.action==='set_active'){
    if(!uuid.test(b.userId??'')||typeof b.active!=='boolean')return reply(400,'invalid');
    await privileged.setActive(b.userId,b.active);return reply(200,'updated');
   }
   return reply(400,'invalid');
  }catch(e){return reply(e?.code==='duplicate'?409:500,e?.code==='duplicate'?'duplicate':'server_error')}
 };
}
