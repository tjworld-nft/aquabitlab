// 水の計算だけを試す： node _dev/rig-test.mjs rigs/home-l.json
import { createRequire } from 'module'; import fs from 'fs';
const require=createRequire(import.meta.url);
const src=fs.readFileSync(new URL('../js/rig-worker.js',import.meta.url),'utf8');
const m={exports:{}}; new Function('module','self',src)(m,{}); const {Water}=m.exports;
const cfg=JSON.parse(fs.readFileSync(process.argv[2])); const w=new Water(cfg);
console.log('はじめの粒',w.n);
const T=(n,l)=>{const t=performance.now();for(let i=0;i<n;i++)w.step();const ms=(performance.now()-t)/n;let r=0;for(let i=0;i<w.n;i++)r+=w.rho[i];
 let ymin=1e9;for(let i=0;i<w.n;i++)if(w.x[i]>1020&&w.y[i]>100)ymin=Math.min(ymin,w.y[i]);
 console.log(l,'n',w.n,'ms/step',ms.toFixed(2),'平均の濃さ',(r/w.n).toFixed(2),'水車',w.wheels.map(q=>(q.w*120*60/6.283).toFixed(1)+'rpm tq'+q.tq.toFixed(0)).join(),'水面y',ymin.toFixed(0),'組',w.np)};
T(300,'止水'); w.gates.forEach(g=>g.to=1); for(let k=0;k<8;k++)T(200,'開'+k); w.gates.forEach(g=>g.to=0); for(let k=0;k<5;k++)T(300,'閉'+k);
