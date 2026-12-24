import {blocks,align} from './qr-tables.js';
const masks=[(r,c)=>(r+c)%2===0,(r,c)=>r%2===0,(r,c)=>c%3===0,(r,c)=>(r+c)%3===0,(r,c)=>(Math.floor(r/2)+Math.floor(c/3))%2===0,(r,c)=>r*c%2+r*c%3===0,(r,c)=>(r*c%2+r*c%3)%2===0,(r,c)=>((r+c)%2+r*c%3)%2===0];
function bch(v){let x=v<<10;for(let i=14;i>=10;i--)if(x&(1<<i))x^=0x537<<(i-10);return ((v<<10)|x)^0x5412}
function decodeMatrix(m){
 const n=m.length,v=(n-17)/4;if(v<1||v>40||v%1)return null;
 let fmt=0;for(let i=0;i<15;i++)if(m[i<6?i:i<8?i+1:n-15+i][8])fmt|=1<<i;
 let f=-1,dist=16;for(let i=0;i<32;i++){let d=(fmt^bch(i)).toString(2).replaceAll('0','').length;if(d<dist){dist=d;f=i}}if(dist>3)return null;
 const reserved=Array.from({length:n},()=>Array(n).fill(false));
 const rect=(y,x,h,w)=>{for(let r=y;r<y+h;r++)for(let c=x;c<x+w;c++)if(r>=0&&r<n&&c>=0&&c<n)reserved[r][c]=true};
 rect(0,0,9,9);rect(0,n-8,9,8);rect(n-8,0,8,9);
 for(const r of align[v-1])for(const c of align[v-1])if(!reserved[r][c])rect(r-2,c-2,5,5);
 rect(6,8,1,n-16);rect(8,6,n-16,1);
 if(v>=7){rect(0,n-11,6,3);rect(n-11,0,3,6)}
 let bits=[],up=true;for(let c=n-1;c>0;c-=2){if(c===6)c--;for(let i=0;i<n;i++){let r=up?n-1-i:i;for(let j=0;j<2;j++){let x=c-j;if(!reserved[r][x])bits.push(Number(Boolean(m[r][x])!==masks[f&7](r,x)))}}up=!up}
 const bytes=[];for(let i=0;i+7<bits.length;i+=8)bytes.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
 const table=blocks[(v-1)*4+[1,0,3,2][f>>3]], bs=[];for(let i=0;i<table.length;i+=3)for(let j=0;j<table[i];j++)bs.push({total:table[i+1],data:table[i+2],a:[]});
 let k=0; for(let i=0;i<Math.max(...bs.map(b=>b.data));i++)for(const b of bs)if(i<b.data)b.a.push(bytes[k++]);
 for(let i=0;i<Math.max(...bs.map(b=>b.total-b.data));i++)for(const b of bs)if(i<b.total-b.data)b.a.push(bytes[k++]);
 const mul=(a,b)=>{let t=0;while(b){if(b&1)t^=a;a<<=1;if(a&256)a^=285;b>>=1}return t};
 // Verify every Reed-Solomon block, rather than accepting damaged payloads.
 for(const b of bs){let root=1;for(let i=0;i<b.total-b.data;i++){let s=0;for(const x of b.a)s=mul(s,root)^x;if(s!==0)return null;root=mul(root,2)}}
 const d=bs.flatMap(b=>b.a.slice(0,b.data));let bit=0;
 const read=(len)=>{if(bit+len>d.length*8)throw Error('QR truncated');let x=0;while(len--){x=x*2+((d[bit>>3]>>(7-(bit&7)))&1);bit++}return x};
 let str='',g=v<10?0:v<27?1:2;const alphabet='0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
 try{while(bit+4<=d.length*8){let mode=read(4);if(!mode)break;if(mode===7){let e=read(8);if(e&128)read(e&64?16:8);continue}if(![1,2,4].includes(mode))return null;
 let count=read(({1:[10,12,14],2:[9,11,13],4:[8,16,16]})[mode][g]);
 if(mode===4){let a=[];while(count--)a.push(read(8));str+=new TextDecoder().decode(Uint8Array.from(a))}
 else if(mode===2){while(count>=2){let x=read(11);str+=alphabet[Math.floor(x/45)]+alphabet[x%45];count-=2}if(count)str+=alphabet[read(6)]}
 else{while(count>=3){str+=String(read(10)).padStart(3,'0');count-=3}if(count)str+=String(read(count===2?7:4)).padStart(count,'0')}
 }}catch{return null}return str||null;
}
export function decodeCleanQR(img,withBounds=false){
 const {width:w,height:h,data}=img;const black=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x<0||y<0||x>=w||y>=h)return false;let p=(y*w+x)*4;return data[p+3]>100&&(data[p]+data[p+1]+data[p+2])<384};
 const centers=[];
 function runs(line){let a=[],last=line(0),start=0;const len=line.len;for(let i=1;i<=len;i++){let b=i<len?line(i):!last;if(b!==last){a.push({b:last,s:start,l:i-start});start=i;last=b}}return a}
 const check=(arr,i)=>{if(i+4>=arr.length||!arr[i].b)return null;let z=arr.slice(i,i+5),t=z.reduce((s,x)=>s+x.l,0)/7;if(t<1.5)return null;return z.every((x,j)=>Math.abs(x.l-t*(j===2?3:1))<t*0.65)?{center:z[2].s+z[2].l/2-0.5,t}:null};
 for(let y=0;y<h;y+=Math.max(1,Math.floor(h/500))){let line=x=>black(x,y);line.len=w;let a=runs(line);for(let i=0;i<a.length-4;i++){let p=check(a,i);if(!p)continue;let line2=yy=>black(p.center,yy);line2.len=h;let v=runs(line2);for(let j=0;j<v.length-4;j++){let q=check(v,j);if(!q||Math.abs(q.center-y)>q.t*1.6||Math.abs(q.t-p.t)>p.t*.4)continue;let existing=centers.find(c=>Math.hypot(c.x-p.center,c.y-q.center)<p.t*2);if(existing)existing.hits++;else centers.push({x:p.center,y:q.center,t:(p.t+q.t)/2,hits:1});break;}}}
 centers.sort((a,b)=>b.hits-a.hits);const c=centers.slice(0,18);
 for(const a of c)for(const b of c)for(const d of c){if(a===b||a===d||b===d)continue;
 let dx=b.x-a.x,dy=b.y-a.y,ex=d.x-a.x,ey=d.y-a.y,l=Math.hypot(dx,dy),r=Math.hypot(ex,ey);
 if(dx*ey-dy*ex<=0||Math.abs(dx*ex+dy*ey)>l*r*.12||Math.abs(l-r)>l*.1)continue;
 let t=(a.t+b.t+d.t)/3;if(l/t<13||Math.abs(t-a.t)>a.t*.3)continue;
 const version=Math.round((l/t-10)/4);if(version<1||version>40)continue;
 let n=17+version*4,scale=n-7;if(Math.abs(l/t-scale)>2)continue;
 let m=Array.from({length:n},(_,y)=>Array.from({length:n},(_,x)=>black(a.x+(x-3)*dx/scale+(y-3)*ex/scale,a.y+(x-3)*dy/scale+(y-3)*ey/scale)));
 let val=decodeMatrix(m);if(val){if(!withBounds)return val;const corners=[[-3.5,-3.5],[n-3.5,-3.5],[-3.5,n-3.5],[n-3.5,n-3.5]].map(([x,y])=>({x:a.x+x*dx/scale+y*ex/scale,y:a.y+x*dy/scale+y*ey/scale}));const xs=corners.map(p=>p.x),ys=corners.map(p=>p.y);return {value:val,x:Math.min(...xs),y:Math.min(...ys),width:Math.max(...xs)-Math.min(...xs),height:Math.max(...ys)-Math.min(...ys)}}
 }return null;
}
export async function scanQR(canvas){if('BarcodeDetector' in globalThis){try{const result=await new BarcodeDetector({formats:['qr_code']}).detect(canvas);if(result.length)return result.map(x=>({value:x.rawValue,x:x.boundingBox.x,y:x.boundingBox.y,width:x.boundingBox.width,height:x.boundingBox.height}));}catch{}}
 const v=decodeCleanQR(canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,canvas.width,canvas.height),true);return v?[v]:[];
}
