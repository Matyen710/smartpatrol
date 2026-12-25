import {initAdminUsers,initPasswordChange,wireVisibility} from './admin-users.js?v=v62-20261225-r8';
import {initAdminRoutes,initMemberRoutes,initPersonalRoutes} from './routes.js?v=v641-20261225-r1';
import {createDashboard} from './dashboard.js?v=v63-20261225-r1';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './config.js';
const $=id=>document.getElementById(id), show=(id,yes=true)=>$(id).hidden=!yes;
const KEY='ssd-v6-auth', base=SUPABASE_URL.replace(/\/$/,'');
const configured=/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(base)&&SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_');
let session=null,profile=null,run=null,timer=null,dirty=false,busy=false,loaded=false,rows=[],profiles=[],page=0,more=true,refreshing=null,change=0;
const PAGE=50;
let dashboard=null,adminRoutes=null,memberRoutes=null,personalRoutes=null;
function notice(id,msg,error=false){$(id).textContent=msg;$(id).classList.toggle('error',error);show(id,!!msg)}
function saveSession(s){session=s;sessionStorage.setItem(KEY,JSON.stringify(s))}
async function request(path,{method='GET',body,token=true}={}){
  const h={apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'};
  if(token&&session?.access_token)h.Authorization='Bearer '+session.access_token;
  const res=await fetch(base+path,{method,headers:h,body:body===undefined?undefined:JSON.stringify(body),cache:'no-store'});
  const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data=raw}
  if(!res.ok)throw new Error(data?.message||data?.msg||data?.error_description||(typeof data?.error==='string'?data.error:null)||'Permintaan gagal ('+res.status+')');
  return data;
}
async function ensure(){
 if(!session)throw new Error('Sila log masuk semula.');
 if((session.expires_at||0)*1000-Date.now()>90000)return;
 if(!refreshing)refreshing=request('/auth/v1/token?grant_type=refresh_token',{method:'POST',body:{refresh_token:session.refresh_token},token:false}).then(s=>saveSession(s)).finally(()=>refreshing=null);
 await refreshing;
}
async function api(path,opts){await ensure();return request('/rest/v1/'+path,opts)}
const rpc=(name,body={})=>api('rpc/'+name,{method:'POST',body});
const record=x=>Array.isArray(x)?x[0]:x;
const fmt=s=>s?new Date(s).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'}):'—';
function el(tag,text,cls){let x=document.createElement(tag);x.textContent=text??'';if(cls)x.className=cls;return x}
function roleControls(){show('memberControls',profile.role==='member');show('adminControls',profile.role==='admin');show('refreshCommand',profile.role==='admin')}
async function heartbeat(){if(!profile||document.hidden)return;try{await rpc('patrol_heartbeat')}catch(e){notice('commandMessage','Aktiviti tidak dapat dihantar: '+e.message,true)}}
function controls(){
 memberRoutes?.setDisabled();personalRoutes?.setDisabled();
 $('reset').disabled=busy||!!run;$('startShift').disabled=busy||!!run||!loaded;
 $('syncShift').disabled=busy||!run;$('endShift').disabled=busy||!run;
 $('sessionStatus').textContent=run?'Sesi aktif · mula '+fmt(run.started_at)+(dirty?' · perubahan belum dihantar':' · rekod diselaraskan'):'Tiada sesi aktif. Pilih laluan admin, Laluan Saya atau import checkpoint dan mulakan rondaan.';
}
async function fetchActive(){let result=await api('patrol_sessions?status=eq.active&user_id=eq.'+encodeURIComponent(profile.id)+'&select=*&limit=1');return result[0]||null}
async function reconcileMember(){
 if(!profile||profile.role!=='member')return false;
 const list=await api('patrol_profiles?id=eq.'+encodeURIComponent(profile.id)+'&select=id,enabled');
 if(!list.length||!list[0].enabled){sessionStorage.setItem('ssd-v6-notice','Akses akaun telah dinyahaktifkan atau dipadam oleh admin.');clearAuth();return true;}
 if(!run)return false;
 const currentId=run.id;const result=await api('patrol_sessions?id=eq.'+encodeURIComponent(currentId)+'&select=*&limit=1');if(run?.id!==currentId)return false;const saved=result[0];
 if(!saved||saved.status==='ended'){clearTimeout(scheduled);run=null;dirty=false;if(saved&&loaded)window.V6_PATROL.restore(saved.checkpoints);controls();notice('commandMessage',saved?.ended_by_admin?'Rondaan dihentikan oleh admin. Rekod terakhir telah disimpan.':'Sesi rondaan telah tamat di server.');return true;}
 return false;
}
async function enroll(){
 const user=await request('/auth/v1/user');const result=await api('patrol_profiles?id=eq.'+encodeURIComponent(user.id)+'&select=*');
 profile=result[0];if(!profile||!profile.enabled)throw new Error('Akaun belum diluluskan oleh admin.');
 $('identity').textContent=profile.full_name+' · '+profile.team;show('access',false);show('logout');show('commandPanel');roleControls();
 $('commandHeading').textContent=profile.role==='admin'?'Dashboard Command Center':'Rondaan anggota';
 $('commandSubtitle').textContent=profile.full_name+' · '+profile.team;
 notice('commandMessage','Akses disahkan. Waktu rekod: Malaysia (MYT).');
 initPasswordChange({request,ensure,saveSession,email:user.email});
 if(profile.role==='admin'){dashboard=createDashboard({api,fmt});await refreshAdmin();await initAdminUsers({rpc,api,request,ensure,refreshAdmin,profile});adminRoutes=initAdminRoutes({api,rpc,fmt,profiles})}else{
  run=await fetchActive();window.V6_USER_ID=profile.id;window.V6_TEAM=profile.team;show('patrolApp');show('reset');
  await import('./patrol-app.js?v=v641-20261225-r1');loaded=true;
  $('team').value=profile.team;$('team').readOnly=true;
  if(run){window.V6_PATROL.restore(run.checkpoints)}
  dirty=false;controls();
  memberRoutes=initMemberRoutes({api,fmt,canLoad:()=>loaded&&!busy&&!run,loadRoute:r=>{if(!loaded||busy||run)throw Error('Sesi rondaan sedang berjalan.');window.V6_PATROL.loadAssigned(r.checkpoints,r.title);dirty=false;controls();}});
  personalRoutes=initPersonalRoutes({api,rpc,fmt,canLoad:()=>loaded&&!busy&&!run,loadRoute:r=>{if(!loaded||busy||run)throw Error('Sesi rondaan sedang berjalan.');window.V6_PATROL.loadAssigned(r.checkpoints,r.title,'Laluan Saya');dirty=false;controls();}});
  window.addEventListener('v6:change',()=>{if(run){dirty=true;change++;controls();queueSync()}});
 }
 await heartbeat();setInterval(async()=>{if(!document.hidden){await heartbeat();if(profile?.role==='admin')await refreshAdmin(false);else if(!busy){try{const ended=await reconcileMember();if(!ended&&run&&dirty)await sync(false)}catch(e){notice('commandMessage','Status sesi belum dapat disemak: '+e.message,true)}}}},60000);
}
let scheduled=null;
function queueSync(){clearTimeout(scheduled);scheduled=setTimeout(()=>sync(false),1800)}
async function start(){
 if(busy||run||!loaded)return;
 if(!window.V6_PATROL.snapshot().length){notice('commandMessage','Import sekurang-kurangnya satu checkpoint dahulu.',true);return}
 if(!confirm('Mulakan sesi baru? Status lawatan lama akan dikosongkan dalam senarai tempatan dan rekod sesi baharu dihantar ke pusat kawalan.'))return;
 busy=true;controls();$('patrolApp').inert=true;try{window.V6_PATROL.resetVisits();run=record(await rpc('patrol_start',{p_checkpoints:window.V6_PATROL.snapshot()}));dirty=false;notice('commandMessage','Sesi rondaan telah direkodkan.')}catch(e){notice('commandMessage','Tidak dapat mula: '+e.message,true)}finally{busy=false;$('patrolApp').inert=false;controls()}
}
async function sync(end=false){
 if(busy||!run||!loaded)return;
 if(!end&&!dirty)return;
 if(end&&!confirm('Tamatkan sesi dan simpan rekod terkini?'))return;
 if(end&&window.V6_PATROL.snapshot().some(p=>!p.done)&&!confirm('Masih ada checkpoint belum selesai. Tamatkan juga?'))return;
 busy=true;controls();if(end)$('patrolApp').inert=true;let version=change;
 try{run=record(await rpc('patrol_sync',{p_id:run.id,p_revision:run.revision,p_checkpoints:window.V6_PATROL.snapshot(),p_end:end}));dirty=version!==change;notice('commandMessage',end?'Sesi tamat. Rekod disimpan.':'Rekod terakhir dihantar: '+fmt(run.updated_at));if(end){run=null;dirty=false;}else if(dirty)queueSync()}
 catch(e){dirty=true;let ended=false;try{ended=await reconcileMember()}catch{}if(!ended)notice('commandMessage','Rekod belum dihantar: '+e.message+' · Cuba Hantar rekod semula. Jika sesi telah berubah, log masuk semula untuk memuat rekod server.',true)}
 finally{busy=false;$('patrolApp').inert=false;controls()}
}
async function getProfiles(){let all=[];for(let offset=0;offset<10000;offset+=500){let batch=await api('patrol_profiles?select=*&order=id&limit=500&offset='+offset);all.push(...batch);if(batch.length<500)break}return all}
async function refreshAdmin(reset=true){
 if(busy)return;busy=true;
 try{
 profiles=await getProfiles();adminRoutes?.updateProfiles(profiles);
 if(reset){rows=[];page=0;more=true}
 const max=reset?PAGE:Math.max(PAGE,(page+1)*PAGE);
 let data=await api('patrol_sessions?select=*&order=started_at.desc,id.desc&limit='+Math.min(max,1000));
 rows=data;page=Math.ceil(data.length/PAGE)-1;more=data.length>=max&&max<1000;
 renderAdmin();await dashboard?.refresh(profiles);notice('commandMessage','Dikemas kini '+fmt(new Date().toISOString())+' · KPI sesi berdasarkan '+rows.length+' rekod terkini yang dimuat.');
 }catch(e){notice('commandMessage','Rekod tidak dapat dimuat: '+e.message,true)}finally{busy=false}
}
async function nextPage(){if(busy||!more)return;busy=true;try{let data=await api('patrol_sessions?select=*&order=started_at.desc,id.desc&limit='+PAGE+'&offset='+rows.length);rows.push(...data.filter(x=>!rows.some(y=>y.id===x.id)));page++;more=data.length===PAGE&&rows.length<1000;renderAdmin()}catch(e){notice('commandMessage',e.message,true)}finally{busy=false}}
function renderAdmin(){
 const member=profiles.filter(x=>x.role==='member'&&x.enabled),online=p=>p.last_seen&&Date.now()-Date.parse(p.last_seen)<180000;

 $('memberList').replaceChildren();for(const p of member){let box=el('div','','admin-item');box.append(el('strong',p.full_name+' · '+p.team),el('small',(online(p)?'● Aktif baru-baru ini':'○ Tiada isyarat terkini'),online(p)?'online':'offline'),el('small','Aktiviti terakhir: '+fmt(p.last_seen)));$('memberList').append(box)}
 if(!member.length)$('memberList').append(el('p','Belum ada anggota diluluskan.'));
 const search=$('searchRuns').value.toLowerCase(),status=$('statusRuns').value;
 $('runList').replaceChildren();
 for(const r of rows){let p=profiles.find(p=>p.id===r.user_id),name=p?.full_name||'Akaun tidak tersedia';if(status&&r.status!==status||!(name+' '+r.team).toLowerCase().includes(search))continue;let box=el('div','','admin-item'),done=r.checkpoints.filter(x=>x.done).length;
 box.append(el('strong',name+' · '+r.team),el('small',(r.status==='active'?'Sedang berjalan':r.ended_by_admin?'Dihentikan oleh admin':'Tamat')+' · '+done+'/'+r.checkpoints.length+' selesai'),el('small','Mula '+fmt(r.started_at)+' · Kemas kini '+fmt(r.updated_at)+(r.ended_at?' · Tamat '+fmt(r.ended_at):'')));
 let d=el('details'),list=el('ol');d.append(el('summary','Lihat checkpoint'));for(const c of r.checkpoints)list.append(el('li',c.name+' · '+(c.done?'Selesai '+fmt(c.visited)+' ('+c.method+')':'Belum selesai')));d.append(list);box.append(d);if(r.status==='active'&&p?.role==='member'&&Object.hasOwn(p,'archived_at')&&!p.archived_at){const stop=el('button','Hentikan rondaan','danger member-stop');stop.type='button';stop.onclick=async()=>{if(busy||!confirm('Hentikan rondaan '+name+'? Rekod terakhir yang diterima server dikekalkan.'))return;busy=true;stop.disabled=true;try{const count=await rpc('patrol_admin_stop_member',{p_id:r.user_id});busy=false;await refreshAdmin();notice('commandMessage',count>0?'Rondaan dihentikan oleh admin.':'Tiada sesi aktif untuk dihentikan.')}catch(e){notice('commandMessage','Rondaan tidak dapat dihentikan: '+e.message,true)}finally{busy=false;stop.disabled=false}};box.append(stop)}$('runList').append(box)}
 if(!$('runList').children.length)$('runList').append(el('p','Tiada rekod sepadan.'));
 $('moreRuns').disabled=!more;
}
function csv(v){let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
function download(){let out=[['ID_SESI','NAMA','TEAM','STATUS_SESI','MULA_MYT','TAMAT_MYT','KEMAS_KINI_MYT','TURUTAN','PEPASANGAN','LATITUDE','LONGITUDE','STATUS_CHECKPOINT','LAWATAN_MYT','KAEDAH']];for(const r of rows){let name=profiles.find(p=>p.id===r.user_id)?.full_name||'';for(const [i,c] of r.checkpoints.entries())out.push([r.id,name,r.team,r.status,fmt(r.started_at),fmt(r.ended_at),fmt(r.updated_at),i+1,c.name,c.lat,c.lon,c.done?'SELESAI':'BELUM SELESAI',fmt(c.visited),c.method])}let u=URL.createObjectURL(new Blob(['\ufeff'+out.map(r=>r.map(csv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));let a=document.createElement('a');a.href=u;a.download='SSD_PATROL_REKOD.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function clearAuth(){sessionStorage.removeItem(KEY);if(profile)sessionStorage.removeItem('ssd-v6-draft-'+profile.id);location.reload()}
const maskLoginPassword=wireVisibility('password','loginTogglePassword');
$('loginForm').onsubmit=async e=>{e.preventDefault();maskLoginPassword();$('loginButton').disabled=true;try{saveSession(await request('/auth/v1/token?grant_type=password',{method:'POST',token:false,body:{email:$('email').value.trim(),password:$('password').value}}));$('password').value='';await enroll()}catch(e){sessionStorage.removeItem(KEY);session=null;show('access');show('commandPanel',false);show('patrolApp',false);show('logout',false);show('reset',false);notice('authMessage',e.message,true)}finally{$('loginButton').disabled=false}};
$('logout').onclick=async()=>{if(busy)return;if(run&&dirty&&!confirm('Rekod belum dihantar. Log keluar tanpa menyelaraskan perubahan?'))return;try{await ensure();await request('/auth/v1/logout?scope=local',{method:'POST'})}catch{}clearAuth()};
$('startShift').onclick=start;$('syncShift').onclick=()=>{dirty=true;sync(false)};$('endShift').onclick=()=>sync(true);$('refreshCommand').onclick=()=>refreshAdmin();$('searchRuns').oninput=renderAdmin;$('statusRuns').onchange=renderAdmin;$('moreRuns').onclick=nextPage;$('exportAdmin').onclick=download;
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&profile){heartbeat();if(profile.role==='member'&&!busy)reconcileMember().catch(()=>{})}});
window.addEventListener('beforeunload',e=>{if(run&&dirty){e.preventDefault();e.returnValue=''}});
if(!configured){show('setupNotice')}else{show('loginForm');const priorNotice=sessionStorage.getItem('ssd-v6-notice');if(priorNotice){sessionStorage.removeItem('ssd-v6-notice');notice('authMessage',priorNotice,true)}try{session=JSON.parse(sessionStorage.getItem(KEY));if(session){await ensure();await enroll()}}catch(e){sessionStorage.removeItem(KEY);session=null;show('access');show('commandPanel',false);show('patrolApp',false);show('logout',false);show('reset',false);notice('authMessage',e.message,true)}}
