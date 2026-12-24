import { createRequire } from 'module';
const require = createRequire(process.env.PW_FROM || (process.cwd() + '/'));
const { chromium } = require('playwright-core');
// 使い方: PW_FROM=<playwright-core が入っているフォルダ/> node tools/og.mjs images/abl-tmp
//        （ローカル確認サーバー http://127.0.0.1:8983 を起動しておく。PNGが出るのでJPGに変換して images/abl/ へ）
const out = process.argv[2];
const cards = [
  ['og-home', '個人・小さなお店の、AI導入サポート', '_人が決める。_|*AIが回す。*', '自分の店で先に使って、|確かめたことを、あなたの店へ。', '/images/rig/home-l-flow.webp'],
  ['og-ai', 'AI導入サポート', 'AIは、|*使える所から。*|いっしょに。', '相談する・いっしょに作る・|自分たちで回す', '/images/rig/svc-flow.webp'],
  ['og-works', '実績・取り組み', '作って、|公開して、|*使っている。*', 'iPhoneアプリ8本・動画・まんが・サイト', '/images/rig/flow-still.webp'],
  ['og-lab', 'ラボの中', '作って、出して、|*数える。*', 'ショート動画の作り方と、伸びた回の数字', '/images/rig/lab-still.webp'],
  ['og-ryumyaku', 'iPhoneアプリ・無料', '龍脈マップ', '神社と、その土地のかたちを見る地図。|全国 約10万か所', '/images/abl/shot-ryumyaku-02.webp,/images/abl/shot-ryumyaku-01.webp,/images/abl/shot-ryumyaku-03.webp'],
  ['og-hotoke', 'iPhoneアプリ・無料', '仏のたとえ', 'お経のたとえ話を、|短く、原文と一緒に。', '/images/abl/shot-hotoke-03.webp,/images/abl/shot-hotoke-02.webp,/images/abl/shot-hotoke-04.webp'],
  ['og-gyoji-album', 'iPhoneアプリ・無料', 'うちの行事|アルバム', '子どもの行事の写真を、|日付で集める。', '/images/abl/shot-gyoji-album-02.webp,/images/abl/shot-gyoji-album-01.webp,/images/abl/shot-gyoji-album-03.webp'],
  ['og-umi-himekuri', 'iPhoneアプリ・無料', '海の日めくり', '月と潮と季節の暦を、|1枚ずつめくる。', '/images/abl/shot-umi-himekuri-04.webp,/images/abl/shot-umi-himekuri-01.webp,/images/abl/shot-umi-himekuri-03.webp'],
  ['og-salon', 'AI学習サロン・月額9,800円', 'AIを“使う”から、|*“創る”へ。*', '画像・音楽・サイト・アプリ。|つまずいたら Discord で', '/images/rig/salon-still.webp'],
  ['og-marine', '三浦 海の学校', '泳げなくても、|*ひとりでも。*', '神奈川・城ヶ島と宮川湾の|ダイビングスクール', '/images/abl/photo-fun.webp'],
  ['og-about', 'ABLとは・代表', '海とAI、|*二つの未来へ。*', '代表 吉田哲司（TJ）', '/images/rig/merge-still.webp'],
];
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
for (const [name, k, t, s, img] of cards) {
  const u = new URL('http://127.0.0.1:8983/_dev/og');
  u.searchParams.set('k', k); u.searchParams.set('t', t); u.searchParams.set('s', s); u.searchParams.set('img', img);
  await page.goto(u.toString(), { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/${name}.png`, clip: { x: 0, y: 0, width: 1200, height: 630 } });
  console.log(name);
}
await browser.close();
