// V6.1 admin management UI: no private keys or elevated permissions in browser.
const node=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x};
const field=(id)=>document.getElementById(id);
const fmt=s=>s?new Date(s).toLocaleString('ms-MY',{timeZone:'Asia/Kuala_Lumpur'}):'—';
export function wireVisibility(inputId,buttonId){
 const input=field(inputId),button=field(buttonId);
 if(!input||!button)return ()=>{};
 const paint=visible=>{input.type=visible?'text':'password';button.innerHTML=visible?'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>':'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg>';button.setAttribute('aria-pressed',String(visible));button.setAttribute('aria-label',visible?'Sembunyi kata laluan':'Papar kata laluan');button.removeAttribute('title')};
 const mask=()=>paint(false);
 mask();button.onclick=()=>paint(input.type==='password');
 document.addEventListener('visibilitychange',()=>{if(document.hidden)mask()});
 return mask;
}
// Generate a unique initial credential on the device, using cryptographic randomness.
export function generateInitialPassword(){
 const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%&*+-_'];
 const alphabet=groups.join('');
 const randomIndex=n=>{const buf=new Uint32Array(1),limit=Math.floor(4294967296/n)*n;do{crypto.getRandomValues(buf)}while(buf[0]>=limit);return buf[0]%n};
 const chars=groups.map(g=>g[randomIndex(g.length)]);
 while(chars.length<16)chars.push(alphabet[randomIndex(alphabet.length)]);
 for(let i=chars.length-1;i>0;i--){const j=randomIndex(i+1);[chars[i],chars[j]]=[chars[j],chars[i]]}
 return chars.join('');
}
export async function initAdminUsers({rpc,api,request,ensure,refreshAdmin,profile}){
 if(profile.role!=='admin'||field('v61Panel'))return;
 const section=node('section',undefined,'card admin-card');section.id='v61Panel';
 section.innerHTML=`<div class="command-title"><div><h2>Pengurusan anggota · V6.2 r5</h2><p>Daftar dan kemas kini akaun anggota yang diluluskan.</p></div><button id="v61Refresh" class="secondary">Semak sambungan</button></div>
 <p id="v61Notice" class="notice" role="status">Menyemak backend…</p>
 <div id="v61Management" hidden>
 <details id="v61CreateDetails"><summary><strong>＋ Daftar anggota baharu</strong></summary><p id="v61CreateStatus">Menyemak fungsi pendaftaran…</p>
 <form id="v61Create" autocomplete="off"><label for="v61Email">Email anggota</label><input id="v61Email" type="email" required maxlength="254"><label for="v61Name">Nama penuh</label><input id="v61Name" required maxlength="150"><label for="v61Team">Pasukan</label><input id="v61Team" required maxlength="100"><label for="v61Worker">No. pekerja (pilihan)</label><input id="v61Worker" maxlength="40"><label for="v61Password">Kata laluan permulaan</label><div class="password-field"><input id="v61Password" type="password" autocomplete="off" maxlength="72" readonly aria-describedby="v61PasswordCount"><button id="v61TogglePassword" type="button" class="password-eye" aria-controls="v61Password" aria-pressed="false" aria-label="Papar kata laluan" ><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg></button></div><small id="v61PasswordCount" aria-live="polite" style="display:block;margin-top:6px;color:#526778">Dijana automatik</small><div class="command-actions initial-password-actions"><button id="v61Regenerate" type="button" class="secondary">Jana semula</button><button id="v61CopyInitial" type="button" class="secondary">Salin kata laluan</button></div><label><input id="v61Verified" type="checkbox" required style="width:auto"> Saya telah mengesahkan email anggota dan mendapat kebenaran pendaftaran.</label><p>Kod pengaktifan dihantar melalui e-mel selepas pendaftaran apabila auto email tersedia.</p><button id="v61CreateBtn" class="primary" type="submit" disabled>Daftar anggota</button></form></details>
 <div id="v61CredentialReceipt" class="notice" hidden><strong>Akaun berjaya didaftarkan</strong><p id="v61ReceiptEmail"></p><p id="v62EmailStatus" role="status"></p><label for="v61ReceiptPassword">Kata laluan permulaan</label><div class="password-field"><input id="v61ReceiptPassword" type="password" readonly autocomplete="off"><button id="v61ReceiptEye" type="button" class="password-eye" aria-controls="v61ReceiptPassword" aria-pressed="false" aria-label="Papar kata laluan"></button></div><p>Kata laluan sementara ini hanya untuk kegunaan alternatif melalui saluran peribadi. Ia tidak dihantar dalam e-mel dan tidak boleh dipaparkan semula selepas ditutup.</p><div class="command-actions"><button id="v61ReceiptCopy" class="primary" type="button">Salin kata laluan</button><button id="v61ReceiptClose" class="secondary" type="button">Tutup</button></div><small id="v61ReceiptMessage" role="status"></small></div>
 <label for="v61Search">Cari nama, e-mel, pasukan atau nombor pekerja</label><input id="v61Search" placeholder="Cari anggota">
 <label for="v61Filter">Status akses</label><select id="v61Filter"><option value="">Semua akaun</option><option value="active">Aktif</option><option value="disabled">Dinyahaktif</option></select>
 <div id="v61List" class="admin-list"></div>
 <form id="v61Edit" hidden><h3>Kemas kini profil anggota</h3><label for="v61EditName">Nama penuh</label><input id="v61EditName" maxlength="150" required><label for="v62EditEmail">Alamat e-mel berdaftar</label><input id="v62EditEmail" type="email" readonly autocomplete="off"><label for="v61EditTeam">Pasukan</label><input id="v61EditTeam" maxlength="100" required><label for="v61EditWorker">No. pekerja</label><input id="v61EditWorker" maxlength="40"><label><input id="v61EditEnabled" type="checkbox" style="width:auto"> Akses aktif</label><div class="command-actions"><button id="v61Save" class="primary" type="submit">Simpan</button><button id="v61Cancel" type="button" class="secondary">Batal</button><button id="v62Delete" type="button" class="danger" hidden>Padam</button></div><p id="v62DeleteNotice" class="notice" role="status" hidden></p></form>
 <details><summary><strong>Audit pengurusan akaun · 30 perubahan terakhir</strong></summary><div id="v61Audit" class="admin-list"></div></details>
 </div>`;
 document.getElementById('adminControls').insertBefore(section,document.getElementById('adminControls').children[1]);
 let roster=[],editing=null,working=false,ready=false,edgeReady=false,autoEmail=false,deleteReady=false,emailReady=false,archiveReady=false,activeIds=new Set();
 const pw=field('v61Password'),mask=wireVisibility('v61Password','v61TogglePassword'),receiptMask=wireVisibility('v61ReceiptPassword','v61ReceiptEye');
 let receiptTimer=null;
 const countPassword=()=>{field('v61PasswordCount').textContent=pw.value?'Dijana automatik · '+pw.value.length+' aksara':'Akan dijana apabila borang dibuka'};
 const generate=()=>{if(working)return;pw.value=generateInitialPassword();mask();countPassword();};
 const clearReceipt=()=>{clearTimeout(receiptTimer);field('v61ReceiptPassword').value='';field('v61ReceiptEmail').textContent='';field('v62EmailStatus').textContent='';field('v61ReceiptMessage').textContent='';receiptMask();field('v61CredentialReceipt').hidden=true};
 const showReceipt=(email,password,emailState)=>{clearReceipt();field('v61ReceiptEmail').textContent=email;field('v62EmailStatus').textContent=emailState;field('v61ReceiptPassword').value=password;field('v61CredentialReceipt').hidden=false;receiptTimer=setTimeout(clearReceipt,5*60*1000)};
 async function copyPassword(value,status){if(!value)return;try{await navigator.clipboard.writeText(value);status.textContent='Kata laluan disalin. Kongsi secara peribadi.'}catch{status.textContent='Salin automatik tidak tersedia. Gunakan ikon mata dan salin secara manual.'}}
 field('v61Regenerate').onclick=generate;
 field('v61CopyInitial').onclick=()=>copyPassword(pw.value,field('v61PasswordCount'));
 field('v61ReceiptCopy').onclick=()=>copyPassword(field('v61ReceiptPassword').value,field('v61ReceiptMessage'));
 field('v61ReceiptClose').onclick=clearReceipt;
 field('v61CreateDetails').addEventListener('toggle',()=>{if(field('v61CreateDetails').open){clearReceipt();if(!pw.value)generate()}else{mask();if(!working){pw.value='';countPassword()}}});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){mask();receiptMask()}});

 const msg=(s,error=false)=>{field('v61Notice').textContent=s;field('v61Notice').classList.toggle('error',error)};
 const callEdge=async body=>{await ensure();return request('/functions/v1/patrol-admin',{method:'POST',body})};
 function syncDelete(){const btn=field('v62Delete');const eligible=!!(editing&&editing.role==='member'&&editing.enabled===false&&!field('v61EditEnabled').checked);btn.hidden=!eligible;btn.disabled=working||!eligible||!deleteReady;if(eligible&&!deleteReady){const warning=field('v62DeleteNotice');warning.textContent='Fungsi Padam belum tersedia. Jalankan migration-v62-delete.sql dan klik Semak sambungan.';warning.classList.add('error');warning.hidden=false;}}
 function openEdit(p,scroll=true){editing=p;field('v61EditName').value=p.full_name;field('v62EditEmail').value=p.email||'';field('v62EditEmail').placeholder=emailReady?'Tiada e-mel berdaftar':'E-mel belum tersedia';field('v61EditTeam').value=p.team;field('v61EditWorker').value=p.employee_no||'';field('v61EditEnabled').checked=p.enabled;field('v61Edit').hidden=false;field('v62DeleteNotice').hidden=true;syncDelete();if(scroll)field('v61Edit').scrollIntoView({behavior:'smooth',block:'center'})}
 function lock(v){working=v;field('v61CreateBtn').disabled=v||!edgeReady;field('v61Save').disabled=v;field('v61Refresh').disabled=v;field('v61Regenerate').disabled=v;field('v61CopyInitial').disabled=v;syncDelete();}
 function render(){
  const list=field('v61List'),q=field('v61Search').value.trim().toLowerCase(),status=field('v61Filter').value;list.replaceChildren();
  for(const p of roster){
   if(status==='active'&&!p.enabled||status==='disabled'&&p.enabled||![p.full_name,p.email,p.team,p.employee_no].join(' ').toLowerCase().includes(q))continue;
   const box=node('div',undefined,'admin-item');box.append(node('strong',p.full_name),node('small',p.email||(!emailReady?'E-mel belum tersedia':'Tiada e-mel berdaftar')),node('small',p.team+' · No. pekerja: '+(p.employee_no||'—')),node('small',(p.role==='admin'?'Pentadbir':'Anggota')+' · '+(p.enabled?'Akses aktif':'Dinyahaktif'),p.enabled?'online':'offline'));
   if(p.role==='member'){const edit=node('button','Edit akses / profil','secondary');edit.type='button';edit.onclick=()=>{if(working)return;openEdit(p)};box.append(edit);if(archiveReady&&activeIds.has(p.id)){const stop=node('button','Hentikan rondaan','danger member-stop');stop.type='button';stop.onclick=()=>stopMember(p,stop);box.append(stop,node('small','Rondaan sedang berjalan','online'))}if(p.enabled===false){const remove=node('button','Padam','danger member-delete');remove.type='button';remove.disabled=!deleteReady;const warning=node('small',deleteReady?'':'Fungsi Padam belum tersedia. Jalankan migration-v62-delete.sql dan Semak sambungan.');warning.setAttribute('role','status');warning.hidden=deleteReady;remove.onclick=()=>deleteMember(p,warning,remove);box.append(remove,warning)}if(p.enabled&&autoEmail){const resend=node('button','Hantar semula kod','secondary');resend.type='button';resend.onclick=async()=>{if(working||!edgeReady||!autoEmail)return;if(!confirm('Hantar kod penetapan kata laluan kepada '+p.full_name+'?'))return;lock(true);resend.disabled=true;try{const result=await callEdge({action:'resend_activation',id:p.id});msg(result.email_requested===true?'Permintaan e-mel diterima. Minta anggota semak Inbox atau Spam.':'E-mel tidak dapat dihantar. Semak SMTP atau tunggu sebelum cuba semula.',result.email_requested!==true)}catch(e){msg('Penghantaran tidak berjaya: '+e.message,true)}finally{resend.disabled=false;lock(false)}};box.append(resend)}}
   list.append(box)
  }
  if(!list.children.length)list.append(node('p','Tiada akaun sepadan.'));
 }
 async function load(){
  if(working)return;lock(true);try{
   ready=(await rpc('patrol_admin_ready'))===true;
   if(!ready)throw Error('Akses admin tidak dibenarkan');
   try{deleteReady=(await rpc('patrol_admin_delete_ready'))===true}catch{deleteReady=false}
   try{archiveReady=(await rpc('patrol_admin_archive_ready'))===true}catch{archiveReady=false}
   activeIds=new Set();if(archiveReady){try{for(let offset=0;;offset+=500){const batch=await api('patrol_sessions?select=user_id&status=eq.active&order=user_id&limit=500&offset='+offset);for(const s of batch)activeIds.add(s.user_id);if(batch.length<500)break}}catch{activeIds=new Set()}}
   syncDelete();
   field('v61Management').hidden=false;
   roster=[];emailReady=true;for(let offset=0;offset<10000;offset+=500){const batch=await api('patrol_profiles?select=id,full_name,team,role,enabled,employee_no'+(archiveReady?'&archived_at=is.null':'')+'&order=full_name.asc,id.asc&limit=500&offset='+offset);if(batch.length&&emailReady){try{const mail=await rpc('patrol_admin_member_emails',{p_ids:batch.map(p=>p.id)});const lookup=new Map(mail.map(m=>[m.id,m.email]));for(const p of batch)p.email=lookup.get(p.id)||''}catch{emailReady=false}}roster.push(...batch);if(batch.length<500)break}
   render();
   const audit=await api('patrol_account_audit?select=actor_id,target_id,action,created_at&order=created_at.desc,id.desc&limit=30');
   field('v61Audit').replaceChildren();const labels={CREATE_MEMBER:'Daftar anggota',UPDATE_MEMBER:'Kemas kini profil',ENABLE_MEMBER:'Aktifkan akses',DISABLE_MEMBER:'Nyahaktif akses',DELETE_MEMBER:'Padam akaun',STOP_PATROL:'Hentikan rondaan'};
   for(const x of audit){const row=node('div',undefined,'admin-item'),by=roster.find(p=>p.id===x.actor_id)?.full_name||'Pentadbir',target=roster.find(p=>p.id===x.target_id)?.full_name||('Akaun · '+x.target_id.slice(0,8));row.append(node('strong',(labels[x.action]||x.action)+' · '+target),node('small',by+' · '+fmt(x.created_at)));field('v61Audit').append(row)}
   if(!audit.length)field('v61Audit').append(node('p','Tiada perubahan akaun melalui V6.1.'));
   try{const status=await callEdge({action:'status'});edgeReady=status.ready===true;autoEmail=edgeReady&&status.auto_email===true}catch{edgeReady=false;autoEmail=false}
   render();
   field('v61CreateStatus').textContent=edgeReady?(autoEmail?'Auto email aktif · kod dihantar selepas pendaftaran.':'Pendaftaran tersedia · auto email menunggu deploy Edge Function V6.2.'):'Pendaftaran baharu belum tersedia. Deploy Edge Function patrol-admin dahulu. Pengurusan profil tetap tersedia.';
   msg('Pengurusan akaun aktif · '+roster.length+' profil.'+(!emailReady?' Paparan e-mel belum tersedia. Jalankan migration-v62-email.sql dan Semak sambungan.':'')+(!archiveReady?' Fungsi hentikan rondaan dan arkib menunggu migrasi V6.2 r5.':'')); 
  }catch(e){ready=false;edgeReady=false;deleteReady=false;emailReady=false;archiveReady=false;field('v61Management').hidden=true;msg('Pengurusan V6.1 belum tersedia. Jalankan migration-v61.sql atau semak akses admin. '+e.message,true)}finally{lock(false)}
 }
 field('v61Search').oninput=render;field('v61Filter').onchange=render;field('v61Refresh').onclick=load;field('v61Cancel').onclick=()=>{field('v61Edit').hidden=true;editing=null;syncDelete()};
 field('v61EditEnabled').onchange=syncDelete;
 async function stopMember(target,button){if(working||!ready||!archiveReady||target.role!=='member'||!activeIds.has(target.id))return;if(!confirm('Hentikan rondaan '+target.full_name+'? Checkpoint terakhir yang diterima server dikekalkan. Perubahan belum diselaraskan mungkin tidak disimpan.'))return;lock(true);button.disabled=true;try{const stopped=await rpc('patrol_admin_stop_member',{p_id:target.id});lock(false);await load();await refreshAdmin();msg(stopped>0?'Rondaan '+target.full_name+' dihentikan oleh admin.':'Tiada sesi aktif untuk dihentikan.')}catch(e){msg('Rondaan tidak dapat dihentikan: '+e.message,true)}finally{lock(false);button.disabled=false}}
 async function deleteMember(target,warning,button){
  if(working||!ready||!deleteReady||!target||target.role!=='member'||target.enabled!==false)return;
  if(!confirm('Padam kekal akaun '+target.full_name+'? '+(archiveReady?'Sesi aktif akan dihentikan. Akaun log masuk dibuang tetapi sejarah rondaan dikekalkan.':'Akaun log masuk akan dibuang. Akaun yang mempunyai rekod rondaan tidak akan dipadam.')))return;
  lock(true);button.disabled=true;warning.hidden=true;let deleted=false;
  try{if((await rpc('patrol_admin_delete_member',{p_id:target.id}))!==true)throw Error('Status pemadaman tidak dapat disahkan. Muat semula dahulu.');deleted=true;if(editing?.id===target.id){editing=null;field('v61Edit').hidden=true;}lock(false);await load();await refreshAdmin();msg('Akaun '+target.full_name+' berjaya dipadam.'+(archiveReady?' Sejarah rondaan dikekalkan.':''))}
  catch(e){if(deleted){msg('Akaun dipadam, tetapi paparan belum dimuat semula.',true)}else{warning.textContent='Pemadaman tidak berjaya: '+e.message;warning.classList.add('error');warning.hidden=false;msg(warning.textContent,true)}}
  finally{lock(false);if(!deleted)button.disabled=!deleteReady;}
 }
 field('v62Delete').onclick=()=>{if(!editing||field('v61EditEnabled').checked)return;return deleteMember(editing,field('v62DeleteNotice'),field('v62Delete'))};
 field('v61Create').onsubmit=async e=>{e.preventDefault();if(working||!ready||!edgeReady)return;if(!pw.value)generate();const email=field('v61Email').value.trim(),password=pw.value;lock(true);mask();let created=false;try{
   const result=await callEdge({action:'create',email,password,full_name:field('v61Name').value,team:field('v61Team').value,employee_no:field('v61Worker').value,confirm_verified:field('v61Verified').checked});
   created=true;field('v61Create').reset();pw.value='';countPassword();field('v61CreateDetails').open=false;const emailState=result.email_requested===true?'Permintaan e-mel pengaktifan diterima. Semak Inbox atau Spam.':result.email_requested===false?'Akaun dibuat tetapi e-mel gagal. Gunakan Hantar semula kod pada profil anggota.':'Akaun dibuat. Auto email belum aktif pada backend ini.';showReceipt(email,password,emailState);lock(false);await load();await refreshAdmin();msg('Akaun anggota berjaya didaftarkan. '+emailState,result.email_requested===false);
  }catch(e){msg((created?'Akaun berjaya didaftarkan tetapi paparan belum dimuat semula: ':'Pendaftaran gagal: ')+e.message,true)}finally{mask();lock(false)}};
 field('v61Edit').onsubmit=async e=>{e.preventDefault();if(working||!ready||!editing)return;const next=field('v61EditEnabled').checked;if(editing.enabled&&!next&&!confirm('Nyahaktif akaun ini? Sesi rondaan aktif akan ditamatkan dan rekod dikekalkan.'))return;lock(true);
  try{const targetId=editing.id;await rpc('patrol_admin_update_member',{p_id:targetId,p_full_name:field('v61EditName').value,p_team:field('v61EditTeam').value,p_employee_no:field('v61EditWorker').value,p_enabled:next});editing=null;field('v61Edit').hidden=true;lock(false);await load();await refreshAdmin();if(!next&&ready){const p=roster.find(x=>x.id===targetId);if(p)openEdit(p,false)}msg('Perubahan profil disimpan.'+(!next&&deleteReady?' Akaun nyahaktif kini boleh dipadam.':''))}catch(e){msg('Kemas kini gagal: '+e.message,true)}finally{lock(false)}};
 await load();
}
export function initPasswordChange({request,ensure,saveSession,email}){
 if(field('v61PasswordPanel'))return;
 const panel=node('details',undefined,'card shift-card');panel.id='v61PasswordPanel';
 panel.innerHTML=`<summary><strong>Tukar kata laluan akaun</strong></summary><form id="v61ChangePass"><label for="v61OldPass">Kata laluan semasa</label><div class="password-field"><input id="v61OldPass" type="password" autocomplete="current-password" required><button id="v61OldPassToggle" type="button" class="password-eye" aria-controls="v61OldPass" aria-pressed="false" aria-label="Papar kata laluan" ><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg></button></div><label for="v61NewPass">Kata laluan baharu</label><div class="password-field"><input id="v61NewPass" type="password" autocomplete="new-password" required maxlength="72"><button id="v61NewPassToggle" type="button" class="password-eye" aria-controls="v61NewPass" aria-pressed="false" aria-label="Papar kata laluan" ><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg></button></div><label for="v61ConfirmPass">Ulang kata laluan baharu</label><div class="password-field"><input id="v61ConfirmPass" type="password" autocomplete="new-password" required maxlength="72"><button id="v61ConfirmPassToggle" type="button" class="password-eye" aria-controls="v61ConfirmPass" aria-pressed="false" aria-label="Papar kata laluan" ><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/><path d="M3 3l18 18"/></svg></button></div><button id="v61ChangeBtn" class="secondary" type="submit">Tukar kata laluan</button><p id="v61ChangeMsg" role="status"></p></form>`;
 document.getElementById('commandPanel').append(panel);
 const masks=['v61OldPass','v61NewPass','v61ConfirmPass'].map(id=>wireVisibility(id,id+'Toggle'));panel.addEventListener('toggle',()=>{if(!panel.open)masks.forEach(mask=>mask())});
 field('v61ChangePass').onsubmit=async e=>{e.preventDefault();const old=field('v61OldPass').value,next=field('v61NewPass').value;if(!email||next!==field('v61ConfirmPass').value||old===next){field('v61ChangeMsg').textContent='Semak kata laluan baharu dan pengesahan.';return}field('v61ChangeBtn').disabled=true;try{await ensure();const s=await request('/auth/v1/token?grant_type=password',{method:'POST',token:false,body:{email,password:old}});saveSession(s);await request('/auth/v1/user',{method:'PUT',body:{password:next}});field('v61ChangeMsg').textContent='Kata laluan berjaya ditukar.';field('v61ChangePass').reset()}catch(e){field('v61ChangeMsg').textContent='Tidak berjaya: '+e.message}finally{field('v61OldPass').value='';field('v61NewPass').value='';field('v61ConfirmPass').value='';masks.forEach(mask=>mask());field('v61ChangeBtn').disabled=false}};
}
