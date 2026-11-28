  // ===== 07-assume-complete-share-replay.js：仮定モード・完成・完成形を保存・LINEなどで送る・再生 =====
  // （src/js/ の全ファイルで1つの (function () { … })(); になる。まとめ方は tools/build.py）
  // ===== 仮定モード =====
  const assumeBox = document.getElementById("assume-box"), assumeWarnEl = document.getElementById("assume-warn");
  function assumeWarn(t, err) { assumeWarnEl.textContent = t; assumeWarnEl.classList.toggle("err", !!err); }
  function startAssume(cell, cand) {
    if (assume || board.dataset.mode !== "solve" || !cand || !cand.classList.contains("cand")) return;
    flushTap();
    const cells = [...board.querySelectorAll(".cell")], i = cells.indexOf(cell);
    assume = { snap: snapshot(), undoLen: undoStack.length, base: 0, i, r: +cell.dataset.row, c: +cell.dataset.col, n: cand.dataset.n };
    runTap(cand, cell, 2);
    if (!cell.classList.contains("tent")) { assume = null; return; }
    assume.base = undoStack.length;
    for (const id of ["hint-menu", "view-menu", "snap-menu"]) document.getElementById(id).hidden = true;
    document.getElementById("assume-msg").textContent = `${assume.r + 1}行${assume.c + 1}列を「${assume.n}」と仮定しています`;
    assumeWarn("ここから入れた数字や候補の変化は紫で表示します。矛盾が出たら「仮定前に戻り、この数字を除外」を押してください。");
    assumeBox.hidden = false;
    assumeLock(true);
    markAssume();
  }
  // 仮定前と比べて変わったところに印を付け、矛盾があれば知らせる
  function markAssume() {
    board.classList.toggle("assuming", !!assume);
    board.querySelectorAll(".cell.as-root, .cell.as-t").forEach((c) => c.classList.remove("as-root", "as-t"));
    board.querySelectorAll(".cand.as-c").forEach((x) => x.classList.remove("as-c"));
    if (!assume) return;
    const cells = [...board.querySelectorAll(".cell")], now = snapshot();
    cells.forEach((c, i) => {
      const a = assume.snap[i], b = now[i];
      if (b.sure) { if (b.sure !== a.sure) c.classList.add(i === assume.i ? "as-root" : "as-t"); return; }
      if (b.value !== null && b.value) return;
      c.querySelectorAll(".cand").forEach((x) => {
        const n = x.dataset.n;
        if (a.pick.includes(n) !== b.pick.includes(n) || a.off.includes(n) !== b.off.includes(n) || (a.sure === n)) x.classList.add("as-c");
      });
    });
    const dup = cells.some((c) => c.classList.contains("conflict") || c.classList.contains("tent-bad"));
    const none = cells.find((c) => !c.dataset.value && !c.classList.contains("tent") && c.querySelectorAll(".cand.off").length === 9);
    // 行・列・ブロックの中に、ある数字を入れられる場所が1つもない
    const val = (o) => o.dataset.value || (o.classList.contains("tent") ? o.querySelector(".big").textContent : "");
    const sees = (a, b) => a.dataset.row === b.dataset.row || a.dataset.col === b.dataset.col
      || (Math.floor(a.dataset.row / 3) === Math.floor(b.dataset.row / 3) && Math.floor(a.dataset.col / 3) === Math.floor(b.dataset.col / 3));
    let gap = "";
    if (!dup && !none) {
      const units = [];
      for (let k = 0; k < 9; k++) {
        units.push([`${k + 1}行目`, cells.filter((o) => +o.dataset.row === k)]);
        units.push([`${k + 1}列目`, cells.filter((o) => +o.dataset.col === k)]);
        units.push([`${Math.floor(k / 3) * 3 + 1}〜${Math.floor(k / 3) * 3 + 3}行・${(k % 3) * 3 + 1}〜${(k % 3) * 3 + 3}列のブロック`, cells.filter((o) => Math.floor(o.dataset.row / 3) * 3 + Math.floor(o.dataset.col / 3) === k)]);
      }
      outer: for (const [name, us] of units) for (let n = 1; n <= 9; n++) {
        const d = String(n);
        if (us.some((o) => val(o) === d)) continue;
        if (us.some((o) => !val(o) && !o.querySelector(`.cand[data-n="${d}"]`).classList.contains("off") && !cells.some((x) => x !== o && val(x) === d && sees(x, o)))) continue;
        gap = `${name}に「${d}」を入れられる場所がありません`;
        break outer;
      }
    }
    if (dup || none || gap) {
      const why = dup ? "同じ行・列・ブロックに同じ数字があります" : none ? `${+none.dataset.row + 1}行${+none.dataset.col + 1}列に入る数字がありません` : gap;
      assumeWarn(`矛盾が見つかりました：${why}。仮定がまちがっているか、仮定のあとの入力にまちがいがあります。仮定のあとの入力に誤りがなければ、「仮定前に戻り、この数字を除外」を押してください。`, true);
    } else if (cells.every((c) => c.dataset.value || c.classList.contains("tent"))) {
      assumeWarn("すべてのマスが埋まりました。「仮定を採用する」を押すと完成になります。");
    } else if (assumeWarnEl.classList.contains("err")) {
      assumeWarn("ここから入れた数字や候補の変化は紫で表示します。矛盾が出たら「仮定前に戻り、この数字を除外」を押してください。");
    }
  }
  function endAssume(how) {
    if (!assume) return;
    flushTap();
    const a = assume;
    if (how !== "adopt") {
      restore(a.snap);
      undoStack.length = Math.min(undoStack.length, a.undoLen);
      if (how === "drop") {
        // 仮定した数字を、そのマスの候補から消す（「戻る」で消す前に戻せる）
        undoStack.push(snapshot());
        const x = board.querySelectorAll(".cell")[a.i].querySelector(`.cand[data-n="${a.n}"]`);
        x.classList.remove("pick", "bad");
        x.classList.add("off");
      }
      undoBtn.disabled = undoStack.length === 0;
    }
    assume = null;
    assumeBox.hidden = true;
    assumeLock(false);
    markConflicts();
    markAssume();
    if (typeof renderPad === "function") renderPad();
    workMsg.classList.remove("err");
    workMsg.textContent = how === "adopt" ? `${a.r + 1}行${a.c + 1}列の「${a.n}」の仮定を採用しました。`
      : how === "drop" ? `仮定前に戻り、${a.r + 1}行${a.c + 1}列の候補から「${a.n}」を消しました。（「1手戻す」で消す前に戻せます）`
      : "仮定前の盤に戻しました。";
    if (how === "adopt") checkComplete();
  }
  document.getElementById("as-adopt").addEventListener("click", () => endAssume("adopt"));
  document.getElementById("as-back").addEventListener("click", () => endAssume("back"));
  document.getElementById("as-drop").addEventListener("click", () => endAssume("drop"));
  // ホームなどへ移るときは、仮定前の盤のまま閉じる（自動保存も仮定前の盤で行う）
  function dropAssumeQuiet() {
    if (!assume) return;
    assume = null;
    assumeBox.hidden = true;
    assumeLock(false);
    markAssume();
  }
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z" && e.target.tagName !== "INPUT") {
      e.preventDefault();
      undo();
    }
  });

  // 完成: 全マスが大きな数字（問題の数字か確定候補）で埋まり、赤字が無ければタイマーを止めて知らせる
  const clearBox = document.getElementById("clear");
  const SOLVED_KEY = "sudoku-solved";
  let viewingSolved = false;
  function solvedRecord(givens) {
    try { return JSON.parse(localStorage.getItem(SOLVED_KEY) || "{}")[givens] || null; } catch (e) { return null; }
  }
  function checkComplete() {
    if (board.dataset.mode !== "solve" || assume) return;
    const cells = [...board.querySelectorAll(".cell")];
    if (!cells.every((c) => c.classList.contains("fixed") || c.classList.contains("tent"))) return;
    if (cells.some((c) => c.classList.contains("conflict") || c.classList.contains("tent-bad"))) return;
    flushTap();
    timerStop();
    board.dataset.mode = "complete";
    if (!viewingSolved) {
      clearAutoSave();
      // 完成した盤と解いた順番を残し、一覧の「完成を見る」からあとで開けるようにする
      try {
        const rec = progressObj();
        const all = JSON.parse(localStorage.getItem(SOLVED_KEY) || "{}");
        all[rec.givens] = rec;
        localStorage.setItem(SOLVED_KEY, JSON.stringify(all));
        // 回答中のファイルやGoogleドライブから開いた問題は一覧に無いので、一覧に加えて「完成を見る」を出せるようにする
        const list = loadAll();
        if (!list.some((q) => q.givens === rec.givens)) {
          let name = currentName || "完成した問題";
          for (let i = 2; list.some((q) => q.name === name); i++) name = `${currentName || "完成した問題"} (${i})`;
          list.push({ name, givens: rec.givens, saved: new Date().toISOString() });
          saveAll(list);
        }
      } catch (e) {}
    }
    selectCell(null);
    prompt.textContent = `完成：${currentName}（${timerEl.textContent}）`;
    note.textContent = "「リセット」で最初から解き直せます。";
    pause.hidden = true;
    hintBtn.hidden = true;
    document.getElementById("check").hidden = true;
    document.getElementById("hint-menu").hidden = true;
    viewBtn.hidden = true;
    document.getElementById("view-menu").hidden = true;
    undoBtn.hidden = true;
    saveProgress.hidden = true;
    snapOpen.hidden = true;
    closeSnapUI();
    confirmBox.hidden = true;
    document.getElementById("clear-time").textContent = `かかった時間 ${timerEl.textContent}`;
    document.getElementById("clear-hints").textContent = `使ったヒント ${hintsUsed}回・${hintPts}ポイント`;
    replayBtn.hidden = false;
    saveSolvedBtn.hidden = false; document.getElementById("share-solved").hidden = false;
    clearBox.hidden = false;
    document.getElementById("clear-replay").focus();
  }
  document.getElementById("clear-ok").addEventListener("click", () => { clearBox.hidden = true; });
  // 完成形を保存: 完成した盤・解いた順番・時間をファイル（チェックがあればGoogleドライブ）に保存する。開くと完成の画面になる
  const saveSolvedBtn = document.getElementById("save-solved");
  async function saveSolved() {
    clearBox.hidden = true;
    const obj = { ...progressObj(), solved: true };
    msgTarget = workMsg;
    try {
      await saveFile(`数独_${safeName(currentName)}_完成.json`, JSON.stringify(obj, null, 2), `完成形を保存しました（${fmt(obj.elapsed)}）`);
    } finally { msgTarget = null; }
  }
  saveSolvedBtn.addEventListener("click", saveSolved);
  document.getElementById("clear-save").addEventListener("click", saveSolved);
  // 問題図を送る: 最初の数字だけの盤の画像と、かかった時間・81桁の盤面データの文を、共有メニュー（スマホ）かコピー（PC）で渡す
  const APP_URL = "https://takusaka-arch.github.io/sudoku/";
  const shareBox = document.getElementById("share-box");
  let shareData = null;
  function jtime(ms) {
    const t = Math.floor(ms / 1000), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, sec = t % 60;
    return (h ? h + "時間" : "") + (h || m ? m + "分" : "") + sec + "秒";
  }
  function makeShare() {
    const o = progressObj(), g = o.givens, time = jtime(o.elapsed);
    // 完成したときは時間とヒント数、まだのときは「解いてみてください」を載せる
    const done = board.dataset.mode === "complete", std = targetText();
    const W = 720, P = 30, B = W - P * 2, cs = B / 9, top = 86;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = top + B + 214 + (std ? 40 : 0);
    const x = cv.getContext("2d");
    const sans = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", "Meiryo", sans-serif';
    x.fillStyle = "#fff"; x.fillRect(0, 0, W, cv.height);
    x.fillStyle = "#1c2433"; x.textAlign = "center"; x.textBaseline = "middle";
    x.font = "700 32px " + sans;
    x.fillText(`数独「${currentName || "問題"}」`, W / 2, 46, B);
    x.font = "700 46px " + sans;
    for (let i = 0; i < 81; i++) {
      const d = g[i];
      if (d !== "0") x.fillText(d, P + (i % 9 + 0.5) * cs, top + (Math.floor(i / 9) + 0.5) * cs + 2);
    }
    for (let k = 0; k <= 9; k++) {
      x.strokeStyle = "#1c2433"; x.lineWidth = k % 3 ? 1 : 3.5;
      x.beginPath(); x.moveTo(P + k * cs, top); x.lineTo(P + k * cs, top + B); x.stroke();
      x.beginPath(); x.moveTo(P, top + k * cs); x.lineTo(P + B, top + k * cs); x.stroke();
    }
    let y = top + B + 44;
    x.font = "700 30px " + sans;
    x.fillText(done ? `かかった時間 ${time}・ヒント ${hintsUsed}回` : "この問題を解いてみてください！", W / 2, y, B);
    if (std) { y += 42; x.font = "500 25px " + sans; x.fillStyle = "#2f6fb5"; x.fillText(`標準回答時間 ${std}`, W / 2, y, B); x.fillStyle = "#1c2433"; }
    x.font = '500 21px "IBM Plex Mono", ui-monospace, Menlo, Consolas, monospace';
    x.fillStyle = "#4a5568";
    for (let r = 0; r < 3; r++) x.fillText(g.slice(r * 27, r * 27 + 27), W / 2, y + 48 + r * 30, B);
    x.font = "500 18px " + sans; x.fillStyle = "#7a869a";
    x.fillText(`数独支援アプリ  ${APP_URL}`, W / 2, cv.height - 24, B);
    const url = cv.toDataURL("image/png"), bin = atob(url.split(",")[1]), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    const blob = new Blob([u8], { type: "image/png" });
    const text = `${done ? `数独「${currentName || "問題"}」を ${time} で解きました！（ヒント${hintsUsed}回）` : `数独「${currentName || "問題"}」の問題です。解いてみてください！`}${std ? `\n標準回答時間：${std}` : ""}\n問題（81桁の盤面データ）：\n${g}\n数独支援アプリで開く：\n${shareUrl(g)}`;
    shareData = { url, blob, text, file: new File([blob], `数独_${safeName(currentName || "問題")}.png`, { type: "image/png" }) };
    return shareData;
  }
  // 押すとアプリでこの問題が開くURL（LINEの中ではなく普段のブラウザで開くよう openExternalBrowser を付ける）
  const shareUrl = (g) => `${APP_URL}?p=${g}&n=${encodeURIComponent(currentName || "問題")}&openExternalBrowser=1`;
  const canShareFile = (d) => { try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [d.file], text: d.text })); } catch (e) { return false; } };
  async function nativeShare(d) {
    try { await navigator.share({ files: [d.file], text: d.text }); return true; }
    catch (e) { return e && e.name === "AbortError"; }
  }
  function openShareBox(d) {
    document.getElementById("share-img").src = d.url;
    document.getElementById("share-text").value = d.text;
    document.getElementById("share-native").hidden = !canShareFile(d);
    shareBox.hidden = false;
    document.getElementById("share-img-copy").focus({ preventScroll: true });
  }
  async function shareSolved() {
    clearBox.hidden = true;
    const d = makeShare();
    // スマホは共有メニューからLINEを選ぶ。PCや共有メニューが使えないときはコピー用の画面を出す
    if (matchMedia("(pointer: coarse)").matches && canShareFile(d) && await nativeShare(d)) return;
    openShareBox(d);
  }
  document.getElementById("share-solved").addEventListener("click", shareSolved);
  document.getElementById("clear-share").addEventListener("click", shareSolved);
  document.getElementById("exp-share").addEventListener("click", () => { expBox.hidden = true; shareSolved(); });
  const shareMsg = document.getElementById("share-msg");
  const closeShare = () => { shareBox.hidden = true; };
  document.getElementById("share-cancel").addEventListener("click", closeShare);
  shareBox.addEventListener("click", (e) => { if (e.target === shareBox) closeShare(); });
  shareBox.addEventListener("keydown", (e) => { if (e.key === "Escape") closeShare(); });
  document.getElementById("share-native").addEventListener("click", () => { if (shareData) nativeShare(shareData); });
  document.getElementById("share-img-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.write([new ClipboardItem({ "image/png": shareData.blob })]); shareMsg.textContent = "画像をコピーしました。LINEのトークに貼り付けてください。"; }
    catch (e) { shareMsg.textContent = "画像をコピーできませんでした。「画像を保存」してから送ってください。"; }
  });
  document.getElementById("share-text-copy").addEventListener("click", async () => {
    const ta = document.getElementById("share-text");
    try { await navigator.clipboard.writeText(ta.value); shareMsg.textContent = "文をコピーしました。"; }
    catch (e) { ta.focus(); ta.select(); try { document.execCommand("copy"); shareMsg.textContent = "文をコピーしました。"; } catch (e2) { shareMsg.textContent = "コピーできませんでした。文字を選んでコピーしてください。"; } }
  });
  document.getElementById("share-img-save").addEventListener("click", () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(shareData.blob); a.download = shareData.file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });
  // ===== 再生 =====
  // 確定候補を、確定した順に1マスずつ出していく。「候補も表示」では、問題の数字とそれまでに入れた数字から
  // 行・列・ブロックで消える候補を消した盤を見せ、「候補が1つだけ」「この行で入るのはここだけ」などの理由も出す
  // （候補はその人が消した印ではなく、数字から計算したもの。ほかの解き方で決めたマスは「ほかの解き方」と出す）
  const replayBtn = document.getElementById("replay");
  const replayMenu = document.getElementById("replay-menu");
  const RP_CAND_KEY = "sudoku-replay-cand";
  let replayTimer = null;
  let replayFrom = "", replayPrompt = "";
  const RP_PEERS = [...Array(81).keys()].map((i) => {
    const r = Math.floor(i / 9), c = i % 9, b = Math.floor(r / 3) * 3 + Math.floor(c / 3), s = new Set();
    for (let k = 0; k < 9; k++) { s.add(r * 9 + k); s.add(k * 9 + c); s.add((Math.floor(b / 3) * 3 + Math.floor(k / 3)) * 9 + (b % 3) * 3 + (k % 3)); }
    s.delete(i);
    return [...s];
  });
  const rpUnit = (u, n) => [...Array(9).keys()].map((k) => (u === 0 ? n * 9 + k : u === 1 ? k * 9 + n : (Math.floor(n / 3) * 3 + Math.floor(k / 3)) * 9 + (n % 3) * 3 + (k % 3)));
  const rpUnitName = (u, n) => (u === 0 ? `${n + 1}行目` : u === 1 ? `${n + 1}列目` : `${BOX_NAMES[n]}のブロック`);
  // マスを 行×9+列 の順に並べる（盤の DOM はブロックごとの順なので）
  const rpCells = () => { const a = []; board.querySelectorAll(".cell").forEach((c) => { a[c.dataset.row * 9 + +c.dataset.col] = c; }); return a; };
  const rpCount = (m) => { let n = 0; for (let d = 1; d <= 9; d++) if (m & (1 << d)) n++; return n; };
  // 再生する手と、1手ごとの盤・候補・理由をまとめて作る
  function replayData() {
    const cells = rpCells();
    const steps = cells.map((c, i) => ({ i, o: sureOrder[i] })).filter((x) => x.o && cells[x.i].classList.contains("tent")).sort((a, b) => a.o.seq - b.o.seq).map((x) => ({ i: x.i, d: +x.o.d }));
    const inSteps = new Set(steps.map((s) => s.i));
    // 問題の数字（順番の記録がない確定候補も、最初から入っていたものとして扱う）
    const v0 = cells.map((c, i) => (c.classList.contains("fixed") && c.dataset.value ? +c.dataset.value : !inSteps.has(i) && c.classList.contains("tent") ? +c.querySelector(".big").textContent || 0 : 0));
    const given = cells.map((c) => c.classList.contains("given"));
    const v = v0.slice();
    const candOf = () => v.map((x, i) => {
      if (x) return 0;
      let m = 0x3fe;
      for (const j of RP_PEERS[i]) if (v[j]) m &= ~(1 << v[j]);
      return m;
    });
    const start = { v: v0.slice(), cand: candOf() };
    const frames = steps.map((s) => {
      const cand = candOf(), r = Math.floor(s.i / 9), c = s.i % 9, at = `${r + 1}行${c + 1}列`;
      let unit = null, text;
      if (!(cand[s.i] & (1 << s.d))) text = `${at}に「${s.d}」を入れました（同じ行・列・ブロックに「${s.d}」がすでにあります）`;
      else if (rpCount(cand[s.i]) === 1) text = `${at}：入る数字が「${s.d}」だけになったので「${s.d}」に決まります`;
      else {
        for (const [u, n] of [[2, Math.floor(r / 3) * 3 + Math.floor(c / 3)], [0, r], [1, c]]) {
          const cs = rpUnit(u, n);
          if (cs.filter((j) => cand[j] & (1 << s.d)).length === 1) { unit = cs; text = `${at}：${rpUnitName(u, n)}で「${s.d}」が入るのはここだけなので「${s.d}」に決まります`; break; }
        }
        if (!unit) text = `${at}：ほかの解き方で「${s.d}」に決まりました（候補は ${[1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => cand[s.i] & (1 << d)).join("・")}）`;
      }
      const gone = RP_PEERS[s.i].filter((j) => cand[j] & (1 << s.d));
      const f = { i: s.i, d: s.d, v: v.slice(), cand, unit, gone, text };
      v[s.i] = s.d;
      return f;
    });
    return { steps, frames, given, start, end: { v: v.slice(), cand: candOf() } };
  }
  // 盤に1コマを出す。phase: "look" = 入れる前（理由のマスを強調）, "put" = 入れた直後（消える候補を赤で示す）
  function showRpFrame(rd, k, phase) {
    const cells = rpCells();
    const f = rd.frames[k] || null, st = k < 0 ? rd.start : f || rd.end;
    const v = phase === "put" && f ? f.v.map((x, i) => (i === f.i ? f.d : x)) : st.v;
    board.querySelectorAll(".rp-now, .rp-unit, .rp-one, .rp-gone, .rp-out").forEach((x) => x.classList.remove("rp-now", "rp-unit", "rp-one", "rp-gone", "rp-out"));
    cells.forEach((c, i) => {
      if (rd.given[i]) return;
      c.classList.toggle("rp-cc", !v[i]);
      c.classList.remove("rp-wait");
      if (v[i] && c.classList.contains("tent")) c.querySelector(".big").textContent = v[i];
      if (!v[i]) c.querySelectorAll(".cand").forEach((x) => {
        const d = +x.dataset.n;
        const on = st.cand[i] & (1 << d);
        const goneNow = phase === "put" && f && d === f.d && f.gone.includes(i);
        x.classList.toggle("rp-out", !on);
        x.classList.toggle("rp-gone", !!goneNow);
      });
    });
    if (!f) return;
    cells[f.i].classList.add("rp-now");
    if (phase === "look") {
      (f.unit || []).forEach((j) => { if (j !== f.i) cells[j].classList.add("rp-unit"); });
      cells[f.i].querySelector(`.cand[data-n="${f.d}"]`)?.classList.add("rp-one");
    }
  }
  function closeReplayMenu() {
    replayMenu.hidden = true;
    replayBtn.setAttribute("aria-expanded", "false");
  }
  // ===== 再生の操作（ver.278）: 速さ・一時停止・1コマ戻る／進む・位置のつまみ =====
  // 再生の位置 t だけを覚えておき、盤はいつも t から作り直す（戻っても候補の消え方と理由が同じに出る）。
  // 数字だけ: t = 0〜n（t 手目まで出す）。候補も表示: t = 0 は最初の盤、2k+1 = k+1手目を入れる前、2k+2 = 入れた後、2n+1 = 最後
  const rpCtl = document.getElementById("rp-ctl"), rpPrev = document.getElementById("rp-prev"), rpPlay = document.getElementById("rp-play"), rpNext = document.getElementById("rp-next");
  const rpPos = document.getElementById("rp-pos"), rpSpeedBox = document.getElementById("rp-speed");
  const RP_SPEED_KEY = "sudoku-replay-speed";
  const RP_SPEEDS = { slow: 1.7, mid: 1, fast: 0.5 }; // 待ち時間にかける数
  let rp = null; // { rd, withCand, cells, t, max, playing }
  let rpSpeed = "mid";
  try { const sv = localStorage.getItem(RP_SPEED_KEY); if (sv === "vfast") rpSpeed = "fast"; else if (sv in RP_SPEEDS) rpSpeed = sv; } catch (e) {} // 「とてもはやい」はなくした（ver.279）
  const rpSpeedBtns = [...rpSpeedBox.querySelectorAll("button")];
  const rpShowSpeed = () => rpSpeedBtns.forEach((b) => b.setAttribute("aria-pressed", b.dataset.sp === rpSpeed ? "true" : "false"));
  rpShowSpeed();
  // 今の位置を見せる時間（ミリ秒）
  function rpDur(t) {
    const base = !rp.withCand ? 800 : t === 0 ? 1200 : t % 2 ? 1300 : 900;
    return base * RP_SPEEDS[rpSpeed];
  }
  function rpRender() {
    const { rd, withCand, cells, t, max } = rp, n = rd.steps.length;
    const endText = rd.end.v.every((x) => x) ? "完成です" : "ここまでです";
    if (!withCand) {
      rd.steps.forEach((s, k) => { cells[s.i].classList.toggle("rp-wait", k >= t); cells[s.i].classList.toggle("rp-now", k === t - 1); });
      prompt.textContent = `再生中：${t} / ${n}` + (t === max ? `　${endText}` : "");
    } else if (t === 0) {
      showRpFrame(rd, -1, "look");
      prompt.textContent = `再生中：0 / ${n}　問題の数字で消える候補を消した盤です`;
    } else if (t === max) {
      showRpFrame(rd, n, "look");
      prompt.textContent = `再生中：${n} / ${n}　${endText}`;
    } else {
      const k = (t - 1) >> 1;
      showRpFrame(rd, k, (t - 1) % 2 ? "put" : "look");
      // 理由は盤のすぐ下の表示に出す（スマホでもスクロールせずに読めるように）
      prompt.textContent = `再生中：${k + 1} / ${n}　${rd.frames[k].text}`;
    }
    rpPos.max = max;
    rpPos.value = t;
    rpPrev.disabled = t === 0;
    rpNext.disabled = t === max;
    rpPlay.textContent = rp.playing ? "⏸ 一時停止" : t === max ? "▶ 最初から" : "▶ 再生";
  }
  function rpSchedule() {
    clearTimeout(replayTimer);
    replayTimer = rp && rp.playing ? setTimeout(rpTick, rpDur(rp.t)) : null;
  }
  function rpTick() {
    if (!rp) return;
    if (board.dataset.mode !== "replay") return stopReplay();
    if (rp.t < rp.max) rp.t++;
    if (rp.t >= rp.max) rp.playing = false;
    rpRender();
    rpSchedule();
  }
  // 1コマ戻る・進む、つまみで動かす（動いていたら一時停止する）
  function rpGo(t) {
    if (!rp) return;
    rp.playing = false;
    rp.t = Math.max(0, Math.min(rp.max, t));
    rpRender();
    rpSchedule();
  }
  function rpToggle() {
    if (!rp) return;
    if (rp.playing) rp.playing = false;
    else { if (rp.t >= rp.max) rp.t = 0; rp.playing = true; }
    rpRender();
    rpSchedule();
  }
  rpPrev.addEventListener("click", () => rp && rpGo(rp.t - 1));
  rpNext.addEventListener("click", () => rp && rpGo(rp.t + 1));
  rpPlay.addEventListener("click", rpToggle);
  rpPos.addEventListener("input", () => rpGo(+rpPos.value));
  rpSpeedBtns.forEach((b) => b.addEventListener("click", () => {
    rpSpeed = b.dataset.sp;
    try { localStorage.setItem(RP_SPEED_KEY, rpSpeed); } catch (e) {}
    rpShowSpeed();
    rpSchedule(); // 待っている途中なら、新しい速さで待ち直す
  }));
  // パソコンのキー: ← 1コマ戻る / → 1コマ進む / スペース 一時停止・再生
  document.addEventListener("keydown", (e) => {
    if (!rp || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.closest && e.target.closest("input, select, textarea")) return;
    if (!rpv.hidden) return;
    if (e.key === "ArrowLeft") { e.preventDefault(); rpGo(rp.t - 1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); rpGo(rp.t + 1); }
    else if (e.key === " " && !(e.target.closest && e.target.closest("button"))) { e.preventDefault(); rpToggle(); }
  });
  function stopReplay() {
    clearTimeout(replayTimer);
    replayTimer = null;
    rp = null;
    rpCtl.hidden = true;
    closeReplayMenu();
    board.querySelectorAll(".cell.rp-wait, .cell.rp-now, .cell.rp-cc, .cell.rp-unit").forEach((c) => c.classList.remove("rp-wait", "rp-now", "rp-cc", "rp-unit"));
    board.querySelectorAll(".rp-one, .rp-gone, .rp-out").forEach((x) => x.classList.remove("rp-one", "rp-gone", "rp-out"));
    board.removeAttribute("data-rp-cand");
    replayBtn.textContent = "再生 ▾";
    if (board.dataset.mode === "replay") {
      board.querySelectorAll(".cell.tent").forEach((c) => { c.querySelector(".big").textContent = c.querySelector(".cand.sure")?.dataset.n || ""; });
      board.dataset.mode = replayFrom;
      if (replayFrom === "paused") replayBtn.disabled = true;
      prompt.textContent = replayPrompt;
      renderPad();
    }
  }
  // 再生の前に、解いている途中なら一時停止にする（終わったら一時停止のまま戻る）。再生できないときは null
  function replayPrep() {
    stopReplay();
    clearBox.hidden = true;
    if (board.dataset.mode === "solve") pause.click();
    if (!["paused", "complete"].includes(board.dataset.mode)) return null;
    const rd = replayData();
    if (!rd.steps.length) { workMsg.textContent = "まだ確定候補がないので、再生するものがありません。"; return null; }
    return rd;
  }
  function startReplay(withCand) {
    if (typeof withCand !== "boolean") { try { withCand = localStorage.getItem(RP_CAND_KEY) !== "0"; } catch (e) { withCand = true; } }
    try { localStorage.setItem(RP_CAND_KEY, withCand ? "1" : "0"); } catch (e) {}
    const rd = replayPrep();
    if (!rd) return;
    const n = rd.steps.length;
    replayFrom = board.dataset.mode;
    replayPrompt = prompt.textContent;
    selectCell(null);
    board.dataset.mode = "replay";
    renderPad();
    replayBtn.textContent = "再生を終わる";
    replayBtn.disabled = false; // 一時停止中は再生ボタンが押せないので、再生中だけ押せるようにする
    board.toggleAttribute("data-rp-cand", withCand);
    rp = { rd, withCand, cells: rpCells(), t: 0, max: withCand ? 2 * n + 1 : n, playing: true };
    rpCtl.hidden = false;
    rpRender();
    rpSchedule();
  }
  // 再生ボタン: 再生中なら止める。止まっているときは メニュー（数字だけ・候補も表示・動画に保存）
  const replayKinds = [
    { key: "num", label: "数字だけ再生する", desc: "確定候補を入れた順に、大きな数字だけを出していきます" },
    { key: "cand", label: "候補も表示して再生する", desc: "候補が減って数字が決まる様子を、理由といっしょに見せます" },
    { key: "video", label: "再生を動画に保存する", desc: "再生の様子を動画ファイルにします（LINEなどで送れます）" },
  ];
  replayKinds.forEach((k) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "menuitem");
    b.innerHTML = `<span class="hm-check">${k.key === "video" ? "🎬" : "▶"}</span><span class="hm-label"></span><span class="hm-desc"></span>`;
    b.querySelector(".hm-label").textContent = k.label;
    b.querySelector(".hm-desc").textContent = k.desc;
    b.addEventListener("click", () => {
      closeReplayMenu();
      if (k.key === "video") openVideo();
      else startReplay(k.key === "cand");
    });
    replayMenu.appendChild(b);
  });
  replayBtn.addEventListener("click", () => {
    if (rp) return stopReplay();
    if (!replayMenu.hidden) return closeReplayMenu();
    for (const id of ["hint-menu", "view-menu", "snap-menu"]) document.getElementById(id).hidden = true;
    replayMenu.hidden = false;
    replayBtn.setAttribute("aria-expanded", "true");
    replayMenu.querySelector("button").focus({ preventScroll: true });
    replayMenu.scrollIntoView({ block: "nearest", behavior: "smooth" });
  });
  document.addEventListener("click", (e) => {
    if (!replayMenu.hidden && !replayMenu.contains(e.target) && !replayBtn.contains(e.target)) closeReplayMenu();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !replayMenu.hidden) { closeReplayMenu(); replayBtn.focus(); }
  });
  document.getElementById("clear-replay").addEventListener("click", () => startReplay());

  // ===== 再生を動画に保存 =====
  // 盤を canvas に描きながら MediaRecorder で録る（実際の時間で録るので、動画の長さだけ時間がかかる）。
  // mp4 が作れるブラウザ（Safari・新しい Chrome / Edge）は mp4、それ以外は webm
  const rpv = document.getElementById("rpv"), rpvCv = document.getElementById("rpv-canvas"), rpvMsg = document.getElementById("rpv-msg");
  const rpvCand = document.getElementById("rpv-cand"), rpvSpeed = document.getElementById("rpv-speed"), rpvLen = document.getElementById("rpv-len");
  const rpvStart = document.getElementById("rpv-start"), rpvSave = document.getElementById("rpv-save"), rpvShare = document.getElementById("rpv-share");
  const RPV_SPEED = { slow: [1.8, 1.1, 1.0], mid: [1.0, 0.6, 0.6], fast: [0.5, 0.3, 0.3] }; // [入れる前, 入れた後, 数字だけの1手] 秒
  let rpvData = null, rpvRec = null, rpvDraw = null, rpvFile = null;
  const rpvMime = () => {
    if (!window.MediaRecorder || !rpvCv.captureStream) return "";
    return ["video/mp4;codecs=avc1.42E01E", "video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"].find((m) => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } }) || "";
  };
  // 動画の時間割: [{ t0, t1, k, phase }]（k = -1 は最初の問題、k = n は最後）
  function rpvPlan() {
    const n = rpvData.steps.length, sp = RPV_SPEED[rpvSpeed.value] || RPV_SPEED.mid, list = [];
    let t = 0;
    const add = (dur, k, phase) => { list.push({ t0: t, t1: t + dur, k, phase }); t += dur; };
    add(1.8, -1, "start");
    for (let k = 0; k < n; k++) {
      if (rpvCand.checked) { add(sp[0], k, "look"); add(sp[1], k, "put"); }
      else add(sp[2], k, "put");
    }
    add(3, n, "end");
    return { list, total: t };
  }
  const rpvFmt = (s) => { s = Math.ceil(s); return (s >= 60 ? Math.floor(s / 60) + "分" : "") + (s % 60) + "秒"; };
  function rpvUpdateLen() {
    if (!rpvData) return;
    rpvLen.textContent = `動画の長さ：約${rpvFmt(rpvPlan().total)}（作るのにも同じだけ時間がかかります）`;
    rpvPaint(-1, "start");
  }
  // 1コマを canvas に描く（動画はいつも明るい色で描く）
  function rpvPaint(k, phase) {
    const x = rpvCv.getContext("2d"), W = rpvCv.width, H = rpvCv.height, P = 24, B = W - P * 2, cs = B / 9, top = 72;
    const sans = '"Hiragino Sans", "Noto Sans JP", "Yu Gothic", "Meiryo", sans-serif';
    const rd = rpvData, n = rd.steps.length, withCand = rpvCand.checked;
    const f = k >= 0 && k < n ? rd.frames[k] : null;
    const st = k < 0 ? rd.start : f || rd.end;
    const v = f && phase === "put" ? f.v.map((y, i) => (i === f.i ? f.d : y)) : st.v;
    x.fillStyle = "#fdfdfb"; x.fillRect(0, 0, W, H);
    x.textAlign = "center"; x.textBaseline = "middle";
    x.fillStyle = "#1d2427"; x.font = "700 30px " + sans;
    x.fillText(`数独「${currentName || "問題"}」`, W / 2, 40, B);
    for (let i = 0; i < 81; i++) {
      const cx = P + (i % 9) * cs, cy = top + Math.floor(i / 9) * cs;
      let bg = rd.given[i] ? "#eceee9" : "#fdfdfb";
      if (f && phase === "look" && f.unit && f.unit.includes(i)) bg = "#fff6d6";
      if (f && i === f.i) bg = "#ffd75e";
      x.fillStyle = bg; x.fillRect(cx, cy, cs, cs);
      if (v[i]) {
        x.font = (rd.given[i] ? "700 " : "700 ") + Math.round(cs * 0.62) + "px " + sans;
        x.fillStyle = rd.given[i] ? "#1d2427" : "#2f5fa8";
        x.fillText(String(v[i]), cx + cs / 2, cy + cs / 2 + 2);
      } else if (withCand) {
        const sub = cs / 3;
        for (let d = 1; d <= 9; d++) {
          if (!(st.cand[i] & (1 << d))) continue;
          const sx = cx + ((d - 1) % 3 + 0.5) * sub, sy = cy + (Math.floor((d - 1) / 3) + 0.5) * sub;
          const gone = f && phase === "put" && d === f.d && f.gone.includes(i), one = f && phase === "look" && i === f.i && d === f.d;
          if (one) { x.fillStyle = "#e3ebf7"; x.fillRect(sx - sub / 2 + 1, sy - sub / 2 + 1, sub - 2, sub - 2); }
          x.font = (gone || one ? "700 " : "500 ") + Math.round(sub * 0.72) + "px " + sans;
          x.fillStyle = gone ? "#c62828" : one ? "#2f5fa8" : "#6f7b80";
          x.fillText(String(d), sx, sy + 1);
          if (gone) { x.strokeStyle = "#c62828"; x.lineWidth = 2.5; x.beginPath(); x.moveTo(sx - sub * 0.32, sy + sub * 0.32); x.lineTo(sx + sub * 0.32, sy - sub * 0.32); x.stroke(); }
        }
      }
    }
    for (let q = 0; q <= 9; q++) {
      if (q % 3) { x.strokeStyle = "#b9c1c4"; x.lineWidth = 1; } else { x.strokeStyle = "#1d2427"; x.lineWidth = 3.5; }
      x.beginPath(); x.moveTo(P + q * cs, top); x.lineTo(P + q * cs, top + B); x.stroke();
      x.beginPath(); x.moveTo(P, top + q * cs); x.lineTo(P + B, top + q * cs); x.stroke();
    }
    // 下の説明: 何手目か・理由（2行まで折り返す）
    const y0 = top + B + 34;
    x.fillStyle = "#1d2427"; x.font = "700 26px " + sans;
    x.fillText(k < 0 ? "問題" : k >= n ? (rd.end.v.every((y) => y) ? "完成！" : "ここまで") : `${k + 1} / ${n} 手目`, W / 2, y0, B);
    const text = k < 0 ? (withCand ? "問題の数字で消える候補を消した盤です" : "") : f ? (withCand ? f.text : `${Math.floor(f.i / 9) + 1}行${f.i % 9 + 1}列に「${f.d}」`) : "";
    x.font = "500 22px " + sans; x.fillStyle = "#3b4548";
    const lines = [];
    let cur = "";
    for (const ch of text) { if (x.measureText(cur + ch).width > B - 10) { lines.push(cur); cur = ch; } else cur += ch; }
    if (cur) lines.push(cur);
    lines.slice(0, 3).forEach((ln, j) => x.fillText(ln, W / 2, y0 + 38 + j * 30, B));
    x.font = "500 16px " + sans; x.fillStyle = "#7a869a";
    x.fillText("数独支援アプリ", W / 2, H - 18, B);
  }
  function rpvReset() {
    rpvStart.hidden = false; rpvStart.disabled = false; rpvStart.textContent = "動画を作る";
    rpvSave.hidden = true; rpvShare.hidden = true;
    rpvCand.disabled = false; rpvSpeed.disabled = false;
  }
  function openVideo() {
    const rd = replayPrep();
    if (!rd) return;
    rpvData = rd; rpvFile = null;
    try { rpvCand.checked = localStorage.getItem(RP_CAND_KEY) !== "0"; } catch (e) {}
    rpvReset();
    const mime = rpvMime();
    rpvMsg.classList.toggle("err", !mime);
    rpvMsg.textContent = mime ? "" : "このブラウザでは動画を作れません。新しい Chrome・Edge・Safari で開いてください。";
    rpvStart.disabled = !mime;
    rpv.hidden = false;
    rpvUpdateLen();
    rpvStart.focus({ preventScroll: true });
  }
  function rpvAbort() {
    clearInterval(rpvDraw); rpvDraw = null;
    if (rpvRec) { const r = rpvRec; rpvRec = null; r.ondataavailable = null; r.onstop = null; try { r.stop(); } catch (e) {} try { r.stream.getTracks().forEach((t) => t.stop()); } catch (e) {} }
  }
  rpvCand.addEventListener("change", () => { try { localStorage.setItem(RP_CAND_KEY, rpvCand.checked ? "1" : "0"); } catch (e) {} rpvUpdateLen(); });
  rpvSpeed.addEventListener("change", rpvUpdateLen);
  rpvStart.addEventListener("click", () => {
    if (rpvRec) { rpvAbort(); rpvReset(); rpvMsg.textContent = "動画づくりを止めました。"; rpvUpdateLen(); return; }
    const mime = rpvMime();
    if (!mime || !rpvData) return;
    const plan = rpvPlan(), chunks = [];
    let rec;
    try {
      const stream = rpvCv.captureStream(30);
      rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 2500000 });
    } catch (e) { rpvMsg.classList.add("err"); rpvMsg.textContent = "このブラウザでは動画を作れませんでした。"; return; }
    rpvRec = rec;
    rpvFile = null;
    rpvSave.hidden = true; rpvShare.hidden = true;
    rpvCand.disabled = true; rpvSpeed.disabled = true;
    rpvStart.textContent = "やめる";
    rpvMsg.classList.remove("err");
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => {
      rpvRec = null;
      try { rec.stream.getTracks().forEach((t) => t.stop()); } catch (e) {}
      const type = mime.split(";")[0], ext = type === "video/mp4" ? "mp4" : "webm";
      const blob = new Blob(chunks, { type });
      rpvFile = new File([blob], `数独_${safeName(currentName || "問題")}_再生.${ext}`, { type });
      rpvReset();
      rpvStart.textContent = "もう一度作る";
      rpvSave.hidden = false;
      let canShare = false;
      try { canShare = !!(navigator.share && navigator.canShare && navigator.canShare({ files: [rpvFile] })); } catch (e) {}
      rpvShare.hidden = !canShare;
      rpvMsg.textContent = `動画ができました（${rpvFmt(plan.total)}・${(blob.size / 1048576).toFixed(1)}MB）。` + (canShare ? "「送る・写真に保存」から LINE で送ったり、写真に保存したりできます。" : "");
    };
    rpvPaint(-1, "start");
    const t0 = performance.now();
    let last = -1;
    rec.start(1000);
    rpvDraw = setInterval(() => {
      const t = (performance.now() - t0) / 1000;
      if (t >= plan.total) { clearInterval(rpvDraw); rpvDraw = null; rpvPaint(rpvData.steps.length, "end"); setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, 150); return; }
      const idx = plan.list.findIndex((p) => t < p.t1), p = plan.list[idx];
      rpvPaint(p.k, p.phase);
      if (idx !== last) { last = idx; rpvMsg.textContent = `動画を作っています… ${Math.min(Math.max(p.k + 1, 0), rpvData.steps.length)} / ${rpvData.steps.length}（終わるまでこの画面を開いたままにしてください）`; }
    }, 1000 / 30);
  });
  rpvSave.addEventListener("click", () => {
    if (!rpvFile) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(rpvFile); a.download = rpvFile.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  });
  rpvShare.addEventListener("click", async () => {
    if (!rpvFile) return;
    try { await navigator.share({ files: [rpvFile] }); } catch (e) { if (!e || e.name !== "AbortError") rpvMsg.textContent = "送れませんでした。「保存する」でファイルにしてください。"; }
  });
  document.getElementById("rpv-close").addEventListener("click", () => { rpvAbort(); rpv.hidden = true; rpvData = null; rpvFile = null; replayBtn.focus({ preventScroll: true }); });
  document.getElementById("clear-video").addEventListener("click", openVideo);
