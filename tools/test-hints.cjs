// ヒントメニューの解き方（09/10 の画面の判定）と、計算エンジン（15-puzzle-maker.js の SOLVERS）が
// 同じ盤で同じ答え（消せる候補がある／ない）を出すかを確かめる。
//
// 使い方（リポジトリの一番上で）:
//   python3 tools/build.py --no-minify   … dist/sudoku.html を作る（難読化ありでも動く）
//   node tools/test-hints.cjs [問題の数（既定 50）]
// Playwright（Chromium）が要る。固定の最難関50問（tools/fixtures/extreme-50.json）を解き進め、
// シングルで進めなくなった盤ごとに、すべての解き方を両方で試して食い違いを数える。
//  ・必ずそろうこと（そろわなければ失敗）
//    A. エンジンが次に使う解き方（「答えと理由」「目標時間」で使うもの）を、ヒントメニューでも見つけられる
//    B. ヒントメニューが見つけたものは、エンジンでもその解き方で候補を消せる
//  ・参考（失敗にしない）
//    C. エンジンはその解き方でも消せるが、ヒントメニューは出さない。もっとやさしい解き方で同じ候補を消せる場合
//       （3マスのXYチェーン＝XYウイング、2つの組を含む3つの組など）で、エンジンも実際にはそちらを先に使う
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const rules = new Function(read('src/js/01a-levels.js') + '\nreturn GEN_RULES;')();
const engine = new Function(read('src/js/15-puzzle-maker.js') + '\nreturn sudokuGen({postMessage(){}}, arguments[0]);')(rules);
const TECHS = rules.techniques.filter((t) => t.lv >= 2 && t.lv <= 5).map((t) => t.name);
const ALL = 0x3fe;
const pop = (m) => { let n = 0; while (m) { m &= m - 1; n++; } return n; };
const peers = [...Array(81)].map((_, i) => [...Array(81).keys()].filter((j) => j !== i && (Math.floor(j / 9) === Math.floor(i / 9) || j % 9 === i % 9
  || (Math.floor(j / 27) === Math.floor(i / 27) && Math.floor((j % 9) / 3) === Math.floor((i % 9) / 3)))));

// シングルで進めなくなった盤を集める（そのたびに、エンジンの一番やさしい解き方で1回進める）
function states(givens, limit) {
  const v = [...givens].map(Number), cand = new Array(81).fill(ALL);
  const place = (i, d) => { v[i] = d; cand[i] = 0; for (const p of peers[i]) cand[p] &= ~(1 << d); };
  for (let i = 0; i < 81; i++) if (v[i]) { const d = v[i]; v[i] = 0; place(i, d); }
  const out = [];
  for (let guard = 0; guard < 300 && out.length < limit; guard++) {
    let moved = false;
    for (let i = 0; i < 81 && !moved; i++) if (!v[i] && pop(cand[i]) === 1) { place(i, Math.log2(cand[i])); moved = true; }
    if (moved) continue;
    out.push({ v: v.slice(), cand: cand.slice() });
    const r = engine.grade(null, { v: v.slice(), cand: cand.slice(), once: true });
    if (r.none) break;
    for (let i = 0; i < 81; i++) cand[i] = r.cand[i];
  }
  return out;
}

(async () => {
  const cases = JSON.parse(read('tools/fixtures/extreme-50.json')).slice(0, +process.argv[2] || 50);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // 読み込み直すと、前の盤が自動保存（pagehide）で上書きしてしまうので、新しい盤は読み込みの最初に入れる（window.name で渡す）
  await page.addInitScript(() => {
    if (!window.name.startsWith('PROG:')) return;
    localStorage.clear();
    localStorage.setItem('sudoku-current', window.name.slice(5));
    localStorage.setItem('sudoku-tutorial-hide', '1');
  });
  await page.goto('file://' + path.join(root, 'dist/sudoku.html'));
  const diff = {}, seen = {};
  let boards = 0;
  for (const [n, item] of cases.entries()) {
    for (const st of states(item.givens, 6)) {
      const sure = st.v.map((d, i) => (item.givens[i] === '0' && d ? d : 0)).join('');
      const off = st.cand.map((m, i) => (st.v[i] ? '' : [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => !(m & (1 << d))).join('')));
      const prog = { app: 'sudoku-board', kind: 'progress', version: 1, name: 't', givens: item.givens, picks: Array(81).fill(''), sure, off, elapsed: 0, hints: 0, hintPts: 0, order: Array(81).fill(0) };
      await page.evaluate((o) => { window.name = 'PROG:' + JSON.stringify(o); }, prog);
      await page.reload();
      await page.waitForFunction(() => document.getElementById('board').dataset.mode === 'paused');
      await page.evaluate(() => document.getElementById('pause').click());
      boards++;
      const first = engine.grade(null, { v: st.v.slice(), cand: st.cand.slice(), once: true });
      for (const name of TECHS) {
        const dom = await page.evaluate((name) => {
          document.querySelectorAll('.cand.hint').forEach((c) => c.classList.remove('hint'));
          if (document.getElementById('hint-menu').hidden) document.getElementById('hint').click();
          const t = [...document.querySelectorAll('#hint-menu .hm-go')].find((b) => b.querySelector('.hm-label')?.textContent.trim() === name);
          const body = t.closest('.hm-group-body');
          if (body && body.hidden) body.parentElement.querySelector('.hm-lvhead').click();
          t.click();
          const msg = document.getElementById('work-msg').textContent;
          return { found: !/^ヒント：(今は|隠れペアもネイキッドペアも、今は)|見つかりません/.test(msg), msg };
        }, name);
        const r = engine.grade(null, { v: st.v.slice(), cand: st.cand.slice(), once: true, only: name });
        const eng = !r.none;
        seen[name] = (seen[name] || 0) + (eng ? 1 : 0);
        const k = dom.found && !eng ? `B ${name}: ヒントメニューだけ見つける`
          : !dom.found && first.tech === name ? `A ${name}: エンジンが次に使うのに、ヒントメニューは見つけない`
          : !dom.found && eng ? `C ${name}: エンジンだけ見つける（参考）` : '';
        if (k) (diff[k] ||= []).push(`問題${n + 1} ${dom.msg.slice(0, 70)}`);
      }
    }
  }
  await browser.close();
  console.log(`盤 ${boards} 面 × 解き方 ${TECHS.length} 種`);
  console.log('エンジンが見つけた回数:', JSON.stringify(seen));
  for (const [k, list] of Object.entries(diff).sort()) { console.log(`${k}（${list.length}）`); for (const x of list.slice(0, 3)) console.log('   ', x); }
  if (errors.length) console.log('ページのエラー:', errors);
  process.exitCode = Object.keys(diff).some((k) => !k.startsWith('C')) || errors.length ? 1 : 0;
  console.log(process.exitCode ? '失敗' : '合格（A・B の食い違いなし）');
})();
