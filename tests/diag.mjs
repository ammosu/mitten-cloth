import { Sim } from '../src/sim.js'
const s=new Sim(); for(const tt of [1.7,2.4,2.7,3.4,4.5,8.9]){ while(s.t<tt) s.step()
const R=s.rest,x=s.x,a=[]; for(let i=0;i<s.edges.length;i+=2){const p=s.edges[i]*3,q=s.edges[i+1]*3;const D=(A)=>Math.hypot(A[p]-A[q],A[p+1]-A[q+1],A[p+2]-A[q+2]);a.push([D(x)/D(R),D(R),...[0,1,2].map(k=>+R[p+k].toFixed(1)),...[0,1,2].map(k=>+R[q+k].toFixed(1)),s.tip.some(t=>t.i===p/3)])}
a.sort((m,n)=>n[0]-m[0]); console.log(tt,'p99',a[a.length/100|0][0].toFixed(2),'p95',a[a.length/20|0][0].toFixed(2)); for(const e of a.slice(0,5))console.log('  ',e[0].toFixed(2),e[1].toFixed(2),e.slice(2).join(' '))}
