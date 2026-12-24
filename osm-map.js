// Standard OpenStreetMap tiles. Only visible tiles, browser HTTP cache, no prefetch.
// See https://operations.osmfoundation.org/policies/tiles/
export const TILE_BASE='https://tile.openstreetmap.org';
const TILE=256;
export function visibleTiles({left,top,width,height,zoom}){
 if(![left,top,width,height,zoom].every(Number.isFinite)||width<=0||height<=0||zoom<0||zoom>19)return [];
 const n=2**zoom,items=[];
 for(let y=Math.max(0,Math.floor(top/TILE));y<=Math.min(n-1,Math.ceil((top+height)/TILE)-1);y++){
  for(let x=Math.floor(left/TILE);x<=Math.ceil((left+width)/TILE)-1;x++){
   const wrap=((x%n)+n)%n;items.push({key:zoom+'/'+x+'/'+y,z:zoom,x:wrap,y,left:x*TILE-left,top:y*TILE-top,worldX:x});
  }
 }
 return items;
}
export function createTileLayer(container,onStatus){
 const rendered=new Map();let latest=[];
 const report=()=>{let valid=latest.map(t=>rendered.get(t.key)).filter(Boolean);onStatus?.(valid.filter(t=>t.status==='error').length,valid.length)};
 function clear(){rendered.clear();latest=[];container.replaceChildren()}
 function position(view){for(const t of rendered.values()){if(t.z!==view.zoom){t.img.style.visibility='hidden';continue}t.img.style.visibility=t.status==='error'?'hidden':'visible';t.img.style.left=(t.worldX*TILE-view.left)+'px';t.img.style.top=(t.y*TILE-view.top)+'px'}}
 function render(items){
  latest=items;const wanted=new Set(items.map(t=>t.key));
  for(const [k,t] of rendered){if(!wanted.has(k)){t.img.remove();rendered.delete(k)}}
  for(const t of items){
   let item=rendered.get(t.key);
   if(!item){const img=document.createElement('img');img.alt='';img.draggable=false;img.decoding='async';img.referrerPolicy='strict-origin-when-cross-origin';img.setAttribute('aria-hidden','true');item={...t,img,status:'loading'};rendered.set(t.key,item);img.onload=()=>{if(rendered.get(t.key)===item){item.status='loaded';report()}};img.onerror=()=>{if(rendered.get(t.key)===item){item.status='error';img.style.visibility='hidden';report()}};container.append(img);img.src=TILE_BASE+'/'+t.z+'/'+t.x+'/'+t.y+'.png'}
   item.img.style.left=t.left+'px';item.img.style.top=t.top+'px';item.img.style.visibility=item.status==='error'?'hidden':'visible';
  }
  report();
 }
 return {render,position,clear};
}
