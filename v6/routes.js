import {coordinate,importFile} from '../import.js';
import {optimize,total} from '../route.js';
const $=id=>document.getElementById(id);
const PAGE=50,LIMIT=500;
const fields='id,title,target_team,target_user,enabled,checkpoint_count,revision,updated_at';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,fn,cls='secondary')=>{const b=el('button',text,cls);b.type='button';b.onclick=fn;return b};
const clean=p=>({id:String(p.id),name:String(p.name).trim(),lat:p.lat,lon:p.lon,done:false,visited:null,method:null});
const pointKey=p=>p.lat.toFixed(7)+','+p.lon.toFixed(7);
const needsName=s=>!s.trim()||/^checkpoint\s*\d*$/i.test(s.trim())||s.trim()==='Nama pepasangan perlu semak';
const id=()=>crypto.randomUUID();
function notify(n,msg,error=false){n.textContent=msg;n.classList.toggle('error',error);n.hidden=!msg}
function errorMessage(e){return /PGRST205|schema cache|patrol_routes.*(?:not find|does not exist)|Could not find the table/i.test(e.message)?'Modul belum diaktifkan. Admin perlu jalankan migrasi pangkalan data V6.4 dan muat semula.':e.message}
function panel(container,html,rootId){const old=$(rootId);if(old)old.remove();const root=el('section',undefined,'card route64');root.id=rootId;root.innerHTML=html;return root}
async function loadRecord(api,rid,table='patrol_routes'){const data=await api(table+'?id=eq.'+encodeURIComponent(rid)+'&select=*&limit=1');if(!data?.length)throw Error('Laluan tidak tersedia atau akses telah ditarik balik.');return data[0]}
export function initAdminRoutes({api,rpc,fmt,profiles=[],personal=false,canLoad=()=>false,loadRoute}){
 const table=personal?'patrol_personal_routes':'patrol_routes',prefix=personal?'patrol_personal_route':'patrol_route',listFields=personal?'id,title,enabled,checkpoint_count,revision,updated_at':fields;
 const parent=$(personal?'commandPanel':'adminControls');const root=panel(parent,'<div class="command-title"><div><h2>Pengurusan laluan berpusat</h2><p>Sediakan checkpoint dan tetapkan kepada pasukan atau anggota.</p></div><button class="secondary" id="r64Refresh" type="button">Muat semula</button></div><p class="notice" id="r64Notice" role="status" hidden></p><div class="r64-actions"><button class="primary" id="r64New" type="button">＋ Laluan baharu</button></div><div id="r64Editor" class="r64-editor" hidden><h3 id="r64EditorTitle">Laluan baharu</h3><form id="r64Form"><div class="r64-fields"><div><label for="r64Title">Nama laluan</label><input id="r64Title" maxlength="150" required placeholder="Contoh: Rondaan Team 1"></div><div><label for="r64Target">Tetapkan kepada</label><select id="r64Target" required></select></div></div><label class="r64-check"><input id="r64Enabled" type="checkbox" checked> Laluan aktif</label><div class="r64-actions"><input type="file" id="r64Import" accept=".pdf,.xlsx,.csv,.tsv,.png,.jpg,.jpeg,.webp" multiple hidden><button type="button" class="secondary" id="r64ImportBtn">＋ Import PDF / Excel / QR</button><button type="button" class="secondary" id="r64Sort">Susun terdekat</button><button type="button" class="secondary" id="r64Clear">Kosongkan senarai</button></div><small class="r64-muted">Susun terdekat mengekalkan checkpoint pertama sebagai titik mula. Jarak anggaran garis lurus, bukan jalan sebenar.</small><details class="r64-add"><summary>＋ Tambah checkpoint manual</summary><div class="r64-fields"><div><label for="r64Name">Nama pepasangan</label><input id="r64Name" maxlength="200"></div><div><label for="r64Lat">Latitude</label><input id="r64Lat" inputmode="decimal"></div><div><label for="r64Lon">Longitude</label><input id="r64Lon" inputmode="decimal"></div></div><button id="r64Add" type="button" class="secondary">Tambah lokasi</button></details><p id="r64ImportStatus" role="status" class="r64-muted"></p><div id="r64Points" class="r64-points"></div><div class="r64-actions"><button type="submit" class="primary" id="r64Save">Simpan laluan</button><button type="button" class="secondary" id="r64Cancel">Batal</button></div></form></div><div id="r64List" class="r64-list"></div><button id="r64More" class="secondary" type="button" hidden>Muat laluan seterusnya</button>',personal?'route64Personal':'route64Admin');
 if(personal){parent.insertBefore(root,$('memberControls'));root.querySelector('h2').textContent='Laluan Saya';root.querySelector('.command-title p').textContent='Import, simpan dan kemas kini laluan sendiri.';const target=$('r64Target');target.required=false;target.parentElement.hidden=true;target.disabled=true;}else{parent.insertBefore(root,parent.children[1]||null);const jump=el('a','Pengurusan laluan ↓','r64-jump');jump.href='#route64Admin';parent.querySelector('.dash-hero')?.append(jump);}
 let list=[],offset=0,more=false,draft=null,busy=false,readBusy=false,available=false,people=profiles;
 function showError(msg){notify($('r64Notice'),msg,true)}
 function targetValue(r){return r.target_user?'user:'+r.target_user:'team:'+r.target_team}
 function targetLabel(r){return personal?'Laluan Saya':r.target_user?(people.find(p=>p.id===r.target_user)?.full_name||'Anggota tidak tersedia'):'Pasukan '+r.target_team}
 function populateTargets(){
  if(personal)return;
  const select=$('r64Target'),old=select.value,active=people.filter(p=>p.role==='member'&&p.enabled&&!p.archived_at),teams=[...new Set(active.map(p=>p.team))].sort((a,b)=>a.localeCompare(b,'ms'));
  select.replaceChildren(new Option('Pilih pasukan / anggota',''));
  const group=el('optgroup');group.label='Pasukan';for(const t of teams)group.append(new Option(t,'team:'+t));select.append(group);
  const members=el('optgroup');members.label='Anggota';for(const p of active.sort((a,b)=>a.full_name.localeCompare(b.full_name,'ms')))members.append(new Option(p.full_name+' · '+p.team,'user:'+p.id));select.append(members);
  if(old&&!Array.from(select.options).some(o=>o.value===old)){select.append(new Option('Penerima asal (tidak aktif)',old))}select.value=old;
 }
 function disable(){for(const e of $('r64Form').querySelectorAll('button,input,select'))e.disabled=busy||e.dataset.edge==='true'||(personal&&e.id==='r64Target');$('r64New').disabled=busy||!available;$('r64Refresh').disabled=readBusy||busy;$('r64More').disabled=readBusy||busy;for(const e of $('r64List').querySelectorAll('button'))e.disabled=busy||(e.dataset.use==='true'&&!canLoad())}
 function updateSummary(msg=''){if(!draft)return;const n=draft.points.length,review=draft.points.filter(p=>p.review||needsName(p.name)).length;$('r64ImportStatus').textContent=(msg?msg+' · ':'')+n+' / '+LIMIT+' checkpoint · '+total(draft.points).toFixed(2)+' km garis lurus'+(review?' · '+review+' nama perlu disemak':'');}
 function renderPoints(){
  const wrap=$('r64Points');wrap.replaceChildren();if(!draft)return;
  for(const [i,p] of draft.points.entries()){
   const row=el('div',undefined,'r64-point'),number=el('span',String(i+1).padStart(2,'0'),'r64-number'),body=el('div',undefined,'r64-point-body'),name=el('input');name.value=p.name;name.maxLength=200;name.required=true;name.setAttribute('aria-label','Nama pepasangan '+(i+1));name.oninput=()=>{p.name=name.value;updateSummary()};
   body.append(name,el('small',p.lat.toFixed(7)+', '+p.lon.toFixed(7),'r64-muted'));
   if(p.review){const lab=el('label',undefined,'r64-check'),check=el('input');check.type='checkbox';check.onchange=()=>{p.review=!check.checked;updateSummary()};lab.append(check,document.createTextNode(' Sahkan nama pepasangan'));body.append(lab)}
   const actions=el('div',undefined,'r64-point-actions'),up=btn('↑',()=>move(i,-1)),down=btn('↓',()=>move(i,1)),remove=btn('Padam',()=>{draft.points.splice(i,1);renderPoints()},'danger');up.setAttribute('aria-label','Naikkan checkpoint '+(i+1));down.setAttribute('aria-label','Turunkan checkpoint '+(i+1));up.dataset.edge=String(i===0);down.dataset.edge=String(i===draft.points.length-1);up.disabled=i===0;down.disabled=i===draft.points.length-1;actions.append(up,down,remove);row.append(number,body,actions);wrap.append(row)
  }
  updateSummary();if(busy)disable();
 }
 function move(i,d){const j=i+d;if(j<0||j>=draft.points.length)return;[draft.points[i],draft.points[j]]=[draft.points[j],draft.points[i]];renderPoints()}
 function close(){draft=null;$('r64Editor').hidden=true;$('r64Form').reset();$('r64Points').replaceChildren()}
 function open(r=null){
  if(draft&&!confirm('Buang perubahan laluan yang belum disimpan?'))return;
  draft={id:r?.id??null,revision:r?.revision??0,points:(r?.checkpoints||[]).map(p=>({...clean(p),review:false}))};
  $('r64Form').reset();$('r64Editor').hidden=false;$('r64EditorTitle').textContent=r?'Kemas kini laluan':'Laluan baharu';$('r64Title').value=r?.title||'';$('r64Enabled').checked=r?.enabled??true;populateTargets();
  if(r&&!personal){const v=targetValue(r),s=$('r64Target');if(!Array.from(s.options).some(o=>o.value===v))s.append(new Option(targetLabel(r)+' (tidak aktif)',v));s.value=v}
  renderPoints();$('r64Editor').scrollIntoView({block:'start',behavior:'smooth'});
 }
 function addPoints(points){
  let count=0,dupes=0,excess=0;const seen=new Map(draft.points.map(p=>[pointKey(p),p]));
  for(const p of points){const k=pointKey(p);if(seen.has(k)){dupes++;const old=seen.get(k);if((old.review||needsName(old.name))&&!p.nameNeedsReview&&!needsName(p.name||'')){old.name=p.name;old.review=false}continue}
   if(draft.points.length>=LIMIT){excess++;continue}
   const item={id:id(),lat:p.lat,lon:p.lon,name:String(p.name||'Nama pepasangan perlu semak').slice(0,200),review:!!p.nameNeedsReview||needsName(p.name||'')};draft.points.push(item);seen.set(k,item);count++
  }return {count,dupes,excess}
 }
 function renderList(){
  const wrap=$('r64List');wrap.replaceChildren();
  if(!list.length)wrap.append(el('p',available?(personal?'Belum ada laluan sendiri. Tekan Laluan baharu.':'Belum ada laluan ditetapkan.'):'Laluan belum tersedia.','r64-muted'));
  for(const r of list){
   const item=el('article',undefined,'r64-item'),head=el('div',undefined,'r64-item-head'),name=el('div');name.append(el('strong',r.title),el('small',targetLabel(r)+' · '+r.checkpoint_count+' checkpoint','r64-muted'));head.append(name,el('span',r.enabled?'Aktif':'Dinyahaktif','r64-tag '+(r.enabled?'active':'')));item.append(head,el('small','Kemas kini: '+fmt(r.updated_at),'r64-muted'));
   const actions=el('div',undefined,'r64-actions');
   actions.append(btn('Edit laluan',async()=>{if(busy)return;busy=true;disable();try{open(await loadRecord(api,r.id,table))}catch(e){showError(errorMessage(e))}finally{busy=false;disable();if(draft)renderPoints()}}),btn('Padam',async()=>{if(busy||!confirm('Padam laluan "'+r.title+'"? Sesi rondaan yang telah dimulakan kekal dalam rekod.'))return;busy=true;disable();try{await rpc(prefix+'_delete',{p_id:r.id,p_revision:r.revision});if(draft?.id===r.id)close();if(await refresh())notify($('r64Notice'),'Laluan dipadam.');else showError('Laluan dipadam tetapi senarai gagal dimuat semula.')}catch(e){showError(errorMessage(e))}finally{busy=false;disable()}},'danger'));if(personal&&r.enabled){const use=btn('Guna laluan',async()=>{if(busy||!canLoad()){showError('Tamatkan sesi rondaan dahulu.');return}busy=true;disable();try{const current=await loadRecord(api,r.id,table);if(!current.enabled||!canLoad())throw Error('Laluan tidak aktif atau sesi sedang berjalan.');if(confirm('Guna laluan "'+current.title+'"? Senarai checkpoint tempatan akan digantikan. Rekod sesi terdahulu tidak berubah.')){loadRoute(current);notify($('r64Notice'),'Laluan dimuat. Tekan Mula rondaan apabila bersedia.')}}catch(e){showError(errorMessage(e))}finally{busy=false;disable()}},'primary');use.dataset.use='true';actions.prepend(use)}item.append(actions);wrap.append(item)
  }$('r64More').hidden=!more;disable();
 }
 async function refresh(append=false){
  if(readBusy)return;readBusy=true;disable();try{
   const data=await api(table+'?select='+listFields+'&order=updated_at.desc,id.desc&limit='+PAGE+'&offset='+(append?offset:0));
   if(!Array.isArray(data))throw Error('Format senarai tidak sah');
   list=append?[...new Map([...list,...data].map(r=>[r.id,r])).values()]:data;offset=(append?offset:0)+data.length;more=data.length===PAGE;available=true;notify($('r64Notice'),'');renderList();return true;
  }catch(e){available=false;showError(personal&&/schema cache|Could not find the table|does not exist/i.test(e.message)?'Laluan Saya belum diaktifkan. Admin perlu jalankan migrasi V6.4.1.':errorMessage(e));return false;}finally{readBusy=false;disable()}
 }
 $('r64New').onclick=()=>open();$('r64Refresh').onclick=()=>refresh();$('r64More').onclick=()=>refresh(true);$('r64Cancel').onclick=()=>{if(confirm('Buang perubahan yang belum disimpan?'))close()};
 $('r64ImportBtn').onclick=()=>$('r64Import').click();
 $('r64Import').onchange=async()=>{if(busy||!draft)return;const files=[...$('r64Import').files];if(!files.length)return;busy=true;disable();let added=0,dupes=0,excess=0,errors=[];try{for(const f of files){try{if(f.size>30*1024*1024)throw Error('Had fail 30 MB');const p=await importFile(f,m=>$('r64ImportStatus').textContent=m);if(!p.length)throw Error('Tiada koordinat dikesan');const result=addPoints(p);added+=result.count;dupes+=result.dupes;excess+=result.excess}catch(e){errors.push(f.name+': '+e.message)}}}finally{busy=false;$('r64Import').value='';renderPoints();disable();updateSummary(added+' lokasi ditambah · '+dupes+' pendua'+(excess?' · '+excess+' melebihi had':''));if(errors.length)showError(errors.join(' | '))}};
 $('r64Clear').onclick=()=>{if(draft?.points.length&&confirm('Kosongkan semua checkpoint dalam draf ini?')){draft.points=[];renderPoints()}};
 $('r64Sort').onclick=()=>{if(!draft?.points.length)return;draft.points=optimize(draft.points,null,true);renderPoints();updateSummary('Turutan terdekat disusun')};
 $('r64Add').onclick=()=>{const name=$('r64Name').value.trim(),lat=$('r64Lat').value.trim(),lon=$('r64Lon').value.trim(),p=lat&&lon?coordinate(lat,lon):null;if(!name||needsName(name)||!p){showError('Masukkan nama pepasangan dan koordinat yang sah.');return}const r=addPoints([{...p,name}]);renderPoints();updateSummary(r.count?'Lokasi ditambah':r.dupes?'Lokasi sudah ada':'Had 500 checkpoint dicapai');if(r.count){$('r64Name').value=$('r64Lat').value=$('r64Lon').value=''}};
 $('r64Form').onsubmit=async e=>{e.preventDefault();if(busy||!draft||!available)return;const target=$('r64Target').value;if(!draft.points.length){showError('Import atau tambah sekurang-kurangnya satu checkpoint.');return}if(draft.points.some(p=>p.review||needsName(p.name)||p.name.trim().length>200)){showError('Semak dan sahkan semua nama pepasangan dahulu.');return}if(!personal&&!target){showError('Pilih penerima laluan.');return}busy=true;disable();try{await rpc(prefix+'_save',{p_id:draft.id,p_revision:draft.revision,p_title:$('r64Title').value.trim(),...(personal?{}:{p_team:target.startsWith('team:')?target.slice(5):null,p_user:target.startsWith('user:')?target.slice(5):null}),p_enabled:$('r64Enabled').checked,p_checkpoints:draft.points.map(clean)});close();if(await refresh())notify($('r64Notice'),personal?'Laluan sendiri disimpan.':'Laluan disimpan. Anggota boleh muat laluan jika diaktifkan.');else showError('Laluan disimpan tetapi senarai gagal dimuat semula.')}catch(e){showError(errorMessage(e))}finally{busy=false;disable();if(draft)renderPoints()}};
 populateTargets();disable();refresh();
 return {setDisabled:disable,updateProfiles(p){people=p;populateTargets();renderList()}};
}
export const initPersonalRoutes=options=>initAdminRoutes({...options,personal:true});
export function initMemberRoutes({api,fmt,canLoad,loadRoute}){
 const parent=$('commandPanel'),root=panel(parent,'<div class="command-title"><div><h2>Laluan ditetapkan admin</h2><p>Pilih laluan untuk perancang rondaan.</p></div><button id="r64MemberRefresh" class="secondary" type="button">Muat semula</button></div><p class="notice" id="r64MemberNotice" role="status" hidden></p><div id="r64MemberList" class="r64-list"></div><button type="button" class="secondary" id="r64MemberMore" hidden>Muat laluan seterusnya</button>','route64Assigned');parent.insertBefore(root,$('memberControls'));let list=[],offset=0,more=false,busy=false;
 function render(){const wrap=$('r64MemberList');wrap.replaceChildren();if(!list.length)wrap.append(el('p','Belum ada laluan daripada admin. Import fail masih boleh digunakan.','r64-muted'));for(const r of list){const box=el('article',undefined,'r64-item');box.append(el('strong',r.title),el('small',r.checkpoint_count+' checkpoint · '+fmt(r.updated_at),'r64-muted'));const b=btn('Guna laluan',async()=>{if(busy||!canLoad()){notify($('r64MemberNotice'),'Tamatkan sesi rondaan dahulu sebelum menukar laluan.',true);return}busy=true;setDisabled();try{const route=await loadRecord(api,r.id);if(!route.enabled||!canLoad())throw Error('Laluan tidak aktif atau sesi sedang berjalan.');if(confirm('Muat laluan "'+route.title+'"? Senarai checkpoint tempatan akan digantikan. Rekod sesi terdahulu tidak berubah.')){loadRoute(route);notify($('r64MemberNotice'),'Laluan dimuat. Tekan Mula rondaan apabila bersedia.')}}catch(e){notify($('r64MemberNotice'),errorMessage(e),true)}finally{busy=false;setDisabled()}},'primary');box.append(b);wrap.append(box)}$('r64MemberMore').hidden=!more;setDisabled()}
 function setDisabled(){for(const b of $('r64MemberList').querySelectorAll('button'))b.disabled=busy||!canLoad();$('r64MemberRefresh').disabled=busy;$('r64MemberMore').disabled=busy}
 async function refresh(append=false){if(busy)return;busy=true;setDisabled();try{const data=await api('patrol_routes?enabled=eq.true&select='+fields+'&order=updated_at.desc,id.desc&limit='+PAGE+'&offset='+(append?offset:0));list=append?[...new Map([...list,...data].map(r=>[r.id,r])).values()]:data;offset=(append?offset:0)+data.length;more=data.length===PAGE;notify($('r64MemberNotice'),'');render()}catch(e){list=[];more=false;render();notify($('r64MemberNotice'),errorMessage(e),true)}finally{busy=false;setDisabled()}}
 $('r64MemberRefresh').onclick=()=>refresh();$('r64MemberMore').onclick=()=>refresh(true);refresh();return {refresh,setDisabled}
}
