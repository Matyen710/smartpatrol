export function distance(a,b){const rad=Math.PI/180,dlat=(b.lat-a.lat)*rad,dlon=(b.lon-a.lon)*rad;let h=Math.sin(dlat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dlon/2)**2;return 12742*Math.asin(Math.sqrt(Math.min(1,h)))}
export function total(rows,start=null){return rows.reduce((s,p,i)=>s+(i?distance(rows[i-1],p):start?distance(start,p):0),0)}
export function optimize(rows,start=null,fixedFirst=false){if(rows.length<2)return [...rows];let best=[...rows],cost=total(best,start);
 const candidates=fixedFirst?[rows[0]]:start?[null]:rows.length<=60?rows:Array.from({length:24},(_,i)=>rows[Math.floor(i*rows.length/24)]);
 for(const first of candidates){let rest=[...rows],route=[];let p=start;if(first){route.push(first);rest.splice(rest.indexOf(first),1);p=first}
 while(rest.length){let k=0;for(let i=1;i<rest.length;i++)if(distance(p,rest[i])<distance(p,rest[k]))k=i;p=rest.splice(k,1)[0];route.push(p)}
 for(let pass=0;pass<20;pass++){let changed=false;for(let i=fixedFirst?1:0;i<route.length-1;i++)for(let j=i+1;j<route.length;j++){let before=i?route[i-1]:start,after=route[j+1],a=route[i],b=route[j];let gain=(before?distance(before,a)-distance(before,b):0)+(after?distance(b,after)-distance(a,after):0);if(gain>0.000001){route.splice(i,j-i+1,...route.slice(i,j+1).reverse());changed=true}}if(!changed)break}
 let d=total(route,start);if(d<cost){best=route;cost=d}
 }return best;
}
