import {distance,total,optimize} from './route.js';
export const MAX_AGE=45000, MAX_ACCURACY=50, CHECK_RADIUS=100;
export function freshFix(fix,now=Date.now()){return !!fix&&Number.isFinite(fix.lat)&&Number.isFinite(fix.lon)&&Number.isFinite(fix.accuracy)&&fix.accuracy>=0&&now-fix.timestamp<=MAX_AGE&&now-fix.timestamp>=-5000}
export function usableFix(fix,now=Date.now()){return freshFix(fix,now)&&fix.accuracy<=MAX_ACCURACY}
export function arrivalCandidate(rows,fix,now=Date.now()){if(!usableFix(fix,now))return null;let items=rows.filter(p=>!p.done).map(p=>({point:p,meters:distance(fix,p)*1000})).filter(x=>x.meters+fix.accuracy<=CHECK_RADIUS);return items.sort((a,b)=>a.meters-b.meters)[0]||null}
export function rerouteRemaining(rows,start){if(!start)return [...rows];return [...rows.filter(p=>p.done),...optimize(rows.filter(p=>!p.done),start)]}
export function planning(rows,base,fix,scope='remaining'){
 let pending=scope==='all'?[...rows]:rows.filter(p=>!p.done);
 let last=rows.filter(p=>p.done&&p.visited).sort((a,b)=>new Date(b.visited)-new Date(a.visited))[0];
 let start=scope==='remaining'?(usableFix(fix)?fix:last||base):base;
 let source=scope==='remaining'&&usableFix(fix)?'GPS semasa':scope==='remaining'&&last?'lawatan selesai terakhir':base?'titik mula ditetapkan':'checkpoint pertama dalam senarai';
 return {rows:pending,start,source,scope,distance:total(pending,start)}
}
