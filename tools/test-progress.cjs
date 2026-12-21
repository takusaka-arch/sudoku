// リセットと自動消しの復元を、ビルド済みのアプリ画面から確かめる。
// python3 tools/build.py && node tools/test-progress.cjs
const assert = require('node:assert/strict');
const path = require('node:path');
const { readFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { once } = require('node:events');
const { chromium } = require('playwright');

let app;
const givens = '530070000600195000098000060800060003400803001700020006060000280000419005000080079';
const cell = i => `#board .cell[data-row="${Math.floor(i / 9)}"][data-col="${i % 9}"]`;
const digit = i => `${cell(i)} .cand[data-n="4"]`;

async function mode(page, expected) {
  await page.waitForFunction(m => document.getElementById('board').dataset.mode === m, expected);
}
async function visit(page) {
  if (page.url() === app) await page.reload({ waitUntil: 'domcontentloaded' });
  else await page.goto(app, { waitUntil: 'domcontentloaded' });
  await page.locator('#splash').evaluate(e => { if (!e.hidden) e.click(); });
}
async function start(page) {
  await visit(page);
  await page.click('#go-make');
  await page.click('#new');
  await page.fill('#digits-in', givens);
  await page.click('#digits-go');
  await page.fill('#pname', '回答保存のテスト');
  await page.click('#done');
  await mode(page, 'ready');
  await page.click('#go');
  await mode(page, 'solve');
}
async function press(page, selector, n = 1) {
  // 同じイベント処理内で送り、ブラウザや CI の処理速度に左右されないようにする。
  await page.locator(selector).evaluate((e, count) => {
    for (let i = 0; i < count; i++) e.click();
  }, n);
}
async function hasClass(page, selector, name, expected) {
  await page.waitForFunction(([s, c, yes]) => document.querySelector(s)?.classList.contains(c) === yes, [selector, name, expected]);
}
async function savedSure(page, expected) {
  await page.waitForFunction(n => JSON.parse(localStorage.getItem('sudoku-current') || 'null')?.sure[2] === n, expected);
}

async function checkReset(page) {
  await start(page);
  await press(page, digit(2), 2);
  await savedSure(page, '4');
  await page.click('#reset');
  await page.click('#reset-no');
  await hasClass(page, cell(2), 'tent', true);
  assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('sudoku-current')).sure[2]), '4');

  await page.click('#reset');
  await page.click('#reset-yes');
  await mode(page, 'ready');
  await visit(page);
  assert.equal(await page.locator('#board').getAttribute('data-mode'), 'start', 'リセット後の再起動で古い回答が復活した');
  assert.equal(await page.evaluate(() => localStorage.getItem('sudoku-current')), null);
  await page.click('#go-solve');
  await page.locator('#list .open').filter({ hasText: '回答保存のテスト' }).waitFor();
  console.log('合格: リセットは古い自動保存を消し、登録した問題を残す');
}

async function prepareAutoErase(page) {
  await start(page);
  // 1行4列の青い候補は、1行3列の4を確定候補にすると自動で消える。
  await press(page, digit(3));
  await hasClass(page, digit(3), 'pick', true);
  // 同じ4でも、先に手動で消した候補は自動復元の対象にしない。
  await press(page, digit(5), 3);
  await hasClass(page, digit(5), 'off', true);
  await press(page, digit(2), 2);
  await hasClass(page, digit(3), 'off', true);
  await savedSure(page, '4');
}

async function checkRestore(page, fromFile) {
  await prepareAutoErase(page);
  if (fromFile) {
    await page.click('#save-progress');
    const download = page.waitForEvent('download');
    await page.click('#snap-file');
    const file = await (await download).path();
    await page.click('#home-btn');
    await page.click('#go-solve');
    await page.locator('#progress-file').setInputFiles({ name: '回答中.json', mimeType: 'application/json', buffer: readFileSync(file) });
  } else {
    await visit(page);
  }
  await mode(page, 'paused');
  await page.click('#pause');
  await hasClass(page, cell(2), 'tent', true);
  await press(page, `${cell(2)} .big`, 2);
  await page.locator('#auto-confirm').waitFor();
  await page.click('#auto-yes');
  await hasClass(page, digit(3), 'off', false);
  await hasClass(page, digit(3), 'pick', true);
  await hasClass(page, digit(5), 'off', true);
  console.log(`合格: ${fromFile ? '回答中ファイル' : '自動保存'}から再開しても、自動で消した候補だけを戻せる`);
}

// 1行3列と3行5列の4は、どちらも1行4列の4を候補から外す。
async function checkOverlap(page, first, last, reload) {
  await prepareAutoErase(page);
  await press(page, digit(22), 2);
  await hasClass(page, cell(22), 'tent', true);
  async function release(i) {
    await press(page, `${cell(i)} .big`, 2);
    await page.locator('#auto-confirm').waitFor();
    await page.click('#auto-yes');
  }
  await release(first);
  assert.equal(await page.locator(digit(3)).evaluate(e => e.classList.contains('off')), true,
    'もう一方の確定候補が残っている間は候補を再表示しない');
  await hasClass(page, cell(last), 'tent', true);
  if (reload) {
    // 確定候補を外した後で閉じても、引き継いだ復元履歴が残る。
    await page.waitForFunction(() => {
      const saved = JSON.parse(localStorage.getItem('sudoku-current'));
      return saved?.sure[2] === '0' && saved.autoErased?.[22]?.some(({ i, pick }) => i === 3 && pick);
    });
    await visit(page);
    await mode(page, 'paused');
    await page.click('#pause');
    await hasClass(page, digit(3), 'off', true);
    await hasClass(page, cell(last), 'tent', true);
  }
  await release(last);
  await hasClass(page, digit(3), 'off', false);
  await hasClass(page, digit(3), 'pick', true);
  await hasClass(page, digit(5), 'off', true);
  console.log(`合格: 確定候補の重なり（${first === 2 ? '先に確定した方から解除' : '後に確定した方から解除'}${reload ? '、途中で再起動' : ''}）`);
}

// 答え合わせで間違いがあると「間違いの前まで戻りますか？」と聞き、はいで最初の間違い（今残っているもの）の前まで戻す。
async function checkRewind(page) {
  await start(page);
  const put = async (i, n) => { await press(page, `${cell(i)} .cand[data-n="${n}"]`, 2); await hasClass(page, cell(i), 'tent', true); };
  await put(2, 4);                 // 正しい
  await put(3, 2);                 // 間違い。すぐ外して直すので、戻る先には数えない
  await press(page, `${cell(3)} .big`, 2);
  await page.locator('#auto-confirm').waitFor();
  await page.click('#auto-no');
  await hasClass(page, cell(3), 'tent', false);
  await put(3, 6);                 // 正しい
  await put(5, 8);                 // 正しい
  await put(6, 1);                 // 最初の（残っている）間違い（正解は 9）
  await put(11, 2);                // 正しい
  await put(10, 8);                // 間違い（正解は 7）
  await page.click('#check');
  await page.locator('#rewind-confirm').waitFor();
  assert.match(await page.textContent('#rewind-confirm-msg'), /1行7列の 1/);
  await page.click('#rewind-no');
  assert.equal(await page.locator('#rewind-confirm').isHidden(), true);
  await hasClass(page, cell(6), 'tent', true);
  await page.click('#check');
  await page.locator('#rewind-confirm').waitFor();
  await page.click('#rewind-yes');
  for (const i of [2, 3, 5]) await hasClass(page, cell(i), 'tent', true);
  for (const i of [6, 10, 11]) await hasClass(page, cell(i), 'tent', false);
  assert.equal(await page.textContent(`${cell(3)} .big`), '6');
  assert.match(await page.textContent('#work-msg'), /1行7列の 1）を入れる前まで/);
  // 戻した後も「1手戻す」で、さらに前へ戻れる
  await page.click('#undo');
  await hasClass(page, cell(5), 'tent', false);
  // 間違いがなければ聞かない
  await page.click('#check');
  assert.equal(await page.locator('#rewind-confirm').isHidden(), true);
  console.log('合格: 答え合わせで間違いがあれば、最初の間違いの前まで戻れる');
}

async function checkLive(page) {
  await start(page);
  const setLive = (sure, off) => page.evaluate(([a, b]) => {
    for (const [k, on] of [['sudoku-live-sure', a], ['sudoku-live-off', b]]) on ? localStorage.setItem(k, '1') : localStorage.removeItem(k);
  }, [sure, off]);
  const alertShown = () => page.locator('#live-alert').isVisible();
  const n = (i, d) => `${cell(i)} .cand[data-n="${d}"]`;
  // 設定がオフ（デフォルト）なら、間違えても出さない
  await press(page, n(2, 5), 2);
  await hasClass(page, cell(2), 'tent', true);
  assert.equal(await alertShown(), false, 'オフなのにアラートが出た');
  await page.click('#undo');
  await hasClass(page, cell(2), 'tent', false);
  // 確定候補の間違い（1行3列の正解は4）
  await setLive(true, true);
  await press(page, n(2, 5), 2);
  await page.locator('#live-alert').waitFor();
  assert.match(await page.textContent('#live-alert-msg'), /確定候補の間違い：1行3列の「5」/);
  await page.click('#live-undo');
  await hasClass(page, cell(2), 'tent', false);
  assert.equal(await alertShown(), false);
  // 正しい確定候補なら出さない
  await press(page, n(2, 4), 2);
  await hasClass(page, cell(2), 'tent', true);
  assert.equal(await alertShown(), false, '正しい確定候補でアラートが出た');
  // 正解の候補を消した（1行4列の正解は6）
  await press(page, n(3, 6), 3);
  await hasClass(page, n(3, 6), 'off', true);
  await page.locator('#live-alert').waitFor();
  assert.match(await page.textContent('#live-alert-msg'), /候補の消し間違い：1行4列の「6」/);
  await page.click('#live-ok');
  assert.equal(await alertShown(), false);
  // 消し間違いのチェックだけオフにすると、消し間違いでは出さず、確定候補の間違いでは出す
  await setLive(true, false);
  await press(page, n(5, 8), 3);
  await hasClass(page, n(5, 8), 'off', true);
  assert.equal(await alertShown(), false, 'オフにした消し間違いでアラートが出た');
  await press(page, n(6, 1), 2);
  await page.locator('#live-alert').waitFor();
  assert.doesNotMatch(await page.textContent('#live-alert-msg'), /消し間違い/);
  console.log('合格: 間違いのリアルタイムチェック（確定候補の間違い・候補の消し間違い）');
}

(async () => {
  // file: の保存領域はブラウザ依存。公開版と同じ HTTP オリジンで、実際の保存・再読み込みを試す。
  const html = readFileSync(path.join(__dirname, '..', 'index.html'));
  const server = createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  });
  try {
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    app = `http://127.0.0.1:${server.address().port}/`;
    const browser = await chromium.launch();
    try {
      for (const check of [checkReset, p => checkRestore(p, false), p => checkRestore(p, true),
        p => checkOverlap(p, 2, 22, true), p => checkOverlap(p, 22, 2, false), checkRewind, checkLive]) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
        await context.addInitScript(() => {
          localStorage.setItem('sudoku-tutorial-hide', '1');
          localStorage.setItem('sudoku-autoerase', '1');
        });
        try { await check(await context.newPage()); }
        finally { await context.close(); }
      }
    } finally { await browser.close(); }
  } finally { server.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
