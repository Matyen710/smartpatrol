// OCR runs on-device. All engine assets are served from this application.
export function createLabelReader(progress=()=>{}){
 let workerPromise;
 async function worker(){
  if(!workerPromise)workerPromise=(async()=>{
   const {default:{createWorker}}=await import('./vendor/ocr/tesseract.esm.min.js');
   const root=new URL('./vendor/ocr/',import.meta.url);
   const w=await createWorker('eng',1,{workerPath:new URL('worker.min.js',root).href,corePath:new URL('tesseract-core-lstm.js',root).href,langPath:root.href.replace(/\/$/,''),gzip:true,workerBlobURL:false,cacheMethod:'write',errorHandler:e=>console.warn('OCR',e)}, {load_system_dawg:'0',load_freq_dawg:'0',load_punc_dawg:'0'});
   await w.setParameters({tessedit_pageseg_mode:'7',preserve_interword_spaces:'1',user_defined_dpi:'300'});return w;
  })();
  return workerPromise;
 }
 async function read(canvas,hit){
  if(!hit.width||!hit.height)return null;
  // The card label is immediately above the QR square. Limit the crop to that card.
  const margin=hit.width*.31,left=Math.max(0,Math.floor(hit.x-margin)),right=Math.min(canvas.width,Math.ceil(hit.x+hit.width+margin));
  const top=Math.max(0,Math.floor(hit.y-hit.height*.26)),bottom=Math.min(canvas.height,Math.ceil(hit.y-hit.height*.025));
  if(bottom-top<8||right-left<10)return null;
  const source=document.createElement('canvas');source.width=right-left;source.height=bottom-top;let ctx=source.getContext('2d',{willReadFrequently:true});ctx.fillStyle='white';ctx.fillRect(0,0,source.width,source.height);ctx.drawImage(canvas,left,top,source.width,source.height,0,0,source.width,source.height);
  // Select the ink band above the QR, discarding the rounded card border.
  const data=ctx.getImageData(0,0,source.width,source.height).data;
  let spans=[],begin=-1;for(let y=0;y<source.height;y++){let count=0;for(let x=5;x<source.width-5;x++){let q=(y*source.width+x)*4;if(data[q]+data[q+1]+data[q+2]<330)count++}if(count>=Math.max(3,source.width*.007)&&count<source.width*.65){if(begin<0)begin=y;}else if(begin>=0){if(y-begin>=3)spans.push([begin,y]);begin=-1}}
  if(begin>=0&&source.height-begin>=3)spans.push([begin,source.height]);
  if(!spans.length)return null;
  // Usually one line, optionally two. Prefer compact, substantial text rather than rules.
  let band=spans.sort((a,b)=>(b[1]-b[0])-(a[1]-a[0]))[0];let y0=Math.max(0,band[0]-5),y1=Math.min(source.height,band[1]+5);
  let height=y1-y0,scale=Math.max(1,Math.min(4,60/height));let crop=document.createElement('canvas');crop.width=Math.ceil(source.width*scale)+32;crop.height=Math.ceil(height*scale)+24;let c=crop.getContext('2d');c.fillStyle='white';c.fillRect(0,0,crop.width,crop.height);c.drawImage(source,0,y0,source.width,height,16,12,source.width*scale,height*scale);
  try{const w=await worker();const {data:r}=await w.recognize(crop);let name=r.text.trim().replace(/\s+/g,' ').replace(/^\s*(?:[0O]{0,2}[0-9]{1,3}|[0O]{1,2}[1Il])\s*[-_.:)\]]?\s+/i,'').trim();
   if(r.confidence<55||name.length<3||!/[A-Za-z]{2}/.test(name)||/IMBAS UNTUK|GOOGLE MAPS|QR LOKASI|HALAMAN \d/i.test(name))return null;
   return {name,confidence:r.confidence};
  }catch(e){console.warn('OCR gagal',e);return null;}
 }
 return {read,async close(){if(workerPromise)try{await(await workerPromise).terminate()}catch{}}}
}
