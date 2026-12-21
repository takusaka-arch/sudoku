  // ===== 06-hint-single-undo.js：ヒント（シングル・次に注目するマス）・候補の復活・1手戻す =====
  // （src/js/ の全ファイルで1つの (function () { … })(); になる。まとめ方は tools/build.py）
  // ヒント: 入れられる数字が1つだけのマス、または行・列・ブロックで1か所にしか入らない数字を、1つだけ薄い赤で示す
  // どちらも無ければ、2つの数字が同じ2マスにしか入らないペアを紫で示す
  // 入れられる = 問題の数字・確定候補で埋まっておらず、消しておらず、同じ行・列・ブロックにその数字が確定していない
  // 戻る: 操作の前の盤の状態を積んでおき、押すたびに1つ前に戻す（Ctrl+Z / ⌘Z でも可）
  const undoBtn = document.getElementById("undo");
  let undoStack = [];
  function snapshot() {
    return [...board.querySelectorAll(".cell")].map((c) => ({
      value: c.classList.contains("given") ? null : c.dataset.value || "",
      pick: [...c.querySelectorAll(".cand.pick")].map((x) => x.dataset.n).join(""),
      sure: c.querySelector(".cand.sure")?.dataset.n || "",
      off: [...c.querySelectorAll(".cand.off")].map((x) => x.dataset.n).join(""),
      autoErased: c._auto?.length ? c._auto : undefined,
    }));
  }
  function restore(snap) {
    dismissAutoRestore();
    [...board.querySelectorAll(".cell")].forEach((c, i) => {
      const st = snap[i];
      c.querySelectorAll(".cand").forEach((x) => {
        x.classList.toggle("pick", st.pick.includes(x.dataset.n));
        x.classList.toggle("off", st.off.includes(x.dataset.n));
        x.classList.toggle("sure", st.sure === x.dataset.n);
        x.classList.remove("bad");
      });
      c._auto = st.sure ? readAutoErased(c, st.autoErased) : undefined;
      const big = c.querySelector(".big");
      if (st.value !== null) {
        c.classList.toggle("fixed", !!st.value);
        if (st.value) { c.dataset.value = st.value; big.textContent = st.value; }
        else delete c.dataset.value;
      }
      if (!c.classList.contains("fixed")) {
        c.classList.toggle("tent", !!st.sure);
        c.classList.remove("tent-bad");
        big.textContent = st.sure;
      }
    });
    markConflicts();
  }
  function clearUndo() {
    dismissAutoRestore();
    undoStack = [];
    undoBtn.disabled = true;
  }
  // 盤を変える操作を包み、変化があったときだけ前の状態を記録する
  const recorded = (fn) => function (...args) {
    const before = snapshot();
    dismissLive();
    const res = fn.apply(this, args);
    const after = snapshot();
    if (JSON.stringify(before) !== JSON.stringify(after)) {
      undoStack.push(before);
      if (undoStack.length > 500) undoStack.shift();
      undoBtn.disabled = false;
      liveCheck(before, after);
    }
    return res;
  };
  // 間違いのリアルタイムチェック：操作の前と後を比べ、新しくできた間違いだけをポップアップで知らせる
  // （確定候補が正解と違う／確定していないマスで正解の数字を候補から消した。答えが1つに決まる問題で、仮定中でないときだけ）
  const liveAlert = document.getElementById("live-alert");
  function dismissLive() { liveAlert.hidden = true; }
  function liveErrors(snap, sure, off) {
    const cells = [...board.querySelectorAll(".cell")], out = [];
    snap.forEach((st, k) => {
      if (st.value === null) return;
      const c = cells[k], i = +c.dataset.row * 9 + +c.dataset.col, d = solution.sol[i];
      if (st.sure) { if (sure && st.sure !== d) out.push({ key: `s${i}:${st.sure}`, kind: "sure", r: +c.dataset.row, c: +c.dataset.col, d: st.sure }); }
      else if (off && st.off.includes(d)) out.push({ key: `o${i}:${d}`, kind: "off", r: +c.dataset.row, c: +c.dataset.col, d });
    });
    return out;
  }
  function liveCheck(before, after) {
    const sure = liveOn(LIVE_SURE_KEY), off = liveOn(LIVE_OFF_KEY);
    if ((!sure && !off) || board.dataset.mode !== "solve" || assume || !solution || solution.n !== 1 || !solution.sol) return;
    const old = new Set(liveErrors(before, sure, off).map((e) => e.key));
    const errs = liveErrors(after, sure, off).filter((e) => !old.has(e.key));
    if (!errs.length) return;
    const pos = (e) => `${e.r + 1}行${e.c + 1}列`;
    const ss = errs.filter((e) => e.kind === "sure"), os = errs.filter((e) => e.kind === "off");
    const lines = [];
    if (ss.length) lines.push("確定候補の間違い：" + ss.map((e) => `${pos(e)}の「${e.d}」`).join("、") + "は正解ではありません。");
    if (os.length) lines.push("候補の消し間違い：" + os.map((e) => `${pos(e)}の「${e.d}」`).join("、") + "は正解なので、消してはいけない候補です。");
    document.getElementById("live-alert-msg").textContent = lines.join("\n");
    liveAlert.hidden = false;
  }
  document.getElementById("live-ok").addEventListener("click", dismissLive);
  document.getElementById("live-undo").addEventListener("click", () => { dismissLive(); undo(); });
  // 盤を操作したら、出ている「自動で消した候補を戻しますか？」は「戻さない」として閉じる（「間違いの前まで戻りますか？」も閉じる）
  const act0 = act;
  act = recorded(function (...a) {
    dismissAutoRestore();
    dismissRewind();
    return act0.apply(this, a);
  });
  // 確定候補をやめたとき: 確定したときに自動で消した候補を戻すかどうかを聞く
  const autoConfirm = document.getElementById("auto-confirm");
  let autoPending = null;
  function dismissAutoRestore() {
    autoConfirm.hidden = true;
    autoPending = null;
  }
  function autoRestoreBlocker(cand) {
    const cell = cand.closest(".cell"), num = cand.dataset.n;
    return [...board.querySelectorAll(".cell.tent")].find((other) =>
      other !== cell && sameUnit(cell, other) && other.querySelector(".big").textContent === num);
  }
  function askAutoRestore(list) {
    autoPending = list;
    const overlap = list.some(({ s }) => autoRestoreBlocker(s));
    document.getElementById("auto-confirm-msg").textContent = `確定をやめた「${list[0].s.dataset.n}」について、自動で消した候補（${list.length}個）を戻しますか？`
      + (overlap ? " ほかの確定候補で消えているものは、その確定候補を外すまで表示しません。" : "");
    autoConfirm.hidden = false;
  }
  document.getElementById("auto-no").addEventListener("click", dismissAutoRestore);
  // キャンセル: 確定をやめる操作そのものを取り消し、確定候補に戻す
  document.getElementById("auto-cancel").addEventListener("click", () => {
    const pending = autoPending;
    dismissAutoRestore();
    if (!pending || !undoStack.length) return;
    restore(undoStack.pop());
    undoBtn.disabled = undoStack.length === 0;
  });
  document.getElementById("auto-yes").addEventListener("click", recorded(() => {
    const pending = autoPending;
    dismissAutoRestore();
    if (!pending || board.dataset.mode !== "solve") return;
    for (const e of pending) {
      const o = e.s.closest(".cell");
      // まだ消えていて、そのマスが確定していないものだけ、確定する前の状態（候補の青も含めて）に戻す
      if (!e.s.classList.contains("off") || o.dataset.value || o.classList.contains("tent")) continue;
      const blocker = autoRestoreBlocker(e.s);
      if (blocker) {
        // まだ消す理由がある。残っている確定候補に履歴を引き継ぎ、最後に外すときに戻せるようにする。
        const i = +o.dataset.row * 9 + +o.dataset.col;
        const history = blocker._auto || [];
        // 変更前の配列を参照している「1手戻す」の状態を壊さない。
        if (!history.some((entry) => entry.i === i)) blocker._auto = [...history, { i, pick: e.pick }];
        continue;
      }
      e.s.classList.remove("off");
      if (e.pick) e.s.classList.add("pick");
    }
    markConflicts();
  }));
  // 選んだマスで消した候補のうち、同じ行・列・ブロックに問題の数字・確定候補として入っていない数字を戻す
  const reviveCell = recorded(function (cell) {
    if (!cell || board.dataset.mode !== "solve" || cell.classList.contains("fixed") || cell.classList.contains("tent")) return;
    flushTap();
    const r = +cell.dataset.row, c = +cell.dataset.col;
    const used = new Set();
    board.querySelectorAll(".cell").forEach((o) => {
      if (o === cell) return;
      const orr = +o.dataset.row, oc = +o.dataset.col;
      if (orr !== r && oc !== c && !(Math.floor(orr / 3) === Math.floor(r / 3) && Math.floor(oc / 3) === Math.floor(c / 3))) return;
      const v = cellVal(o);
      if (v) used.add(v);
    });
    const back = [...cell.querySelectorAll(".cand.off")].filter((x) => !used.has(x.dataset.n));
    back.forEach((x) => x.classList.remove("off"));
    markConflicts();
    renderPad();
    workMsg.classList.remove("err");
    workMsg.textContent = back.length ? `${r + 1}行${c + 1}列の消した候補 ${back.map((x) => x.dataset.n).join("・")} を復活しました。（「1手戻す」で元に戻せます）`
      : `${r + 1}行${c + 1}列には、復活できる候補はありません。`;
  });
  document.getElementById("pad-revive").addEventListener("click", () => reviveCell(sel));
  const runTap0 = runTap;
  runTap = recorded(function (...a) {
    dismissAutoRestore();
    dismissRewind();
    return runTap0.apply(this, a);
  });
  // 隠し機能: Ctrl+Shift+Alt+Delete（Backspace でも可）で、問題の数字と確定候補をすべてトリプルクリックしたのと同じ消し込みを一度に行う
  // （消すだけで、戻すことはしない。「戻る」1回で元に戻せる）
  const eliminateAll = recorded(() => {
    if (board.dataset.mode !== "solve") return;
    flushTap();
    const cells = [...board.querySelectorAll(".cell")];
    const big = (o) => o.classList.contains("fixed") || o.classList.contains("tent");
    const num = (o) => o.dataset.value || o.querySelector(".big").textContent;
    for (const a of cells.filter(big)) {
      const n = num(a), r = +a.dataset.row, c = +a.dataset.col;
      for (const o of cells) {
        if (o === a || big(o)) continue;
        if (+o.dataset.row !== r && +o.dataset.col !== c && (Math.floor(o.dataset.row / 3) !== Math.floor(r / 3) || Math.floor(o.dataset.col / 3) !== Math.floor(c / 3))) continue;
        const s = o.querySelector(`.cand[data-n="${n}"]`);
        s.classList.remove("pick", "bad");
        s.classList.add("off");
      }
    }
    markConflicts();
  });
  document.addEventListener("keydown", (e) => {
    if (!(e.ctrlKey && e.shiftKey && e.altKey && (e.key === "Delete" || e.key === "Backspace" || e.code === "Delete" || e.code === "Backspace"))) return;
    if (board.dataset.mode !== "solve") return;
    e.preventDefault();
    eliminateAll();
  });
  // 同じ隠し機能: タイトル横の「ver.」を5回続けて押す（スマホ・PC共通）
  let verTaps = 0, verTimer = null;
  document.querySelector("h1 .ver").addEventListener("click", () => {
    clearTimeout(verTimer);
    verTimer = setTimeout(() => { verTaps = 0; }, 700);
    if (++verTaps < 5) return;
    verTaps = 0;
    eliminateAll();
  });
  // 答え合わせで間違いがあったとき：「間違いの前まで戻りますか？」と聞き、はいなら最初の間違いを入れる前の状態に戻す。
  // 最初の間違い = 今の盤にある間違い（正解と違う確定候補）のうち、いちばん早く入れたもの。
  // （途中で入れて、もう直した間違いは数えない。「1手戻す」の記録をさかのぼって、そのマスにその数字が入り続けている最初の状態を探す）
  const rewindConfirm = document.getElementById("rewind-confirm");
  let rewindTo = null;
  function dismissRewind() {
    rewindConfirm.hidden = true;
    rewindTo = null;
  }
  function findRewind() {
    if (!solution || !solution.sol) return null;
    const cells = [...board.querySelectorAll(".cell")];
    const states = [...undoStack, snapshot()];
    const now = states[states.length - 1];
    let best = null;
    now.forEach((st, k) => {
      const c = cells[k], d = st.sure;
      if (!d || !c.classList.contains("tent") || solution.sol[+c.dataset.row * 9 + +c.dataset.col] === d) return;
      let j = states.length - 1;
      while (j > 0 && states[j - 1][k].sure === d) j--;
      if (!best || j < best.j) best = { j, r: +c.dataset.row, c: +c.dataset.col, d };
    });
    return best;
  }
  function askRewind() {
    dismissRewind();
    const p = findRewind();
    if (!p) return;
    if (p.j === 0) {
      workMsg.textContent += `最初の間違い（${p.r + 1}行${p.c + 1}列の ${p.d}）は「1手戻す」の記録より前に入れたため、その前までは戻れません。`;
      return;
    }
    rewindTo = p;
    document.getElementById("rewind-confirm-msg").textContent = `間違いの前まで戻りますか？（最初の間違いは ${p.r + 1}行${p.c + 1}列の ${p.d} です。そのあとの操作は取り消され、「1手戻す」でも元に戻せません）`;
    rewindConfirm.hidden = false;
  }
  document.getElementById("rewind-no").addEventListener("click", () => {
    dismissRewind();
    document.getElementById("check").focus({ preventScroll: true });
  });
  document.getElementById("rewind-yes").addEventListener("click", () => {
    const p = rewindTo;
    dismissRewind();
    if (!p || board.dataset.mode !== "solve" || assume || p.j > undoStack.length) return;
    flushTap();
    const steps = undoStack.length - (p.j - 1);
    restore(undoStack[p.j - 1]);
    undoStack.length = p.j - 1;
    undoBtn.disabled = undoStack.length === 0;
    renderPad();
    workMsg.classList.remove("err");
    workMsg.textContent = `最初の間違い（${p.r + 1}行${p.c + 1}列の ${p.d}）を入れる前まで、${steps}手戻しました。`;
  });
  function undo() {
    if (!["register", "solve"].includes(board.dataset.mode) || !undoStack.length) return;
    flushTap();
    if (assume && undoStack.length <= assume.base) {
      assumeWarn("仮定より前には「1手戻す」で戻れません。「仮定前に戻る」を使ってください。", true);
      return;
    }
    dismissRewind();
    dismissLive();
    restore(undoStack.pop());
    undoBtn.disabled = undoStack.length === 0;
  }
  undoBtn.addEventListener("click", undo);
