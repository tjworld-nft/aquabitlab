/* AquaBit LAB — トップ「仕事を、人とAIに分けてみる」
 * 選んだ内容はこの画面の中だけ。「この分け方で相談する」を押したときだけ、お問い合わせの本文に入る。
 */
(() => {
  'use strict';
  const box = document.querySelector('[data-sorter]'); if (!box) return;
  // [仕事, 小物, AIがやること, 人がやること, 人のままがおすすめ=1]
  const D = {
    '飲食・小売': [['予約や質問への返信', 'talk', '返事の下書き', '読んで、送る'], ['SNS・お知らせ', 'horn', '写真から、文の案', '事実を確かめて、出す'], ['メニュー・POP', 'doc', '言葉と並べ方の案', '値段と表現を決める'], ['シフト・仕込みの表', 'cal', '表のたたき台', '都合を聞いて、決める'], ['売上のまとめ', 'lens', '数字の整理', '次の手を決める'], ['接客と、味', 'team', '練習の相手', 'あなたの仕事', 1]],
    '教室・サロン': [['問い合わせの返信', 'talk', '返事の下書き', '読んで、送る'], ['SNS・ブログ', 'horn', 'メモから、文の案', '事実を確かめて、出す'], ['教材・プリント', 'book', '下書きと、図の案', '合っているか確かめる'], ['予定と、案内文', 'cal', '案内文と一覧', '日にちを決める'], ['感想の整理', 'lens', '声のまとめ', '次に活かすことを選ぶ'], ['教えること', 'team', '練習問題を作る', 'あなたの仕事', 1]],
    '宿泊・観光': [['問い合わせの返信', 'talk', '外国語も、下書き', '読んで、送る'], ['SNS・発信', 'horn', '写真から、文の案', '事実を確かめて、出す'], ['案内・しおり', 'book', '文章と、地図の案', '現地と合っているか見る'], ['予約の一覧', 'cal', '表の整理', '受けるかを決める'], ['口コミの整理', 'lens', '声のまとめ', '直すことを選ぶ'], ['おもてなし', 'team', '想定問答を作る', 'あなたの仕事', 1]],
    '士業・事務所': [['問い合わせの返信', 'mail', '返事の下書き', '読んで、送る'], ['議事録・要約', 'doc', '録音から、まとめ', '抜けを確かめる'], ['説明の資料', 'book', '構成と、下書き', '正しいか確かめる'], ['調べもの', 'lens', '入口をそろえる', '元の資料で確かめる'], ['期限の管理', 'cal', '一覧と、知らせの案', '最後に見る'], ['判断と、署名', 'shield', '論点の整理', 'あなたの仕事', 1]],
    '建設・製造': [['見積書', 'doc', 'メモから、下書き', '金額を決める'], ['日報・報告書', 'mail', '話した内容を文に', '読んで、直す'], ['現場写真の整理', 'phone', '名前と、並べ方', '抜けを確かめる'], ['手順書', 'book', '写真つきの下書き', '現場で確かめる'], ['求人・発信', 'horn', '文の案', '事実を確かめて、出す'], ['安全の判断', 'shield', '確認表の下書き', 'あなたの仕事', 1]],
    'ひとり仕事': [['メールの返信', 'mail', '返事の下書き', '読んで、送る'], ['SNS・発信', 'horn', '文と画像の案', '事実を確かめて、出す'], ['見積・請求', 'doc', '下書き', '金額を確かめて、送る'], ['サイトの手直し', 'web', '直す案と、作業', '見て、公開を決める'], ['アイデア出し', 'bulb', '案をたくさん', '1つ選ぶ'], ['何をやるか', 'team', '相談の相手', 'あなたの仕事', 1]],
  };
  // 返事の見本（作り物。画面にも「見本」と書く）[お客さん, AIの下書き, 人が決めて足す所, AIの下書き]
  const S = {
    '飲食・小売': ['今夜7時、4人で入れますか？', 'お問い合わせ|ありがとうございます。今夜7時・|4名さまですね。', '7時半からなら、|ご用意できます。', 'よろしければ、お名前と|お電話番号を|お知らせください。'],
    '教室・サロン': ['見学だけでも、いいですか？', 'お問い合わせ|ありがとうございます。見学の|ご希望ですね。', '土曜の10時なら、|見ていただけます。', '持ち物はありません。お気をつけて|お越しください。'],
    '宿泊・観光': ['着くのが|夜9時でも、大丈夫ですか？', 'ご予約|ありがとうございます。ご到着の|お時間ですね。', '9時半までなら、|お待ちしています。', '遅れそうなときは、|お電話をください。'],
    '士業・事務所': ['相続の|相談には、何を|持っていけば|いいですか？', 'お問い合わせ|ありがとうございます。相続の|ご相談ですね。', 'はじめは、手ぶらで大丈夫です。', 'ご希望の日時を、2つほど|お知らせください。'],
    '建設・製造': ['雨どいの|修理、見に|来てもらえますか？', 'お問い合わせ|ありがとうございます。雨どいの|修理ですね。', '木曜の午前に、うかがえます。', 'ご住所と、写真があれば|お送りください。'],
    'ひとり仕事': ['納期を、1週間早められますか？', 'ご連絡|ありがとうございます。納期の|ご相談ですね。', '3日なら、早められます。', '進みぐあいは、金曜に|お知らせします。'],
  };
  const v = (document.currentScript && new URL(document.currentScript.src).searchParams.get('v')) || '1';
  const img = (n) => `<img src="/images/rig/toy-${n}.webp?v=${v}" alt="" width="384" height="384" decoding="async">`;
  let who = Object.keys(D)[0], on = [true, true, false, false, false, false];
  box.innerHTML = `<div class="sorter__who" role="group" aria-label="お仕事をえらぶ">${Object.keys(D).map((k) => `<button type="button" class="chip" aria-pressed="${k === who}">${k}</button>`).join('')}</div>
    <div class="sorter__bench"><div class="lanes"></div>
    <div class="demo"><p class="demo__h"><span class="demo__tag">見本</span><span data-demo-t></span></p><p class="demo__q"></p><p class="demo__a"></p><p class="demo__k"><span class="who who--ai">AIの下書き</span><span class="who who--human">あなたが決めて、送る</span></p></div>
    <div class="sorter__out"><img class="sorter__wheel" src="/images/rig/home-p-wheel.webp?v=${v}" alt="" width="640" height="640"><div class="sorter__txt"><p class="sorter__say" role="status"></p><p class="sorter__tip"></p><div class="btn-row"><a class="btn" href="/contact?topic=ai&from=diagnosis">この分け方で相談する</a><a class="textlink" href="/ai-service#diagnosis">3分診断もあります</a></div></div></div></div>`;
  const lanes = box.querySelector('.lanes'), wheel = box.querySelector('.sorter__wheel'), say = box.querySelector('.sorter__say'), tip = box.querySelector('.sorter__tip');
  let rate = 0;
  const spin = wheel.animate ? wheel.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-360deg)' }], { duration: 12000, iterations: Infinity }) : null;
  if (spin) { spin.pause(); spin.playbackRate = 0; }
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const glide = (to) => { if (!spin || calm.matches) return; const from = rate; rate = to; const t0 = performance.now(); spin.play(); const f = (t) => { if (rate !== to) return; const k = Math.min(1, (t - t0) / 900); spin.playbackRate = Math.max(0.0001, from + (to - from) * k); if (k < 1) requestAnimationFrame(f); else if (to === 0) spin.pause(); }; requestAnimationFrame(f); };
  const text = () => { const d = D[who]; const a = d.filter((_, i) => on[i]), h = d.filter((_, i) => !on[i]); return `【仕事を分けてみた結果】\nお仕事：${who}\nAIに回したい：${a.map((x) => x[0]).join('、') || 'なし'}\n人がやる：${h.map((x) => x[0]).join('、') || 'なし'}\n\nいちばん困っていること：`; };
  const dq = box.querySelector('.demo__q'), da = box.querySelector('.demo__a'), dt = box.querySelector('[data-demo-t]'), dk = box.querySelector('.demo'); let seen = '';
  const demo = () => {
    const x = S[who].map((t) => t.replace(/\|/g, '<wbr>')), ai = on[0], key = who + ai; if (seen === key) return; seen = key;
    dt.innerHTML = `<span class="nw">「${D[who][0][0]}」を、</span><span class="nw">${ai ? '分けると' : 'ぜんぶ人がやると'}</span>`;
    dq.innerHTML = `<small>お客さん</small>${x[0]}`; const c = ai ? 'd-ai' : 'd-hu';
    da.innerHTML = `<small>お店の返事</small><span class="${c}">${x[1]}</span><br><span class="d-hu">${x[2]}</span><br><span class="${c}">${x[3]}</span>`; dk.classList.toggle('is-all', !ai);
  };
  const paint = () => {
    const d = D[who], n = on.filter(Boolean).length;
    [...lanes.children].forEach((l, i) => { l.classList.toggle('is-ai', on[i]); const b = l.querySelector('.sw'); b.querySelector('b').textContent = on[i] ? 'AIが手伝う' : '人がやる'; b.setAttribute('aria-pressed', String(on[i])); b.setAttribute('aria-label', `${d[i][0]}：${on[i] ? 'AIが手伝う' : '人がやる'}（押すと切りかわります）`); l.querySelector('.lane__do').innerHTML = on[i] ? `<span class="who who--ai">${d[i][2]}</span><span class="who who--human">${d[i][3]}</span>` : `<span class="who who--human">ぜんぶ、人の手で</span><span class="who who--maybe">AIなら：${d[i][2]}</span>`; });
    demo();
    say.textContent = n ? `6つのうち、${n}つをAIに。` : 'まず、どれか1つ押してみてください。';
    tip.textContent = on[5] ? `「${d[5][0]}」は、人のままがおすすめです。AIは、手伝いまで。` : n ? 'AIに回しても、赤い丸の仕事は人に残ります。' : '';
    glide([0, 0.5, 0.9, 1.4, 1.9, 2.4, 2.8][n]);
  };
  const build = () => {
    lanes.innerHTML = D[who].map((x) => `<div class="lane"><div class="lane__top">${img(x[1])}<span>${x[0]}</span></div><i class="lane__pipe" aria-hidden="true"></i><button type="button" class="sw"><span class="sw__t" aria-hidden="true"><i>人</i><i>AI</i></span><b></b></button><p class="lane__do"></p><i class="lane__pipe lane__pipe--low" aria-hidden="true"></i></div>`).join('');
    [...lanes.children].forEach((l, i) => l.querySelector('.sw').addEventListener('click', () => { on[i] = !on[i]; paint(); })); paint();
  };
  box.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { who = c.textContent; box.querySelectorAll('.chip').forEach((k) => k.setAttribute('aria-pressed', String(k === c))); on = [true, true, false, false, false, false]; build(); }));
  box.querySelector('.sorter__out .btn').addEventListener('click', () => { try { sessionStorage.setItem('abl-diag', text()); } catch (e) { /* 保存できなくても続ける */ } });
  build();
})();
