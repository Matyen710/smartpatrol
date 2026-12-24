// V5: public, restricted browser configuration; optional local override.
import {CENTRAL_BROWSER_KEY,validBrowserKey,chooseBrowserKey,shouldAutoLoad} from './maps-config.js';
const $=id=>document.getElementById(id), KEY='ssd-google-browser-key-v3', MODE='ssd-map-mode-v3';
const read=(s,k)=>{try{return s.getItem(k)||''}catch{return ''}};
const write=(s,k,v)=>{try{if(v)s.setItem(k,v);else s.removeItem(k)}catch{}};
const centralReady=()=>validBrowserKey(CENTRAL_BROWSER_KEY);
const personalKey=()=>chooseBrowserKey(read(sessionStorage,KEY),read(localStorage,KEY),'');
function currentKey(){return chooseBrowserKey(read(sessionStorage,KEY),read(localStorage,KEY))}
const pos=p=>({lat:p.lat,lng:p.lon});
const message=(t,kind='')=>{$('gmMessage').textContent=t;$('gmMessage').className='gm-message '+kind};
const label=(t)=>{$('mapDescription').textContent=t};
function duration(ms){if(!Number.isFinite(ms))return 'Masa tidak tersedia';const min=Math.round(ms/60000),hours=Math.floor(min/60);return (hours?hours+' jam ':'')+min%60+' min'}
function signature(rows,start){return JSON.stringify([start?pos(start):null,...rows.map(p=>[p.id,p.lat,p.lon])])}
export function roadBatches(rows,start,limit=10){
 const points=[...(start?[start]:[]),...rows];const batches=[];for(let i=0;i<points.length-1;i+=limit+1){let group=points.slice(i,i+limit+2);batches.push({origin:pos(group[0]),destination:pos(group.at(-1)),intermediates:group.slice(1,-1).map(p=>({location:pos(p)}))})}return batches;
}
function loader(key,authFailure){
 return new Promise((resolve,reject)=>{
  let settled=false;const settle=(fn,x)=>{if(settled)return;settled=true;clearTimeout(timeout);fn(x)};
  window.gm_authFailure=()=>{settle(reject,new Error('Google menolak API Key. Semak sekatan laman web, kelayakan dan API yang diaktifkan.'));authFailure()};
  window.ssdMapsReady=()=>settle(resolve,window.google.maps);
  const scr=document.createElement('script');const u=new URL('https://maps.googleapis.com/maps/api/js');u.search=new URLSearchParams({key,v:'weekly',loading:'async',callback:'ssdMapsReady',language:'ms',region:'MY'}).toString();scr.src=u.href;scr.async=true;scr.onerror=()=>settle(reject,new Error('Google Maps tidak dapat dimuatkan. Semak internet dan cuba semula.'));
  const timeout=setTimeout(()=>settle(reject,new Error('Google Maps mengambil masa terlalu lama untuk dimuatkan.')),20000);document.head.append(scr);
 });
}
export function initGoogleMap({getRows,getStart,getLive=()=>null,getPlan=()=>({rows:getRows(),start:getStart(),source:'titik mula',scope:'all'}),onGrid,onChoose}){
 let map=null,api=null,AdvancedMarkerElement=null,PinElement=null,info=null,markers=[],guide=null,roads=[],roadSig='',lastSig='',loading=false,active=false,requestId=0,requestBusy=false,routeStatus='',currentMapType='roadmap',loadAttempt=false,authDenied=false,liveMarker=null,roadOrigin=null,roadScope='',roadWasLive=false;
 const gm=$('googleMap'),grid=$('map'),roadButton=$('roadRoute'),roadClear=$('clearRoad'),sat=$('satellite'),toggle=$('mapToggle');
 const getPoints=()=>[...(getStart()?[getStart()]:[]),...getRows(),...(getLive()?[getLive()]:[])];
 const routePoints=()=>{let p=getPlan();return [...(p.start?[p.start]:[]),...p.rows]};
 const routeSignature=()=>{const p=getPlan();return p.scope+'|'+signature(p.rows,p.source==='GPS semasa'?null:p.start)};
 function refreshButtons(){roadButton.disabled=!active||requestBusy||routePoints().length<2;roadClear.disabled=!active||(!roads.length&&!requestBusy);sat.disabled=!active;toggle.textContent=active?'Peta koordinat':'Google Maps';toggle.setAttribute('aria-pressed',String(active));}
 function showGrid(reason=''){
  active=false;requestId++;requestBusy=false;routeStatus='';roads.forEach(p=>p.setMap(null));roads=[];roadSig='';roadOrigin=null;roadWasLive=false;if(guide)guide.setMap(null);
  gm.hidden=true;grid.hidden=false;write(sessionStorage,MODE,'grid');label('Peta koordinat · garis lurus');$('gmRouteInfo').hidden=true;message(reason||'Gunakan Google Maps untuk melihat peta jalan sebenar.',reason?'warn':'');refreshButtons();onGrid?.()
 }
 function showInfo(marker,p,index){
  const box=document.createElement('div');box.className='gm-info';let name=document.createElement('strong');name.textContent=index<0?'Titik mula':(index+1)+'. '+p.name;let status=document.createElement('p');status.textContent=index<0?'Lokasi permulaan':p.done?'Selesai dilawati':'Belum dilawati';let coords=document.createElement('small');coords.textContent=p.lat.toFixed(6)+', '+p.lon.toFixed(6);box.append(name,status,coords);
  if(index>=0){const a=document.createElement('a');a.textContent='Navigasi';a.target='_blank';a.rel='noopener';a.href='https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(p.lat+','+p.lon)+'&travelmode=driving&dir_action=navigate';let b=document.createElement('button');b.textContent='Lihat dalam senarai';b.type='button';b.onclick=()=>onChoose?.(p);box.append(a,b)}
  info.setContent(box);info.open({map,anchor:marker});
 }
 function markerFor(p,i){const color=i<0?'#e18a21':p.done?'#13815c':'#1764a7',glyph=i<0?'S':p.done?'✓':String(i+1),title=i<0?'Titik mula':(i+1)+'. '+p.name;
  try{
   const pin=new PinElement({background:color,borderColor:'#ffffff',glyphColor:'#ffffff',glyphText:glyph,scale:1.1});
   const mark=new AdvancedMarkerElement({map,position:pos(p),title,gmpClickable:true,zIndex:p.done?1:2});mark.append(pin);mark.addListener('click',()=>showInfo(mark,p,i));return mark;
  }catch{
   const mark=new api.Marker({map,position:pos(p),title,label:{text:glyph,color:'#fff',fontWeight:'bold'},icon:{path:api.SymbolPath.CIRCLE,scale:15,fillColor:color,fillOpacity:1,strokeColor:'#fff',strokeWeight:2}});mark.addListener('click',()=>showInfo(mark,p,i));return mark
  }
 }
 function clearRoad(note=''){requestId++;requestBusy=false;roads.forEach(p=>p.setMap(null));roads=[];roadSig='';roadOrigin=null;roadWasLive=false;routeStatus='';$('gmRouteInfo').hidden=true;if(active){drawGuide();if(note)message(note);else message('Laluan putus-putus ialah garis lurus. Tekan Kira laluan jalan untuk ikut jalan sebenar.')}refreshButtons()}
 function drawGuide(){if(!active||!map)return;const path=routePoints().map(pos);if(!guide)guide=new api.Polyline({strokeOpacity:0,icons:[{icon:{path:'M 0,-1 0,1',strokeOpacity:1,strokeColor:'#1764a7',scale:2.5},offset:'0',repeat:'14px'}]});guide.setPath(path);guide.setMap(roadSig?null:map)}
 function fit(){if(!active||!map)return;const list=getPoints();if(!list.length){map.setCenter({lat:3.82,lng:103.32});map.setZoom(12);return}if(list.length===1){map.setCenter(pos(list[0]));map.setZoom(16);return}
  let bounds=new api.LatLngBounds();list.forEach(p=>bounds.extend(pos(p)));map.fitBounds(bounds,52)
 }
 function sync(wantFit=false){if(!active||!map)return;let rows=getRows(),start=getStart(),sig=routeSignature();if(roadSig&&roadSig!==sig)clearRoad('Turutan berubah. Kira semula laluan jalan jika diperlukan.');if(requestBusy&&lastSig&&lastSig!==sig)clearRoad('Turutan berubah. Kiraan terdahulu dibatalkan.');lastSig=sig;
  info.close();markers.forEach(m=>{if(typeof m.setMap==='function')m.setMap(null);else m.map=null});markers=[];if(start)markers.push(markerFor(start,-1));rows.forEach((p,i)=>markers.push(markerFor(p,i)));drawGuide();syncLive();if(wantFit)fit();refreshButtons()
 }
 function syncLive(follow=false){
  if(!active||!map)return;const live=getLive();
  if(!live){if(liveMarker){liveMarker.map=null;if(typeof liveMarker.setMap==='function')liveMarker.setMap(null);liveMarker=null;}}
  else{const p=pos(live);if(!liveMarker){try{const pin=new PinElement({background:'#7c3aed',borderColor:'#ffffff',glyphColor:'#ffffff',glyphText:'GPS',scale:1.05});liveMarker=new AdvancedMarkerElement({map,position:p,title:'GPS semasa (±'+Math.round(live.accuracy)+' m)',zIndex:100});liveMarker.append(pin)}catch{liveMarker=new api.Marker({map,position:p,title:'GPS semasa',icon:{path:api.SymbolPath.CIRCLE,scale:11,fillColor:'#7c3aed',fillOpacity:1,strokeColor:'#fff',strokeWeight:2}})}}else if(typeof liveMarker.setPosition==='function')liveMarker.setPosition(p);else liveMarker.position=p;if(follow){map.panTo(p);if(map.getZoom()<15)map.setZoom(15)}}
  if(roadSig&&routeSignature()!==roadSig)clearRoad('Skop atau sumber titik mula berubah. Kira semula laluan jalan.');else if(roadSig&&roadWasLive&&roadOrigin&&live){let dx=(live.lat-roadOrigin.lat)*111000,dy=(live.lon-roadOrigin.lon)*111000*Math.cos(live.lat*Math.PI/180);if(Math.hypot(dx,dy)>200)message('GPS telah bergerak. Jarak jalan yang dipaparkan adalah daripada kedudukan semasa kiraan terakhir. Kira semula apabila selamat.','warn')}
  drawGuide();refreshButtons();
 }
 async function activate(){
  if(active||loading)return;if(authDenied){openSettings();return}let key=currentKey();if(!key){openSettings();return}if(!map&&loadAttempt){write(sessionStorage,MODE,'google');location.reload();return}
  loading=true;toggle.disabled=true;message('Memuatkan Google Maps…');try{
   if(!map){loadAttempt=true;api=await loader(key,()=>{authDenied=true;showGrid('Google menolak akses. Semak API Key, domain dan had kuota.')});const lib=await api.importLibrary('maps');const m=await api.importLibrary('marker');if(authDenied)throw Error('Google menolak akses. Semak API Key, domain dan had kuota.');AdvancedMarkerElement=m.AdvancedMarkerElement;PinElement=m.PinElement;
    gm.hidden=false;grid.hidden=true;map=new lib.Map(gm,{center:{lat:3.82,lng:103.32},zoom:12,mapId:'DEMO_MAP_ID',mapTypeId:currentMapType,streetViewControl:false,fullscreenControl:true,mapTypeControl:false,gestureHandling:'greedy',scaleControl:true});info=new lib.InfoWindow();
   }
   if(authDenied)throw Error('API Key tidak dapat disahkan.');active=true;gm.hidden=false;grid.hidden=true;write(sessionStorage,MODE,'google');label('Google Maps · pin pepasangan');message('Laluan putus-putus ialah garis lurus. Tekan Kira laluan jalan untuk ikut jalan sebenar.');sync(true);
  }catch(e){showGrid(e.message||'Google Maps gagal dimuatkan.')}finally{loading=false;toggle.disabled=false;refreshButtons()}
 }
 function openSettings(){let own=personalKey();$('gmKey').value='';$('gmKey').placeholder=own?'Key sendiri telah disimpan · masukkan untuk ganti':centralReady()?'Key pusat tersedia · tidak perlu diisi':'Masukkan key sendiri atau hubungi admin';$('rememberKey').checked=!!read(localStorage,KEY);$('keyState').textContent=own?'Menggunakan key sendiri di pelayar ini.':centralReady()?'API Key pusat tersedia. Tidak perlu masukkan key sendiri.':'API Key pusat belum dikonfigurasi oleh admin.';$('removeKey').textContent=centralReady()?'Guna key pusat':'Buang key sendiri';$('removeKey').disabled=!own;$('googleSettings').showModal()}
 $('mapSettings').onclick=openSettings;
 $('googleSettingsForm').onsubmit=e=>{e.preventDefault();const input=$('gmKey').value.trim(),key=input||currentKey();if(!key){$('keyState').textContent='Key pusat belum tersedia. Masukkan key sendiri atau hubungi admin.';return}if(!validBrowserKey(key)){$('keyState').textContent='Format API Key tidak sah. Salin Key penuh daripada Google.';return}
  if(input||personalKey()){let remember=$('rememberKey').checked;write(sessionStorage,KEY,key);write(localStorage,KEY,remember?key:'');}$('gmKey').value='';write(sessionStorage,MODE,'google');$('googleSettings').close();location.reload()};
 $('closeGoogleSettings').onclick=()=>$('googleSettings').close();$('removeKey').onclick=()=>{write(sessionStorage,KEY,'');write(localStorage,KEY,'');write(sessionStorage,MODE,centralReady()?'google':'grid');location.reload()};
 toggle.onclick=()=>active?showGrid():activate();
 sat.onclick=()=>{if(!active)return;currentMapType=currentMapType==='roadmap'?'satellite':'roadmap';map.setMapTypeId(currentMapType);sat.textContent=currentMapType==='roadmap'?'Satelit':'Peta jalan';sat.setAttribute('aria-pressed',String(currentMapType==='satellite'))};
 roadClear.onclick=()=>clearRoad('Laluan jalan dipadam. Penanda dan rekod tidak berubah.');
 roadButton.onclick=async()=>{
  if(!active||requestBusy)return;let plan=getPlan(),rows=[...plan.rows],start=plan.start,batches=roadBatches(rows,start);if(!batches.length)return;
  const sig=routeSignature();clearRoad();const id=++requestId;requestBusy=true;refreshButtons();message('Mengira laluan melalui '+batches.length+' permintaan Google Routes…');
  let built=[],meters=0,ms=0,hasTime=true;
  try{const {Route}=await api.importLibrary('routes');for(let i=0;i<batches.length;i++){
   if(id!==requestId||!active)return;message('Mengira laluan jalan '+(i+1)+' / '+batches.length+'…');
   const {routes}=await Route.computeRoutes({...batches[i],travelMode:'DRIVING',fields:['path','distanceMeters','durationMillis']});
   if(id!==requestId||!active)return;let r=routes?.[0];if(!r||!r.path?.length||!Number.isFinite(r.distanceMeters))throw Error('Tiada laluan jalan lengkap bagi segmen '+(i+1)+'.');
   meters+=r.distanceMeters;if(Number.isFinite(r.durationMillis))ms+=r.durationMillis;else hasTime=false;
   let coords=r.path.map(p=>({lat:typeof p.lat==='function'?p.lat():p.lat,lng:typeof p.lng==='function'?p.lng():p.lng}));built.push(new api.Polyline({path:coords,strokeColor:'#1764a7',strokeWeight:5,strokeOpacity:.95}));
  }if(id!==requestId||!active)return;roads=built;roads.forEach(p=>p.setMap(map));roadSig=sig;roadOrigin=start;roadScope=plan.scope;roadWasLive=plan.source==='GPS semasa';drawGuide();$('gmRouteDistance').textContent=(meters/1000).toFixed(2)+' km';$('gmRouteTime').textContent=hasTime?duration(ms):'Masa tidak tersedia';$('gmRouteInfo').hidden=false;routeStatus=(plan.scope==='remaining'?'Baki laluan jalan':'Keseluruhan laluan jalan')+' · dari '+plan.source+' · tanpa masa berhenti.';message(routeStatus,'ok');
  }catch(e){if(id===requestId){built.forEach(p=>p.setMap(null));message('Laluan jalan tidak dapat dikira. Semak Routes API / kuota atau gunakan Navigasi Google Maps. Peta dan turutan asal dikekalkan.','warn')}}finally{if(id===requestId){requestBusy=false;refreshButtons()}}
 };
 refreshButtons();const mode=read(sessionStorage,MODE);if(shouldAutoLoad(currentKey(),mode))activate();else if(currentKey())message('Google Maps tersedia. Tekan Google Maps untuk paparan jalan.');else message('Google Maps: key pusat belum dikonfigurasi. Peta koordinat dan navigasi biasa masih boleh digunakan.');
 return {get active(){return active},sync,syncLive,fit,clearRoad,activate};
}
