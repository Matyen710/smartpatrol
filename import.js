import {scanQR} from './qr.js';
import {createLabelReader} from './ocr.js';
export function coordinate(lat,lon){lat=Number(lat);lon=Number(lon);return Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180?{lat,lon}:null}
export function fromURL(s){let text=String(s).trim();try{let u=new URL(text);let q=u.searchParams.get('q')||u.searchParams.get('query')||u.searchParams.get('destination')||u.pathname;let m=q.match(/(?:@|^|\/)(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);if(m)return coordinate(m[1],m[2]);}catch{}let m=text.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);return m?coordinate(m[1],m[2]):null}
const xml=s=>new DOMParser().parseFromString(s,'application/xml');
const elements=(el,name)=>Array.from(el.getElementsByTagNameNS('*',name));
async function unzip(buf){const a=new Uint8Array(buf),d=new DataView(buf);let e=a.length-22;while(e>=0&&d.getUint32(e,true)!==0x06054b50)e--;if(e<0)throw Error('Fail XLSX tidak sah');let n=d.getUint16(e+10,true),p=d.getUint32(e+16,true),files={};for(let i=0;i<n;i++){if(d.getUint32(p,true)!==0x02014b50)throw Error('ZIP rosak');let method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),nl=d.getUint16(p+28,true),ex=d.getUint16(p+30,true),cm=d.getUint16(p+32,true),off=d.getUint32(p+42,true),name=new TextDecoder().decode(a.slice(p+46,p+46+nl));let start=off+30+d.getUint16(off+26,true)+d.getUint16(off+28,true);files[name]=async()=>{let bytes=a.slice(start,start+size);if(method===0)return new TextDecoder().decode(bytes);if(method!==8)throw Error('Format ZIP tidak disokong');return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()};p+=46+nl+ex+cm}return files}
function csvRows(t){const result=[];let row=[],value='',quoted=false;const delim=t.split(/\r?\n/)[0].includes('\t')?'\t':',';for(let i=0;i<t.length;i++){const c=t[i];if(c==='"'){if(quoted&&t[i+1]==='"'){value+='"';i++}else quoted=!quoted}else if(!quoted&&c===delim){row.push(value);value=''}else if(!quoted&&c==='\n'){row.push(value.replace(/\r$/,''));result.push(row);row=[];value=''}else value+=c}if(value||row.length){row.push(value);result.push(row)}return result}
function parseRows(rows){let out=[],head=null;const norm=s=>String(s??'').toLowerCase().replace(/[^a-z0-9]/g,'');for(let r of rows){const keys=Array.from(r,norm),lat=keys.findIndex(x=>['lat','latitude','latitud','lag'].includes(x)),lon=keys.findIndex(x=>['lon','lng','long','longitude','longitud','lang'].includes(x)),url=keys.findIndex(x=>x.includes('googlemaps')||x==='url'||x.includes('linkmaps')),name=keys.findIndex(x=>x.includes('namapepasangan')||x.includes('namalokasi')||['lokasi','nama','pepasangan','name','location','site','tempat'].includes(x));
 if((lat>=0&&lon>=0)||url>=0){head={lat,lon,url,name};continue}
 if(!head)continue;let p=null;if(head.lat>=0&&head.lon>=0&&String(r[head.lat]??'').trim()&&String(r[head.lon]??'').trim())p=coordinate(r[head.lat],r[head.lon]);if(!p&&head.url>=0)p=fromURL(r[head.url]);if(p){let name=String(r[head.name]||'').trim();out.push({...p,name:name||'Nama pepasangan perlu semak',nameSource:name?'excel':'missing',nameNeedsReview:!name})};
 }return out}
export async function importFile(file,progress){const ext=file.name.split('.').pop().toLowerCase();if(ext==='csv'||ext==='tsv')return parseRows(csvRows(await file.text()));
 if(ext==='xlsx'){
 const files=await unzip(await file.arrayBuffer());let strings=[];if(files['xl/sharedStrings.xml'])strings=elements(xml(await files['xl/sharedStrings.xml']()),'si').map(si=>elements(si,'t').map(t=>t.textContent).join(''));
 let out=[];for(const name of Object.keys(files).filter(n=>/^xl\/worksheets\/sheet\d+\.xml$/.test(n))){let doc=xml(await files[name]());let rows=elements(doc,'row').map(r=>{let row=[];for(const c of elements(r,'c')){let col=(c.getAttribute('r')||'A').match(/^[A-Z]+/)[0],i=0;for(const l of col)i=i*26+l.charCodeAt(0)-64;let val=elements(c,'v')[0]?.textContent??'';let type=c.getAttribute('t');row[i-1]=type==='s'?strings[Number(val)]:type==='inlineStr'?elements(c,'t').map(x=>x.textContent).join(''):val;}return row});out.push(...parseRows(rows))}
 return out;
 }
 if(ext==='pdf'){
 const pdfjs=await import('./vendor/pdf.min.mjs');pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
 const doc=await pdfjs.getDocument({data:new Uint8Array(await file.arrayBuffer()),isEvalSupported:false,useSystemFonts:true}).promise;
 const reader=createLabelReader(progress),out=[],seen=new Map();
 async function save(hit,canvas){
  let p=fromURL(hit.value);if(!p)return;let key=p.lat.toFixed(8)+','+p.lon.toFixed(8);if(seen.get(key)?.nameSource==='ocr')return;
  let result=await reader.read(canvas,hit);let item={...p,name:result?.name||'Nama pepasangan perlu semak',nameSource:result?'ocr':'missing',nameNeedsReview:!result||result.confidence<85};
  if(seen.has(key)){let old=seen.get(key);if(result)Object.assign(old,item);}else{seen.set(key,item);out.push(item)}
 }
 try{for(let pageNo=1;pageNo<=doc.numPages;pageNo++){
  progress('Membaca QR dan nama pepasangan · halaman '+pageNo+' / '+doc.numPages+'…');
  let page=await doc.getPage(pageNo),vp=page.getViewport({scale:3}),canvas=document.createElement('canvas');canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height);await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;
  let count=0;
  // Standard 2-by-3 A4 cards. Crop each card before OCR to bind each name to its own QR.
  for(let y=0;y<3;y++)for(let x=0;x<2;x++){
   let c=document.createElement('canvas'),w=canvas.width/2,h=canvas.height/3;c.width=Math.ceil(w);c.height=Math.ceil(h);c.getContext('2d').drawImage(canvas,x*w,y*h,w,h,0,0,c.width,c.height);
   for(const hit of await scanQR(c)){if(!fromURL(hit.value))continue;count++;await save(hit,c);progress('Halaman '+pageNo+' / '+doc.numPages+' · '+out.length+' lokasi dibaca');}
   c.width=c.height=0;
  }
  // For other layouts, native detection finds remaining QR codes and their coordinates.
  if('BarcodeDetector' in globalThis){try{const hits=await new BarcodeDetector({formats:['qr_code']}).detect(canvas);for(const h of hits){let b=h.boundingBox;await save({value:h.rawValue,x:b.x,y:b.y,width:b.width,height:b.height},canvas)}}catch{}}
  if(!count){for(const hit of await scanQR(canvas))await save(hit,canvas);}
  page.cleanup();canvas.width=canvas.height=0;await new Promise(r=>setTimeout(r,20));
 }}finally{await reader.close();await doc.destroy()}
 return out;
 }
 if(['png','jpg','jpeg','webp'].includes(ext)){let img=await createImageBitmap(file),c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').drawImage(img,0,0);return (await scanQR(c)).flatMap(hit=>{let p=fromURL(hit.value);return p?[{...p,name:file.name.replace(/\.[^.]+$/,'').replace(/^\d+[_ -]+/,''),nameSource:'filename'}]:[]})}
 throw Error('Gunakan PDF, XLSX, CSV atau gambar QR.');
}
