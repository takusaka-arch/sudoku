// node tools/test-guide.cjs
// 使い方ガイド（14-tutorial.js）と、アプリの本当の画面・操作が食い違っていないかを確かめる
//  1. 文言：ガイドに「」で出てくるボタン名・メニュー名が、アプリのどこかにあるか
//  2. ボタンのページ：ガイドの「ボタン」ページの一覧と、回答中の画面のボタンが一致しているか
//  3. 操作の再生：ガイドで試す操作（メニュー・1回/2回/3回・1手戻す・ハイライトなど）を、
//     ガイドの小さな盤と本物の盤の両方で行い、ガイドの「できました」の判定が両方で通るか（パソコン・スマホ）
//  4. 動画（guide/*.mp4）：撮ったときの画面の文言（tools/guide-video-labels.json）から変わっていたら注意を出す（失敗にはしない）
//     動画を撮り直したら `node tools/test-guide.cjs --update-video-labels` で記録し直す
// 前もって python3 tools/build.py で dist/sudoku.html を作っておく
const fs = require('node:fs');
const path = require('node:path');
const { chromium, devices } = require('playwright');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const LABELS_FILE = 'tools/guide-video-labels.json';
const UPDATE_LABELS = process.argv.includes('--update-video-labels');

const fails = [];
const warns = [];
const fail = (msg) => { fails.push(msg); console.log('  ✗ ' + msg); };
const ok = (msg) => console.log('  ✓ ' + msg);

// ---- ガイドのページ（tutSteps）を、パソコン用・スマホ用の文で取り出す ----
const tutSrc = read('src/js/14-tutorial.js');
const stepsSrc = tutSrc.match(/const tutSteps = (\[[\s\S]*?\n  \]);\n/)[1];
const levels = read('src/js/01a-levels.js');
const hintPointsSrc = read('src/js/03-solve-modes.js').match(/[^\n]*function hintPoints[^\n]*\n/)[0];
function tutStepsFor(mouse) {
  const T = mouse
    ? { TAP: 'クリック', TAP1: '1回クリック', TAP2: 'ダブルクリック', TAP3: 'トリプルクリック', MENU: '右クリック' }
    : { TAP: 'タップ', TAP1: '1回タップ', TAP2: 'ダブルタップ', TAP3: 'トリプルタップ', MENU: '長押し' };
  const mm = () => ({ matches: mouse });
  return new Function('T', 'matchMedia', `const {TAP,TAP1,TAP2,TAP3,MENU}=T;\n${levels}\n${hintPointsSrc}\nreturn ${stepsSrc};`)(T, mm);
}
const stepsPC = tutStepsFor(true), stepsSP = tutStepsFor(false);
const allText = (steps) => steps.map((s) => [s.title, s.text, s.ask || '', s.ok || '', ...(s.features || []).flat(2), ...(s.colors || []).flat()].join('\n')).join('\n');

// ---- 1. 文言 ----
// アプリの文言のもと: body.html と、ガイド以外の js（コメントは除く）
const stripComments = (s) => s.split('\n').filter((l) => !/^\s*(\/\/|<!--)/.test(l)).join('\n');
const appSrc = [read('src/body.html'), ...fs.readdirSync(path.join(root, 'src/js')).filter((f) => !f.startsWith('14-')).map((f) => read('src/js/' + f))].map(stripComments).join('\n');
// 数字・「○」・${…} はどれも「何かの数字」として同じに扱い、空白は無視して比べる
const norm = (s) => s.replace(/\$\{[^}]*\}/g, '○').replace(/[0-9０-９]+/g, '○').replace(/○+/g, '○').replace(/\s+/g, '');
const appNorm = norm(appSrc);
// ボタン名ではない「」（説明のための言い回し・例）。足すときは理由も書く
const NOT_UI = new Set([
  'その数字は入らない', // 背理法の考え方の説明
  'メモ', // 紙で解くときの言い方
]);
console.log('1. ガイドの「」の名前がアプリにあるか');
{
  const terms = new Set();
  for (const steps of [stepsPC, stepsSP]) for (const m of allText(steps).matchAll(/「([^」]+)」/g)) terms.add(m[1]);
  let n = 0;
  for (const t of terms) {
    if (/^[0-9]$/.test(t) || NOT_UI.has(t)) continue;
    n++;
    if (!appNorm.includes(norm(t))) fail(`ガイドの「${t}」がアプリに見つかりません（名前が変わった？）`);
  }
  ok(`${n} 個の名前を確かめました`);
}

// ---- 動画を撮ったときの文言と比べる道具 ----
async function collectLabels(page) {
  return page.evaluate(() => {
    const set = new Set();
    for (const el of document.querySelectorAll('button, [role=menuitem], .grp-h, legend, h1, h2, label')) {
      if (el.closest('#tut, #ctx, .ctx')) continue;
      const t = (el.getAttribute('aria-label') && !el.textContent.trim() ? el.getAttribute('aria-label') : el.textContent).replace(/\s+/g, ' ').trim();
      // 版の番号と、問題一覧（このテストの盤）は動画と関係なく変わるので除く
      const u = t.replace(/\s*ver\.\d+/, '');
      if (u && u.length <= 40 && !/^[0-9]$/.test(u) && !u.includes('guide-test')) set.add(u);
    }
    return [...set].sort();
  });
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const file = 'file://' + path.join(root, 'dist/sudoku.html');
  // 新しい盤は、読み込みの最初に入れる（window.name で渡す。test-hints.cjs と同じやり方）
  const init = () => {
    localStorage.clear();
    localStorage.setItem('sudoku-tutorial-hide', '1');
    if (window.name.startsWith('PROG:')) localStorage.setItem('sudoku-current', window.name.slice(5));
  };
  // 試す盤: 1行1列に 5、2行1列に 8 が問題の数字。ほかは空き
  const givens = '5' + '0'.repeat(8) + '8' + '0'.repeat(71);
  const prog = { app: 'sudoku-board', kind: 'progress', version: 1, name: 'guide-test', givens, picks: Array(81).fill(''), sure: '0'.repeat(81), off: Array(81).fill(''), elapsed: 0, hints: 0, hintPts: 0, order: Array(81).fill(0) };
  // 起動のスプラッシュ画面は、押して閉じる
  async function gotoApp(page) {
    await page.goto(file);
    await page.locator('#splash').click({ timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => { const s = document.getElementById('splash'); return !s || s.hidden || getComputedStyle(s).display === 'none'; }, null, { timeout: 10000 });
  }
  async function solvePage(page) {
    await page.evaluate((o) => { window.name = 'PROG:' + JSON.stringify(o); }, prog);
    await gotoApp(page);
    await page.waitForFunction(() => document.getElementById('board').dataset.mode === 'paused');
    await page.click('#pause');
    await page.waitForFunction(() => document.getElementById('board').dataset.mode === 'solve');
  }

  for (const [devName, ctxOpt, steps] of [
    ['パソコン', { viewport: { width: 1280, height: 900 } }, stepsPC],
    ['スマホ', { ...devices['Pixel 7'] }, stepsSP],
  ]) {
    const mouse = devName === 'パソコン';
    const ctx = await browser.newContext(ctxOpt);
    await ctx.addInitScript(init);
    const page = await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', (e) => errors.push(`${devName}: ${e.message}`));
    await gotoApp(page);

    // ---- 2. ボタンのページ ----
    if (mouse) {
      console.log('2. ガイドの「ボタン」ページと、回答中の画面のボタン');
      await solvePage(page);
      const shown = await page.evaluate(() => [...document.querySelectorAll('.bar .grp-btns button, .bar #pause, #back')]
        .filter((b) => b.offsetParent !== null).map((b) => b.textContent.replace(/[▾\s]+$/g, '').trim()));
      const bpage = steps.find((s) => s.title === 'ボタン');
      if (!bpage) fail('ガイドに「ボタン」ページがありません');
      else {
        const listed = [...bpage.text.matchAll(/^([^【\n：]+)：/gm)].map((m) => m[1].trim());
        for (const b of listed) if (!shown.includes(b)) fail(`ガイドの「ボタン」ページの「${b}」が、回答中の画面にありません`);
        for (const b of shown) if (!listed.includes(b)) fail(`回答中の画面の「${b}」ボタンが、ガイドの「ボタン」ページにありません`);
        ok(`回答中のボタン ${shown.length} 個・ガイドの一覧 ${listed.length} 個を比べました`);
      }
      // ---- 4. 動画 ----
      const labels = await collectLabels(page);
      if (UPDATE_LABELS) {
        fs.writeFileSync(path.join(root, LABELS_FILE), JSON.stringify({ note: '動画（guide/*.mp4）を撮ったときの画面の文言。動画を撮り直したら node tools/test-guide.cjs --update-video-labels で作り直す', version: read('src/body.html').match(/ver\.(\d+)/)[1], labels }, null, 1) + '\n');
        console.log(`  ${LABELS_FILE} を書き直しました（${labels.length} 個）`);
      } else if (fs.existsSync(path.join(root, LABELS_FILE))) {
        const rec = JSON.parse(read(LABELS_FILE));
        const gone = rec.labels.filter((l) => !labels.includes(l)), added = labels.filter((l) => !rec.labels.includes(l));
        if (gone.length || added.length) {
          warns.push(`動画を撮った ver.${rec.version} から画面の文言が変わっています。動画の撮り直しが要るか確かめてください。` +
            (gone.length ? ` なくなった: ${gone.map((x) => `「${x}」`).join('')}` : '') + (added.length ? ` 増えた: ${added.map((x) => `「${x}」`).join('')}` : ''));
        }
      }
    }

    // ---- 3. 操作の再生 ----
    console.log(`3. ガイドの操作を、ガイドの盤と本物の盤で試す（${devName}）`);
    // ページごとの操作。at: [小さな盤のマス, 数字 か 'big']。title はガイドのページ名（パソコン用の名前）
    // ガイドに操作を試すページを足したら、ここにも足す
    const T = mouse ? { 1: '1回クリック', 2: 'ダブルクリック', 3: 'トリプルクリック', M: '右クリック' } : { 1: '1回タップ', 2: 'ダブルタップ', 3: 'トリプルタップ', M: '長押し' };
    const plays = {
      '1. 問題を登録する': [{ reg: [0, '3'] }],
      [`3. 候補を選ぶ・確定候補にする`]: [{ menu: [0, '5'], item: '5 を候補（青）にする' }, { menu: [0, '7'], item: '7 を確定候補にする' }],
      '4. 候補を消す': [{ menu: [1, '5'], item: '5 を候補から消す' }],
      '5. 「1手戻す」で取り消す': [{ menu: [0, '4'], item: '4 を候補から消す' }, { undo: true }],
      [`${T[1]}：候補を選ぶ`]: [{ tap: [0, '5'], n: 1 }],
      [`${T[2]}：確定候補にする`]: [{ tap: [0, '7'], n: 2 }],
      [`${T[3]}：候補を消す`]: [{ tap: [1, '5'], n: 3 }],
      [`大きな数字を${T[3]}`]: [{ tap: [0, 'big'], n: 3 }],
    };
    // 「もう一度で戻る」と書いてあるページは、戻ることも確かめる
    const undoAgain = { [`${T[1]}：候補を選ぶ`]: 1, [`${T[2]}：確定候補にする`]: 2, [`${T[3]}：候補を消す`]: 3 };
    const interactive = steps.filter((s) => s.goal);
    for (const s of interactive) if (!plays[s.title]) fail(`ガイドの「${s.title}」で試す操作が、このテストにありません（tools/test-guide.cjs の plays に足してください）`);

    // ガイドの盤：ガイドを開いて、そのページまで進む
    async function openTutStep(title) {
      await gotoApp(page);
      await page.click('#tut-open');
      const part = steps.find((s) => s.title === title).part;
      await page.click('#tut-next');
      await page.locator('.tut-pick button', { hasText: ['', '初級編', '中級編', '上級編'][part] }).click();
      for (let i = 0; i < 30 && (await page.textContent('#tut-title')) !== title; i++) await page.click('#tut-next');
    }
    // 本物の盤で、ガイドの小さな盤のマスにあたるマス: 「5」があるページは1行目、「8」は2行目、ほかは5行目の真ん中
    function realCells(st) {
      const first = st.cells[0];
      const row = first === '5' ? 0 : first === '8' ? 1 : 4, col0 = typeof first === 'string' ? 0 : 3;
      return st.cells.map((_, i) => `#board .cell[data-row="${row}"][data-col="${col0 + i}"]`);
    }
    async function tapN(loc, n) {
      if (mouse) await loc.click({ clickCount: n, delay: 20 });
      else for (let i = 0; i < n; i++) await loc.tap();
    }
    async function longPress(loc) {
      if (mouse) return loc.click({ button: 'right' });
      // 指で長押し（pointerType: touch の pointerdown のまま 0.7 秒待つ）
      const b = await loc.boundingBox();
      await loc.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: b.x + b.width / 2, clientY: b.y + b.height / 2, bubbles: true });
      await page.waitForTimeout(700);
      await loc.dispatchEvent('pointerup', { pointerType: 'touch', bubbles: true });
    }
    // 盤の状態で、ガイドの「できました」の判定（goal）を確かめる
    async function goal(st, sels, undone) {
      return page.evaluate(([src, sels, undone]) => {
        const cells = sels.map((s) => document.querySelector(s));
        const d = { undone, cell: (i) => cells[i], cand: (i, n) => cells[i].querySelector(`.cand[data-n="${n}"]`) };
        return (0, eval)('(' + src + ')')(d);
      }, [st.goal.toString(), sels, undone]);
    }
    for (const st of interactive) {
      const acts = plays[st.title];
      if (!acts) continue;
      for (const where of ['guide', 'real']) {
        const label = `${where === 'guide' ? 'ガイドの盤' : '本物の盤'}「${st.title}」`;
        let sels, menuSel;
        if (where === 'guide') {
          await openTutStep(st.title);
          sels = st.cells.map((_, i) => `#tut-demo .cell >> nth=${i}`);
          sels = await page.evaluate((n) => { [...document.querySelectorAll('#tut-demo .cell')].forEach((c, i) => { c.dataset.gt = i; }); return Array.from({ length: n }, (_, i) => `#tut-demo .cell[data-gt="${i}"]`); }, st.cells.length);
          menuSel = '.ctx:not(#ctx)';
        } else if (st.register) {
          await page.evaluate(() => { window.name = ''; });
          await gotoApp(page);
          await page.click('#go-make');
          await page.click('#new');
          await page.waitForFunction(() => document.getElementById('board').dataset.mode === 'register');
          sels = realCells(st); menuSel = '#ctx';
        } else {
          await solvePage(page);
          sels = realCells(st); menuSel = '#ctx';
        }
        let undone = false, err = '';
        try {
          for (const a of acts) {
            const at = a.reg || a.menu || a.tap;
            const cand = at && (at[1] === 'big' ? page.locator(`${sels[at[0]]} .big`) : page.locator(`${sels[at[0]]} .cand[data-n="${at[1]}"]`));
            // スマホの本物の盤は、まずマスを選んでから数字を操作する
            if (cand && where === 'real' && !mouse && at[1] !== 'big') { await page.locator(sels[at[0]]).tap({ position: { x: 2, y: 2 } }); await page.waitForTimeout(100); }
            if (a.reg) await tapN(cand, 1);
            if (a.tap) { await tapN(cand, a.n); await page.waitForTimeout(500); }
            if (a.menu) {
              await longPress(cand);
              const menu = page.locator(menuSel);
              await menu.waitFor({ state: 'visible', timeout: 2000 });
              const item = menu.locator('button', { hasText: a.item });
              if (!(await item.count())) throw new Error(`メニューに「${a.item}」がありません（あるのは ${(await menu.locator('button').allTextContents()).map((x) => `「${x}」`).join('')}）`);
              await item.first().click();
            }
            if (a.undo) {
              await page.locator(where === 'guide' ? '#tut-demo .tut-undo' : '#undo').click();
              undone = true;
            }
          }
          await page.waitForTimeout(100);
          if (!(await goal(st, sels, undone))) err = '操作のあと、ガイドの説明どおりの盤になりません';
          else if (where === 'guide' && !(await page.locator('#tut-status.ok').count())) err = '「できました」が出ません';
          // もう一度同じ操作で戻る
          if (!err && undoAgain[st.title]) {
            const [i, n] = acts[0].tap;
            // 確定候補（大きな数字）は、大きな数字をもう一度ダブルクリックして戻す
            await tapN(page.locator(undoAgain[st.title] === 2 ? `${sels[i]} .big` : `${sels[i]} .cand[data-n="${n}"]`), undoAgain[st.title]);
            await page.waitForTimeout(500);
            if (await goal(st, sels, false)) err = `もう一度${T[undoAgain[st.title]]}しても戻りません`;
          }
        } catch (e) { err = e.message.split('\n')[0]; }
        if (err) fail(`${devName} ${label}: ${err}`); else ok(`${devName} ${label}`);
      }
    }

    // ハイライト（初級編6）: 本物の盤で、4色まで・5つ目はお知らせ・もう一度で止まる
    {
      await solvePage(page);
      const keys = page.locator('#num-hl .nh-keys button');
      for (const n of [1, 2, 3, 4]) await keys.nth(n - 1).click();
      const st4 = await page.evaluate(() => ({ hl: document.getElementById('board').dataset.hl, on: document.querySelectorAll('#board .cand.hl-on').length }));
      await keys.nth(4).click();
      const alert = await page.locator('#num-hl .nh-alert').isVisible();
      await keys.nth(0).click();
      const after = await page.evaluate(() => document.getElementById('board').dataset.hl || '');
      const err = st4.hl !== '1,2,3,4' || !st4.on ? '1〜4を押しても4色のハイライトになりません'
        : !alert ? '5つ目を押してもお知らせが出ません' : after.split(',').includes('1') ? 'もう一度押しても止まりません' : '';
      if (err) fail(`${devName} 本物の盤「6. 数字をハイライトする」: ${err}`); else ok(`${devName} 本物の盤「6. 数字をハイライトする」`);
    }
    await ctx.close();
  }
  await browser.close();

  if (errors.length) fail('ページのエラー: ' + errors.join(' / '));
  for (const w of warns) { console.log('注意: ' + w); if (process.env.GITHUB_ACTIONS) console.log(`::warning title=動画の見直し::${w}`); }
  if (fails.length && process.env.GITHUB_ACTIONS) for (const f of fails) console.log(`::error title=ガイドとアプリの食い違い::${f}`);
  console.log(fails.length ? `失敗（${fails.length} 件の食い違い）` : '合格（ガイドとアプリの食い違いなし）');
  process.exitCode = fails.length ? 1 : 0;
})();
