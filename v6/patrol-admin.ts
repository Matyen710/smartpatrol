import { createClient } from 'npm:@supabase/supabase-js@2';
const ORIGIN = 'https://matyen710.github.io';
const cors = {'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Vary':'Origin','Cache-Control':'no-store'};
const respond=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
function key(name:string,legacy:string){try{const keys=JSON.parse(Deno.env.get(name)||'{}');if(typeof keys.default==='string')return keys.default;}catch{}return Deno.env.get(legacy)||''}
const url=Deno.env.get('SUPABASE_URL')||'';
const pub=key('SUPABASE_PUBLISHABLE_KEYS','SUPABASE_ANON_KEY');
const secret=key('SUPABASE_SECRET_KEYS','SUPABASE_SERVICE_ROLE_KEY');
const opts={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const ACTIVATE=ORIGIN+'/smartpatrol/v6/activate.html';
// Never send the initial password. Supabase's recovery email contains an OTP.
async function requestActivation(email:string){
 try{const mailer=createClient(url,pub,opts);const {error}=await mailer.auth.resetPasswordForEmail(email,{redirectTo:ACTIVATE});return !error;}catch{return false;}
}
Deno.serve(async(req)=>{
 if(req.headers.get('origin')&&req.headers.get('origin')!==ORIGIN)return respond(403,{error:'Origin tidak dibenarkan'});
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return respond(405,{error:'Gunakan POST'});
 if(!url||!pub||!secret)return respond(503,{error:'Backend belum dikonfigurasi'});
 const authorization=req.headers.get('authorization')||'';
 if(!authorization.startsWith('Bearer '))return respond(401,{error:'Log masuk diperlukan'});
 const token=authorization.slice(7);
 try {
  const caller=createClient(url,pub,{...opts,global:{headers:{Authorization:authorization}}});
  const {data:identity,error:authError}=await caller.auth.getUser(token);
  if(authError||!identity.user)return respond(401,{error:'Sesi tidak sah'});
  const {data:allowed,error:roleError}=await caller.rpc('patrol_admin_ready');
  if(roleError||allowed!==true)return respond(403,{error:'Akses admin tidak dibenarkan atau migrasi belum siap'});
  const raw=await req.text();if(raw.length>8000)return respond(413,{error:'Permintaan terlalu besar'});
  let b;try{b=JSON.parse(raw)}catch{return respond(400,{error:'Permintaan tidak sah'})}
  if(b?.action==='status')return respond(200,{ready:true,auto_email:true});
  if(b?.action==='resend_activation'){
   const id=typeof b.id==='string'?b.id:'';
   if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))return respond(400,{error:'ID anggota tidak sah'});
   const admin=createClient(url,secret,opts);
   const {data:p,error:profileError}=await admin.from('patrol_profiles').select('id,role,enabled').eq('id',id).maybeSingle();
   if(profileError||p?.role!=='member'||p.enabled!==true)return respond(403,{error:'Hanya anggota dengan akses aktif dibenarkan'});
   const {data:account,error:userError}=await admin.auth.admin.getUserById(id);
   if(userError||!account.user?.email)return respond(404,{error:'Emel anggota tidak ditemui'});
   return respond(200,{email_requested:await requestActivation(account.user.email)});
  }
  if(b?.action!=='create')return respond(400,{error:'Tindakan tidak sah'});
  const email=typeof b.email==='string'?b.email.trim().toLowerCase():'',password=typeof b.password==='string'?b.password:'';
  const full=typeof b.full_name==='string'?b.full_name.trim():'',team=typeof b.team==='string'?b.team.trim():'',worker=typeof b.employee_no==='string'?b.employee_no.trim():'';
  if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254||!password||new TextEncoder().encode(password).length>72||!full||full.length>150||!team||team.length>100||worker.length>40||b.confirm_verified!==true)return respond(400,{error:'Semak email, kata laluan (tidak kosong, maksimum 72 bait), nama, pasukan dan pengesahan email'});
  const admin=createClient(url,secret,opts);
  const {data:created,error:createError}=await admin.auth.admin.createUser({email,password,email_confirm:true});
  if(createError||!created.user)return respond(400,{error:createError?.code==='weak_password'?'Kata laluan tidak memenuhi polisi Supabase. Pilih kata laluan yang lebih kuat.':'Akaun tidak dapat dicipta. Semak email, akaun pendua dan polisi kata laluan.'});
  const id=created.user.id;
  let saved=false;
  try {
    const {error:profileError}=await caller.rpc('patrol_admin_add_member',{p_id:id,p_full_name:full,p_team:team,p_employee_no:worker});
    if(!profileError)saved=true;
    else {
      // On ambiguous network outcomes, check whether profile committed before cleanup.
      const check=await admin.from('patrol_profiles').select('id').eq('id',id).maybeSingle();
      if(check.data?.id===id)saved=true;
      else if(!check.error){const removed=await admin.auth.admin.deleteUser(id);if(removed.error)return respond(500,{error:'Profil gagal; akaun Auth tanpa akses mungkin perlu disemak dalam Dashboard.'});return respond(409,{error:'Profil gagal disimpan. Semak nombor pekerja pendua atau hak akses.'});}
      else return respond(503,{error:'Status profil tidak dapat disahkan. Semak Authentication dan profil sebelum cuba semula.'});
    }
  }catch{return respond(503,{error:'Status akaun tidak dapat disahkan. Semak Authentication dan profil sebelum cuba semula.'});}
  if(!saved)return respond(500,{error:'Tidak dapat mengesahkan akaun'});
  const email_requested=await requestActivation(email);
  return respond(201,{created:true,id,email_requested});
 }catch{return respond(500,{error:'Ralat backend. Cuba semula atau semak konfigurasi.'});}
});
