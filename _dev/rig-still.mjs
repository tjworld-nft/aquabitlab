// 装置の静止画（水・水車・水門だけ、すき通った絵）を撮る： node _dev/rig-still.mjs <playwright-core のある node_modules の親> <PNG置き場> [装置…]
import { createRequire } from 'module'; import fs from 'fs';
const [root, out, ...names] = process.argv.slice(2); const { chromium } = createRequire(root + '/x.js')('playwright-core');
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all((names.length ? names : ['home-l', 'home-p', 'svc', 'flow', 'lab', 'salon', 'sea', 'merge', 'tank', 'leak']).map(async (n) => {
  const c = JSON.parse(fs.readFileSync(`rigs/${n}.json`)); const p = await b.newPage({ viewport: { width: c.w, height: c.h }, deviceScaleFactor: 2 });
  await p.goto(`http://127.0.0.1:8983/_dev/rig-view.html?rig=${n}&dpr=2&art=1`); await p.waitForFunction('window.ready');
  await p.addStyleTag({ content: 'body,#s{background:none!important}#d,#s img{display:none!important}' }); await p.waitForTimeout(200);
  await p.screenshot({ path: `${out}/${n}-still.png`, omitBackground: true });
  if (c.gates.length) { await p.evaluate((k) => { for (let i = 0; i < k; i++) wk.postMessage({ type: 'gate', i, to: 1 }); wk.postMessage({ type: 'steps', n: 1500 }); }, c.gates.length); await p.waitForFunction('window.stepped'); await p.waitForTimeout(200); await p.screenshot({ path: `${out}/${n}-flow.png`, omitBackground: true }); }
  await p.close(); console.log(n);
}));
await b.close();
