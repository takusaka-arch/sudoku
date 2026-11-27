  // ===== 04a-writer.js：手書き文字の学習（書き手プロファイル） =====
  // 写真読み取りのAIは、数字画像を96個の数値（特徴ベクトル）に変えてから判定している。
  // 書き手ごとに、正解が分かったマスの特徴ベクトルを数字別に覚えておき（原型）、
  // 次回の読み取りでは「原型への近さ」も判定に加える。データは端末内にだけ保存する。
  const WRITER_KEY = "sudokuWritersV1";
  const WRITER_LAMBDA = 2.5;   // 原型への近さをどれだけ強く反映するか（フォントで調整済み）
  const WRITER_MAX_SAMPLES = 12;
  let lastOcrSamples = {};     // 直近の写真読み取りの特徴ベクトル "r,c" -> [96]
  let lastRescued = 0;         // 直近の読み取りで、フォント推定の読み直しにより自信ありになったマス数

  function writerLoad() {
    try {
      const d = JSON.parse(localStorage.getItem(WRITER_KEY));
      if (d && Array.isArray(d.profiles)) return d;
    } catch (e) { /* 保存データが壊れていたら初期状態にする */ }
    return { active: "", profiles: [] };
  }
  function writerSave(data) {
    try { localStorage.setItem(WRITER_KEY, JSON.stringify(data)); } catch (e) { /* 容量超過などは無視 */ }
  }
  function writerActiveProfile() {
    const d = writerLoad();
    return d.profiles.find((p) => p.id === d.active) || null;
  }
  // 数字ごとの原型（サンプルの平均を正規化したもの）。サンプル2個以上で有効
  function writerPrototypes(profile) {
    const out = {};
    if (!profile || !profile.samples) return out;
    for (let dgt = 1; dgt <= 9; dgt++) {
      const arr = profile.samples[dgt] || [];
      if (arr.length < 2) continue;
      const mean = new Float32Array(96);
      for (const v of arr) for (let i = 0; i < 96; i++) mean[i] += v[i] / arr.length;
      let norm = 0;
      for (let i = 0; i < 96; i++) norm += mean[i] * mean[i];
      norm = Math.sqrt(norm) || 1;
      for (let i = 0; i < 96; i++) mean[i] /= norm;
      out[dgt] = mean;
    }
    return out;
  }
  // 2つの原型の集まりを1つにまとめる（同じ数字が両方にあれば平均する）
  function mergeProtos(a, b) {
    const out = {};
    for (let dgt = 1; dgt <= 9; dgt++) {
      const pa = a[dgt], pb = b[dgt];
      if (pa && pb) {
        const m = new Float32Array(96);
        let norm = 0;
        for (let i = 0; i < 96; i++) { m[i] = pa[i] + pb[i]; norm += m[i] * m[i]; }
        norm = Math.sqrt(norm) || 1;
        for (let i = 0; i < 96; i++) m[i] /= norm;
        out[dgt] = m;
      } else if (pa || pb) out[dgt] = pa || pb;
    }
    return out;
  }
  // CNNの確率（9個）を、原型への近さで補正した確率に変える。補正できないときは null
  function protosAdjust(embed, probs, protos) {
    if (!protos || !Object.keys(protos).length) return null;
    let norm = 0;
    for (let i = 0; i < 96; i++) norm += embed[i] * embed[i];
    norm = Math.sqrt(norm) || 1;
    const scores = [];
    let mx = -Infinity;
    for (let k = 0; k < 9; k++) {
      let s = Math.log(Math.max(probs[k], 1e-9));
      const p = protos[k + 1];
      if (p) {
        let dot = 0;
        for (let i = 0; i < 96; i++) dot += (embed[i] / norm) * p[i];
        s += WRITER_LAMBDA * dot;
      }
      scores[k] = s;
      if (s > mx) mx = s;
    }
    let sum = 0;
    const ex = scores.map((s) => { const e = Math.exp(s - mx); sum += e; return e; });
    return ex.map((e) => e / sum);
  }
  // 書き手プロファイルの原型で補正する
  function writerAdjust(embed, probs) {
    return protosAdjust(embed, probs, writerPrototypes(writerActiveProfile()));
  }
  // 盤の中の「自信を持って読めたマス」から、その盤のフォントの原型を作る。
  // 印刷の問題は盤内でフォントが1つだけなので、怪しいマスの読み直しに使える
  function boardFontPrototypes(items) {
    // items: [{embed, probs}]（CNNだけの確率で、読めたマスだけを渡す）
    const byDigit = {};
    for (const it of items) {
      let b1 = -1, b2 = -1, d1 = 0;
      for (let k = 0; k < 9; k++) {
        const p = it.probs[k];
        if (p > b1) { b2 = b1; b1 = p; d1 = k; } else if (p > b2) b2 = p;
      }
      if (b1 < 0.95 || b1 - b2 < 0.5) continue;   // 原型の材料は厳しめに選ぶ
      (byDigit[d1 + 1] = byDigit[d1 + 1] || []).push(it.embed);
    }
    const out = {};
    for (let dgt = 1; dgt <= 9; dgt++) {
      const arr = byDigit[dgt] || [];
      if (arr.length < 2) continue;               // 1個だけでは、その読み自体が怪しい場合に危ない
      const mean = new Float32Array(96);
      for (const v of arr) for (let i = 0; i < 96; i++) mean[i] += v[i] / arr.length;
      let norm = 0;
      for (let i = 0; i < 96; i++) norm += mean[i] * mean[i];
      norm = Math.sqrt(norm) || 1;
      for (let i = 0; i < 96; i++) mean[i] /= norm;
      out[dgt] = mean;
    }
    return out;
  }
  // 「問題登録完了」のときに呼ぶ。写真で読んだマスのうち、最終的に数字が入っているものを
  // その数字のサンプルとして、いま選んでいる書き手に覚えさせる
  function writerHarvest() {
    const data = writerLoad();
    const profile = data.profiles.find((p) => p.id === data.active);
    if (!profile) { lastOcrSamples = {}; return 0; }
    profile.samples = profile.samples || {};
    let added = 0;
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      const emb = lastOcrSamples[r + "," + c];
      if (!emb) continue;
      const v = cellAt(r, c).dataset.value;
      if (!v) continue;
      const arr = profile.samples[v] = profile.samples[v] || [];
      arr.push(emb.map((x) => Math.round(x * 1000) / 1000));
      while (arr.length > WRITER_MAX_SAMPLES) arr.shift();
      added++;
    }
    if (added) writerSave(data);
    lastOcrSamples = {};
    return added;
  }

  // ---- 設定画面の「手書き文字の学習」 ----
  const writerSelect = document.getElementById("writer-select");
  const writerNameInput = document.getElementById("writer-name");
  const writerCounts = document.getElementById("writer-counts");
  function refreshWriterUI() {
    if (!writerSelect) return;
    const data = writerLoad();
    writerSelect.innerHTML = "";
    const none = document.createElement("option");
    none.value = "";
    none.textContent = "使わない";
    writerSelect.appendChild(none);
    for (const p of data.profiles) {
      const o = document.createElement("option");
      o.value = p.id;
      o.textContent = p.name;
      writerSelect.appendChild(o);
    }
    writerSelect.value = data.active || "";
    const profile = data.profiles.find((p) => p.id === data.active);
    if (!profile) {
      writerCounts.textContent = "書き手を登録して選ぶと、その人の字を学習します。";
      return;
    }
    const parts = [];
    let total = 0;
    for (let dgt = 1; dgt <= 9; dgt++) {
      const n = ((profile.samples || {})[dgt] || []).length;
      total += n;
      parts.push(`${dgt}：${n}個`);
    }
    writerCounts.textContent = `「${profile.name}」の学習済みサンプル（合計${total}個）　` + parts.join("、")
      + (total ? "" : "　まだありません。手書きの問題を写真で読み取り、直して「問題登録完了」を押すと覚えます。");
  }
  if (writerSelect) {
    writerSelect.addEventListener("change", () => {
      const data = writerLoad();
      data.active = writerSelect.value;
      writerSave(data);
      refreshWriterUI();
    });
    document.getElementById("writer-add").addEventListener("click", () => {
      const data = writerLoad();
      const name = writerNameInput.value.trim() || `書き手${data.profiles.length + 1}`;
      const id = "w" + Date.now();
      data.profiles.push({ id, name, samples: {} });
      data.active = id;
      writerSave(data);
      writerNameInput.value = "";
      refreshWriterUI();
    });
    document.getElementById("writer-del").addEventListener("click", () => {
      const data = writerLoad();
      if (!data.active) return;
      data.profiles = data.profiles.filter((p) => p.id !== data.active);
      data.active = "";
      writerSave(data);
      refreshWriterUI();
    });
    for (const id of ["go-settings", "set-btn"]) {
      const b = document.getElementById(id);
      if (b) b.addEventListener("click", refreshWriterUI);
    }
    refreshWriterUI();
  }
