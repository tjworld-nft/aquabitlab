import fs from 'fs';
const src=fs.readFileSync(new URL('../js/rig-worker.js',import.meta.url),'utf8');
const m={exports:{}}; new Function('module','self',src)(m,{}); const {Water}=m.exports;
const base=JSON.parse(fs.readFileSync(new URL('../rigs/home-l.json',import.meta.url)));
const list=JSON.parse(process.argv[2]);
for(const o of list){ const cfg={...base,...o}; const w=new Water(cfg); w.taps.forEach(t=>{t.level=0});
 for(let i=0;i<900;i++)w.step(); let s=0,c=0,top=1e9,mx=0; const ys=[];
 for(let i=0;i<w.n;i++) if(w.x[i]>1056&&w.x[i]<1390&&w.y[i]<322&&w.y[i]>60){const v=Math.hypot(w.vx[i],w.vy[i]);s+=v;mx=Math.max(mx,v);c++;ys.push(w.y[i])}
 ys.sort((a,b)=>a-b); const surf=ys[Math.floor(c*0.01)];
 const area=334*(317-surf); w.gates[0].to=1; let W=0; w.taps.forEach(t=>t.level=2700); for(let i=0;i<900;i++)w.step(); 
 console.log(JSON.stringify(o),'残り',c,'ふるえ',(s/c).toFixed(3),'最大',mx.toFixed(2),'水面',surf.toFixed(0),'粒間',Math.sqrt(area/c/0.866).toFixed(2),'水車',(w.wheels[0].w*1146).toFixed(1),'n',w.n); }
