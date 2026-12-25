// V6.3: admin-only dashboard, using the existing authenticated read API.
const $=id=>document.getElementById(id);
const nf=new Intl.NumberFormat('ms-MY');
const tz='Asia/Kuala_Lumpur';
const keyFmt=new Intl.DateTimeFormat('en-CA',{timeZone:tz,year:'numeric',month:'2-digit',day:'2-digit'});
const dayKey=value=>{const p=Object.fromEntries(keyFmt.formatToParts(new Date(value)).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
const checkpoints=r=>Array.isArray(r.checkpoints)?r.checkpoints:[];
const totals=rs=>rs.reduce((a,r)=>{const c=checkpoints(r);a.total+=c.length;a.done+=c.filter(x=>x.done===true).length;return a},{total:0,done:0});
const pct=(a,b)=>b?Math.round(a/b*100):0;
const labelDay=k=>k.slice(8,10)+'/'+k.slice(5,7);
function period(days,now=new Date()){
 const today=dayKey(now),mid=Date.parse(today+'T00:00:00+08:00');
 return {start:new Date(mid-(days-1)*86400000).toISOString(),end:new Date(mid+86400000).toISOString(),keys:Array.from({length:days},(_,i)=>dayKey(mid-(days-1-i)*86400000))};
}
function node(tag,value,cls){const e=document.createElement(tag);if(value!==undefined)e.textContent=value;if(cls)e.className=cls;return e}
function meter(done,total){const e=node('div',undefined,'dash-meter');const b=node('span');b.style.width=pct(done,total)+'%';e.append(b);e.setAttribute('role','progressbar');e.setAttribute('aria-label','Kemajuan checkpoint');e.setAttribute('aria-valuemin','0');e.setAttribute('aria-valuemax','100');e.setAttribute('aria-valuenow',String(pct(done,total)));return e}
function message(id,t){$(id).replaceChildren(node('p',t,'dash-empty'))}
export function createDashboard({api,fmt}){
 const root=node('section',undefined,'dash63');
 root.innerHTML='<div class="dash-hero"><div><div class="dash-kicker">SSD PAHANG · V6.3</div><h2>Pusat Kawalan Operasi</h2><p>Ringkasan rondaan dan kemajuan pasukan</p></div><div class="dash-live"><span></span> Rekod berpusat</div></div><div class="dash-filters"><div><label for="dashPeriod">Tempoh sesi bermula (MYT)</label><select id="dashPeriod"><option value="1">Hari ini</option><option value="7" selected>7 hari terakhir</option><option value="30">30 hari terakhir</option></select></div><div><label for="dashTeam">Pasukan</label><select id="dashTeam"><option value="">Semua pasukan</option></select></div></div><p class="dash-meta" id="dashMeta" role="status">Memuatkan rekod…</p><div class="dash-grid"><div class="dash-kpi"><span>Anggota diluluskan</span><strong id="dashMembers">—</strong><small>Akses aktif</small></div><div class="dash-kpi"><span>Aktif 3 min terakhir</span><strong id="dashOnline">—</strong><small>Isyarat aplikasi</small></div><div class="dash-kpi"><span>Rondaan berjalan</span><strong id="dashActive">—</strong><small>Semua sesi aktif sekarang</small></div><div class="dash-kpi"><span>Rondaan tamat</span><strong id="dashEnded">—</strong><small>Termasuk dihentikan admin</small></div><div class="dash-kpi"><span>Checkpoint selesai</span><strong id="dashDone">—</strong><small>Dalam tempoh dipilih</small></div><div class="dash-kpi"><span>Checkpoint belum selesai</span><strong id="dashPending">—</strong><small>Dalam tempoh dipilih</small></div></div><div class="dash-panels"><section class="card dash-panel"><h3>Trend sesi rondaan</h3><p>Sesi bermula mengikut tarikh</p><div id="dashTrend" class="dash-trend"></div></section><section class="card dash-panel"><h3>Kemajuan checkpoint</h3><p>Bilangan lawatan dalam sesi dipilih</p><div id="dashProgress" class="dash-progress"></div></section></div><section class="card dash-panel"><h3>Prestasi pasukan</h3><p>Kemajuan berdasarkan sesi bermula dalam tempoh dipilih.</p><div id="dashTeams"></div></section><section class="card dash-panel"><h3>Rondaan sedang berjalan</h3><p>Rekod terakhir dihantar oleh anggota, bukan kedudukan GPS langsung.</p><div id="dashActiveList" class="dash-active-list"></div></section><div class="dash-credit">Created by Aidex Pahang</div>';
 $('adminControls').querySelector('.command-kpis, .dash63').replaceWith(root);
 let profiles=[],recent=[],active=[],range=null,partial=false,sequence=0,ready=false;
 const nameMap=()=>new Map(profiles.map(p=>[p.id,p.full_name]));
 function syncTeams(){
  const sel=$('dashTeam'),old=sel.value,teams=[...new Set([...profiles.filter(p=>p.role==='member').map(p=>p.team),...recent.map(r=>r.team),...active.map(r=>r.team)].filter(Boolean))].sort((a,b)=>a.localeCompare(b,'ms'));
  sel.replaceChildren(new Option('Semua pasukan',''),...teams.map(t=>new Option(t,t)));if(teams.includes(old))sel.value=old;
 }
 function render(){
  if(!ready)return;
  const team=$('dashTeam').value,match=x=>!team||x.team===team;
  const members=profiles.filter(p=>p.role==='member'&&p.enabled&&!p.archived_at&&match(p));
  const rs=recent.filter(match),live=active.filter(match),t=totals(rs);
  const out={dashMembers:members.length,dashOnline:members.filter(p=>p.last_seen&&Date.now()-Date.parse(p.last_seen)>=0&&Date.now()-Date.parse(p.last_seen)<180000).length,dashActive:live.length,dashEnded:rs.filter(r=>r.status==='ended').length,dashDone:t.done,dashPending:t.total-t.done};
  for(const [id,val] of Object.entries(out))$(id).textContent=nf.format(val);
  const counts=new Map(range.keys.map(k=>[k,0]));for(const r of rs){const k=dayKey(r.started_at);if(counts.has(k))counts.set(k,counts.get(k)+1)}
  const peak=Math.max(1,...counts.values()),chart=$('dashTrend');chart.replaceChildren();
  if(!rs.length)message('dashTrend','Tiada sesi dalam tempoh ini.');
  else for(const [k,n] of counts){const row=node('div',undefined,'dash-bar-row');const track=node('div',undefined,'dash-track'),bar=node('span');bar.style.width=n/peak*100+'%';track.append(bar);row.append(node('span',labelDay(k)),track,node('b',nf.format(n)));chart.append(row)}
  const progress=$('dashProgress');progress.replaceChildren();
  const ring=node('div',undefined,'dash-ring');ring.style.setProperty('--progress',pct(t.done,t.total)+'%');ring.append(node('strong',t.total?pct(t.done,t.total)+'%':'—'));ring.setAttribute('aria-label',t.total?pct(t.done,t.total)+' peratus selesai':'Tiada checkpoint');
  const legend=node('div',undefined,'dash-legend');legend.append(node('p','Selesai: '+nf.format(t.done),'dash-complete'),node('p','Belum selesai: '+nf.format(t.total-t.done)),node('p','Jumlah: '+nf.format(t.total)));progress.append(ring,legend);
  const teams=$('dashTeams');teams.replaceChildren();const groups=new Map();for(const r of rs){if(!groups.has(r.team))groups.set(r.team,[]);groups.get(r.team).push(r)}
  if(!groups.size)message('dashTeams','Tiada rekod pasukan untuk tempoh ini.');
  else for(const [k,a] of [...groups].sort((x,y)=>x[0].localeCompare(y[0],'ms'))){const q=totals(a),row=node('div',undefined,'dash-team-row'),info=node('div');info.append(node('strong',k||'Tanpa pasukan'),node('small',nf.format(a.length)+' sesi · '+nf.format(a.filter(r=>r.status==='ended').length)+' tamat'));const pr=node('div',undefined,'dash-team-progress');pr.append(meter(q.done,q.total),node('small',nf.format(q.done)+' / '+nf.format(q.total)+' checkpoint'));row.append(info,pr,node('b',q.total?pct(q.done,q.total)+'%':'—'));teams.append(row)}
  const list=$('dashActiveList'),names=nameMap(),opened=new Set([...list.querySelectorAll('article:has(details[open])')].map(x=>x.dataset.session));list.replaceChildren();
  if(!live.length)message('dashActiveList','Tiada rondaan sedang berjalan.');
  else for(const r of live){const q=totals([r]),box=node('article',undefined,'dash-session'),head=node('div',undefined,'dash-session-title'),info=node('div');info.append(node('strong',names.get(r.user_id)||'Akaun tidak tersedia'),node('small',r.team));head.append(info,node('span','Sedang berjalan','dash-status'));box.append(head,meter(q.done,q.total),node('small',nf.format(q.done)+' / '+nf.format(q.total)+' checkpoint selesai · '+pct(q.done,q.total)+'%'),node('small','Mula: '+fmt(r.started_at)+' · Rekod terakhir: '+fmt(r.updated_at)));box.dataset.session=r.id;const detail=node('details');detail.open=opened.has(r.id);detail.append(node('summary','Lihat pepasangan'));const ul=node('ul',undefined,'dash-checkpoints');for(const c of checkpoints(r)){const item=node('li');item.append(node('span',c.done?'✓':'○',c.done?'dash-complete':'dash-pending'),node('span',c.name||'Checkpoint'),node('small',c.done?'Selesai · '+fmt(c.visited):'Belum selesai'));ul.append(item)}detail.append(ul);box.append(detail);list.append(box)}
 }
 async function collect(filter){
  const all=[],size=100,cap=1000;for(let offset=0;offset<cap;offset+=size){const data=await api('patrol_sessions?select=id,user_id,team,status,started_at,updated_at,ended_at,checkpoints&order=started_at.desc,id.desc&limit='+size+'&offset='+offset+'&'+filter);if(!Array.isArray(data))throw new Error('Format rekod tidak sah.');all.push(...data);if(data.length<size)return {rows:all,capped:false};}
  const extra=await api('patrol_sessions?select=id&order=started_at.desc,id.desc&limit=1&offset='+cap+'&'+filter);return {rows:all,capped:extra.length>0}
 }
 async function refresh(newProfiles=profiles){
  profiles=newProfiles;const seq=++sequence,days=Number($('dashPeriod').value),p=period(days);
  $('dashMeta').textContent='Memuatkan rekod dashboard…';if(!ready||range?.keys.length!==days){ready=false;for(const id of ['dashMembers','dashOnline','dashActive','dashEnded','dashDone','dashPending'])$(id).textContent='—';for(const id of ['dashTrend','dashProgress','dashTeams','dashActiveList'])message(id,'Memuatkan…');}
  try{
   const [r,a]=await Promise.all([collect('started_at=gte.'+encodeURIComponent(p.start)+'&started_at=lt.'+encodeURIComponent(p.end)),collect('status=eq.active')]);
   if(seq!==sequence)return;
   recent=r.rows;active=a.rows;range=p;partial=r.capped||a.capped;syncTeams();ready=true;render();
   $('dashMeta').textContent='Dikemas kini: '+fmt(new Date().toISOString())+' · Sesi bermula '+labelDay(p.keys[0])+' – '+labelDay(p.keys.at(-1))+' (MYT)'+(partial?' · Had 1,000 rekod dicapai; jumlah mungkin tidak lengkap.':'');
  }catch(e){if(seq!==sequence)return;ready=false;for(const id of ['dashMembers','dashOnline','dashActive','dashEnded','dashDone','dashPending'])$(id).textContent='—';$('dashMeta').textContent='Dashboard tidak dapat dimuat: '+e.message;for(const id of ['dashTrend','dashProgress','dashTeams','dashActiveList'])message(id,'Data tidak tersedia. Cuba Muat semula.')}
 }
 $('dashPeriod').addEventListener('change',()=>refresh());$('dashTeam').addEventListener('change',render);
 return {refresh};
}
