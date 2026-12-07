  // ===== 04-import-photo.js：81桁の盤面データの読み込み・写真／クリップボードからの読み取り（AIモデル・OpenCV.js） =====
  // （src/js/ の全ファイルで1つの (function () { … })(); になる。まとめ方は tools/build.py）
  // 81桁の盤面データを読み込む（問題を自分で作る画面）
  const digitsIn = document.getElementById("digits-in"), digitsStatus = document.getElementById("digits-status"), digitsHelp = digitsStatus.textContent;
  function loadDigits() {
    const raw = digitsIn.value.replace(/\s/g, "");
    digitsStatus.classList.remove("err");
    if (!raw) { digitsStatus.textContent = digitsHelp; return; }
    if (/[^0-9.]/.test(raw) || raw.length !== 81) {
      digitsStatus.classList.add("err");
      digitsStatus.textContent = /[^0-9.]/.test(raw) ? "数字（0〜9）と . 以外の文字が入っています。" : `数字が ${raw.length} 個あります。81 個にしてください。`;
      return;
    }
    if (board.dataset.mode !== "register") return;
    clearBoard();
    let n = 0;
    [...raw.replace(/\./g, "0")].forEach((v, i) => {
      if (v === "0") return;
      const c = cellAt(Math.floor(i / 9), i % 9);
      c.dataset.value = v;
      c.querySelector(".big").textContent = v;
      c.classList.add("fixed");
      n++;
    });
    markConflicts();
    digitsStatus.textContent = `${n} マスを読み込みました。間違いがなければ「問題登録完了」を押してください。`;
  }
  document.getElementById("digits-go").addEventListener("click", loadDigits);
  digitsIn.addEventListener("keydown", (e) => { if (e.key === "Enter") loadDigits(); });
  // 写真から問題を読み取る（端末の中の数字用AIモデルで読む。Claude 上のアプリでは Claude が読む）
  const photoBox = document.getElementById("photo-box");
  const photoInput = document.getElementById("photo-input");
  const photoFile = document.getElementById("photo-file");
  const photoStatus = document.getElementById("photo-status");
  const photoHint = photoStatus.textContent;
  let sampleFn = null;
  function updatePhoto() {
    document.getElementById("digits-box").hidden = board.dataset.mode !== "register";
    photoBox.hidden = board.dataset.mode !== "register";
    renderPad();
  }
  (async () => {
    try {
      const s = await window.claude?.use?.("sample");
      if (!s) return;
      const lim = await s.limits().catch(() => null);
      if (!lim?.images) return;
      sampleFn = s;
      photoInput.accept = photoFile.accept = lim.images.mediaTypes.join(",");
      updatePhoto();
    } catch (e) { /* 使えない環境 */ }
  })();
  const PHOTO_PROMPT = "この写真には数独（9x9）の問題が写っています。最初から印刷されている数字を、上の行から順に読み取ってください。書き込みや小さなメモ数字は無視します。"
    + "空きマスは 0 にします。JSON だけを返してください。形式: {\"grid\": [\"530070000\", \"600195000\", ...]}（9文字の文字列を9行分）。"
    + "数独の盤面が見つからなければ {\"grid\": null} を返してください。";
  const PHOTO_ERRORS = {
    not_granted: "Claude の利用が許可されていないため読み取れません。数字は手で入れてください。",
    rate_limited: "利用が混み合っています。少し待ってからもう一度試してください。",
    image_rejected: "この画像は使えません。JPEG や PNG の写真を選んでください。",
    session_expired: "サインインの有効期限が切れました。サインインし直してから試してください。",
  };
  // カメラ撮影でも画像ファイルでも同じように読み取る
  photoInput.addEventListener("change", () => readPhoto(photoInput));
  photoFile.addEventListener("change", () => readPhoto(photoFile));
  // PC（マウスで使う端末）では「カメラで撮影」で PC のカメラの映像を出し、「決定」でその瞬間を写真にする（ver.281）
  // スマホ・タブレットは今まで通り、端末のカメラアプリが開く（input の capture）
  const camLabel = document.getElementById("photo-cam"), camNote = document.getElementById("cam-note");
  const camEl = document.getElementById("cam"), camVideo = document.getElementById("cam-video");
  const camOk = document.getElementById("cam-ok"), camMsg = document.getElementById("cam-msg"), camHint = camMsg.textContent;
  const pcCam = !matchMedia("(pointer: coarse)").matches;
  const CAM_NO_PAGE = "この画面ではカメラを使えないため、「カメラで撮影」は使えません。";
  const CAM_NO_DEV = "この PC にはカメラが見つからないため、「カメラで撮影」は使えません。";
  const CAM_DENIED = "カメラの使用が許可されていないため、「カメラで撮影」は使えません。ブラウザの設定でこのページのカメラを許可すると使えます。";
  let camStream = null, camTry = 0, camOff = "";
  function setCamOff(msg) {
    camOff = msg;
    camLabel.classList.toggle("off", !!msg);
    camLabel.setAttribute("aria-disabled", msg ? "true" : "false");
    photoInput.disabled = !!msg;
    camNote.hidden = !msg;
    camNote.textContent = msg;
  }
  async function checkCam() {
    if (!pcCam) return;
    const md = navigator.mediaDevices;
    if (!md?.getUserMedia || !window.isSecureContext) return setCamOff(CAM_NO_PAGE);
    try { if (document.featurePolicy && !document.featurePolicy.allowsFeature("camera")) return setCamOff(CAM_NO_PAGE); } catch (e) { /* 調べられない */ }
    try {
      if (md.enumerateDevices && !(await md.enumerateDevices()).some((d) => d.kind === "videoinput")) return setCamOff(CAM_NO_DEV);
    } catch (e) { /* 調べられないときは押したときに確かめる */ }
    try {
      const st = await navigator.permissions?.query({ name: "camera" });
      if (st) {
        st.onchange = checkCam;
        if (st.state === "denied") return setCamOff(CAM_DENIED);
      }
    } catch (e) { /* camera の許可を調べられないブラウザ */ }
    setCamOff("");
  }
  checkCam();
  navigator.mediaDevices?.addEventListener?.("devicechange", checkCam);
  photoInput.addEventListener("click", (e) => {
    if (!pcCam) return;
    e.preventDefault();
    if (!camOff) openCam();
  });
  function stopCam() {
    camStream?.getTracks().forEach((t) => t.stop());
    camStream = null;
    camVideo.srcObject = null;
  }
  function closeCam() {
    camTry++;
    stopCam();
    camEl.hidden = true;
  }
  async function openCam() {
    if (photoBox.hidden || photoBox.classList.contains("busy") || !camEl.hidden) return;
    const my = ++camTry;
    photoStatus.classList.remove("err", "warn");
    photoStatus.textContent = photoHint;
    camOk.disabled = true;
    camMsg.textContent = "カメラを準備しています…（許可を求められたら「許可」を押してください）";
    camEl.hidden = false;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "environment" }, audio: false });
      if (my !== camTry) { stream.getTracks().forEach((t) => t.stop()); return; }
      camStream = stream;
      camVideo.srcObject = stream;
      await camVideo.play().catch(() => {});
      camMsg.textContent = camHint;
      camOk.disabled = false;
      camOk.focus();
    } catch (e) {
      if (my !== camTry) return;
      closeCam();
      photoStatus.classList.add("err");
      const n = e && e.name;
      if (n === "NotFoundError" || n === "OverconstrainedError" || n === "DevicesNotFoundError") { setCamOff(CAM_NO_DEV); photoStatus.textContent = CAM_NO_DEV; }
      else if (n === "NotAllowedError" || n === "SecurityError" || n === "PermissionDeniedError") { setCamOff(CAM_DENIED); photoStatus.textContent = CAM_DENIED; }
      else if (n === "NotReadableError" || n === "TrackStartError") photoStatus.textContent = "カメラを使えませんでした。ほかのアプリがカメラを使っていないか確かめて、もう一度押してください。";
      else photoStatus.textContent = "カメラを使えませんでした。もう一度押すか、「画像ファイルを選ぶ」を使ってください。";
    }
  }
  camOk.addEventListener("click", () => {
    const w = camVideo.videoWidth, h = camVideo.videoHeight;
    if (!w || !h) return;
    const cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    cv.getContext("2d").drawImage(camVideo, 0, 0, w, h);
    closeCam();
    cv.toBlob((b) => { if (b) readImage(new File([b], "camera.jpg", { type: "image/jpeg" })); }, "image/jpeg", 0.92);
  });
  document.getElementById("cam-cancel").addEventListener("click", closeCam);
  camEl.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); closeCam(); } });
  // クリップボードの画像を読み取る（ボタン、または Ctrl+V / ⌘V）
  document.getElementById("photo-paste").addEventListener("click", async () => {
    photoStatus.classList.remove("err", "warn");
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith("image/"));
        if (type) return readImage(new File([await item.getType(type)], "clipboard." + type.split("/")[1], { type }));
      }
      photoStatus.classList.add("err");
      photoStatus.textContent = "クリップボードに画像がありません。画像をコピーしてからもう一度押してください。";
    } catch (e) {
      photoStatus.classList.add("err");
      photoStatus.textContent = "クリップボードを読めませんでした。画像をコピーしたあと、この画面で Ctrl+V（Mac は ⌘V）を押して貼り付けてください。";
    }
  });
  document.addEventListener("paste", (e) => {
    if (board.dataset.mode !== "register" || photoBox.classList.contains("busy") || !cropEl.hidden) return;
    const file = [...(e.clipboardData?.files || [])].find((f) => f.type.startsWith("image/"));
    if (!file) return;
    e.preventDefault();
    readImage(file);
  });
  function readPhoto(input) {
    const file = input.files[0];
    input.value = "";
    if (file) readImage(file);
  }
  async function readImage(file) {
    if (photoBox.hidden || photoBox.classList.contains("busy")) return;
    // Claude が使えないところ（ダウンロードしたファイルなど）では、端末の中で読み取る
    if (!sampleFn) return startCrop(file);
    photoBox.classList.add("busy");
    photoStatus.classList.remove("err", "warn");
    photoStatus.textContent = "読み取り中です…（数十秒かかることがあります）";
    try {
      const res = await sampleFn.json(PHOTO_PROMPT, { images: file });
      const rows = res && Array.isArray(res.grid) ? res.grid.map((r) => String(r).replace(/[^0-9]/g, "")) : null;
      if (!rows || rows.length !== 9 || rows.some((r) => r.length !== 9)) {
        throw { code: "no_grid" };
      }
      if (board.dataset.mode !== "register") return;
      clearBoard();
      let n = 0;
      rows.forEach((r, ri) => [...r].forEach((v, ci) => {
        if (v === "0") return;
        const c = cellAt(ri, ci);
        c.dataset.value = v;
        c.querySelector(".big").textContent = v;
        c.classList.add("fixed");
        n++;
      }));
      markConflicts();
      photoStatus.textContent = `${n} マスを読み取りました。写真と見比べて、間違いがあれば直してから「問題登録完了」を押してください。`;
    } catch (e) {
      photoStatus.classList.add("err");
      if (e && e.code === "cancelled") photoStatus.textContent = photoHint;
      else if (e && e.code === "no_grid") photoStatus.textContent = "数独の盤面を読み取れませんでした。盤面全体がまっすぐ写るように撮り直してください。";
      else photoStatus.textContent = PHOTO_ERRORS[e && e.code] || "読み取りに失敗しました。もう一度試してください。";
    } finally {
      photoBox.classList.remove("busy");
    }
  }

  // ---- 端末の中での読み取り（登録不要・無料。数字専用のAIモデルを端末の中で動かす）----
  // アプリ版（PWA）では window.ORT_BASE に同梱のAIファイルの場所が入り、ネットなしで動く
  // 1ファイル版などでは CDN から実行ファイルを取り、同梱モデルと同じものを GitHub Pages から取る
  const ORT_BASE = window.ORT_BASE ? new URL(window.ORT_BASE, location.href).href : null;
  const ORT_URL = ORT_BASE ? ORT_BASE + "ort.wasm.min.js" : "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/ort.wasm.min.js";
  const ORT_WASM_PATHS = ORT_BASE || "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.1/dist/";
  const MODEL_URL = ORT_BASE ? ORT_BASE + "digits.onnx" : "https://takusaka-arch.github.io/sudoku/onnx/digits.onnx";
  const cropEl = document.getElementById("crop");
  const cropCanvas = document.getElementById("crop-canvas");
  const cropCtx = cropCanvas.getContext("2d");
  let ocrImg = null, corners = null, cropScale = 1, dragIdx = -1, ortSession = null, cornersMoved = false;
  const cropMsg = document.getElementById("crop-msg");
  const cropHint = cropMsg.textContent;

  // 単位正方形の四隅 → 写真上の四隅 への射影変換
  function homography(dst) {
    const src = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const A = [];
    for (let i = 0; i < 4; i++) {
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (let c = 0; c < 8; c++) {
      let p = c;
      for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]];
      for (let r = 0; r < 8; r++) {
        if (r === c) continue;
        const f = A[r][c] / A[c][c];
        for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
      }
    }
    const h = A.map((row, i) => row[8] / row[i]);
    return (x, y) => {
      const w = h[6] * x + h[7] * y + 1;
      return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
    };
  }

  async function startCrop(file) {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try { await img.decode(); } catch (e) { /* 下で判定 */ }
    if (!img.naturalWidth) {
      photoStatus.classList.add("err");
      photoStatus.textContent = "この画像は開けませんでした。JPEG や PNG の画像を選んでください。";
      return;
    }
    ocrImg = img;
    const w = img.naturalWidth, h = img.naturalHeight;
    corners = [[w * 0.08, h * 0.08], [w * 0.92, h * 0.08], [w * 0.92, h * 0.92], [w * 0.08, h * 0.92]];
    cropEl.hidden = false;
    cornersMoved = false;
    fitCrop();
    findCorners(img);
  }
  // 写真の大きさに合わせて、画面に収まる表示の倍率を決めて描く
  function fitCrop() {
    const w = ocrImg.naturalWidth, h = ocrImg.naturalHeight;
    const maxW = Math.min(window.innerWidth - 64, 900), maxH = window.innerHeight * 0.68;
    cropScale = Math.min(maxW / w, maxH / h, 1);
    cropCanvas.width = Math.round(w * cropScale);
    cropCanvas.height = Math.round(h * cropScale);
    drawCrop();
  }
  // 盤面の外枠を自動で探し、見つかれば四隅の丸をそこへ動かす（手で動かしたあとは上書きしない）
  let findingFor = null;
  async function findCorners(img) {
    findingFor = img;
    cropMsg.textContent = "盤面の外枠を探しています…";
    const found = await detectCorners(img).catch(() => null);
    if (ocrImg !== img || cropEl.hidden) return;
    findingFor = null;
    if (found && !cornersMoved) {
      corners = found;
      drawCrop();
      cropMsg.textContent = "盤面の四隅を自動で合わせました。ずれていたらオレンジの丸をドラッグして直してください。";
    } else {
      cropMsg.textContent = cropHint;
    }
  }
  // 写真を90度ずつ回す（dir = 1 で右回り、-1 で左回り）。四隅の丸もいっしょに回し、
  // 左上・右上・右下・左下 の順を保つので、回したあとの向きのまま読み取られる
  let rotating = false;
  async function rotateCrop(dir) {
    if (!ocrImg || rotating) return;
    rotating = true;
    try {
      const w = ocrImg.naturalWidth, h = ocrImg.naturalHeight;
      const can = document.createElement("canvas");
      can.width = h; can.height = w;
      const ctx = can.getContext("2d");
      if (dir > 0) { ctx.translate(h, 0); ctx.rotate(Math.PI / 2); }
      else { ctx.translate(0, w); ctx.rotate(-Math.PI / 2); }
      ctx.drawImage(ocrImg, 0, 0);
      const img = new Image();
      img.src = can.toDataURL("image/jpeg", 0.95);
      await img.decode();
      const f = dir > 0 ? ([x, y]) => [h - y, x] : ([x, y]) => [y, w - x];
      const [tl, tr, br, bl] = corners;
      corners = dir > 0 ? [bl, tl, tr, br].map(f) : [tr, br, bl, tl].map(f);
      const pending = findingFor === ocrImg;
      ocrImg = img;
      fitCrop();
      // 外枠を探している途中だったら、回した写真で探し直す
      if (pending) findCorners(img);
    } catch (e) { /* 回せなかったときはそのまま */ }
    finally { rotating = false; }
  }
  document.getElementById("crop-rot-l").addEventListener("click", () => rotateCrop(-1));
  document.getElementById("crop-rot-r").addEventListener("click", () => rotateCrop(1));

  // OpenCV.js で写真の中のいちばん大きな四角形（盤面の外枠）を探し、四隅を 左上・右上・右下・左下 の順で返す
  const CV_URL = window.CV_URL || "https://cdn.jsdelivr.net/npm/@techstark/opencv-js@4.10.0-release.1/dist/opencv.js";
  let cvReady = null;
  function loadCV() {
    if (!cvReady) cvReady = new Promise((ok, ng) => {
      const sc = document.createElement("script");
      sc.src = CV_URL;
      sc.onload = async () => {
        try {
          let c = window.cv;
          if (c && typeof c.then === "function" && !c.Mat) c = await new Promise((r) => c.then((m) => { delete m.then; r(m); }));
          if (c && !c.Mat) await new Promise((r) => { c.onRuntimeInitialized = r; });
          ok(c);
        } catch (e) { ng(e); }
      };
      sc.onerror = ng;
      document.head.appendChild(sc);
    }).catch((e) => { cvReady = null; throw e; });
    return cvReady;
  }
  async function detectCorners(img) {
    const cv = await loadCV();
    const k = Math.min(1, 800 / Math.max(img.naturalWidth, img.naturalHeight));
    const cw = Math.round(img.naturalWidth * k), ch = Math.round(img.naturalHeight * k);
    const can = document.createElement("canvas");
    can.width = cw; can.height = ch;
    can.getContext("2d").drawImage(img, 0, 0, cw, ch);
    const src = cv.imread(can), gray = new cv.Mat(), bin = new cv.Mat();
    const contours = new cv.MatVector(), hier = new cv.Mat();
    try {
      cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
      // 背景が黒い画面（白い罫線）は白黒を反対にして、白い紙の写真と同じように外枠を探す
      if (cv.mean(gray)[0] < 110) cv.bitwise_not(gray, gray);
      cv.GaussianBlur(gray, gray, new cv.Size(5, 5), 0);
      cv.adaptiveThreshold(gray, bin, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, 11, 2);
      cv.findContours(bin, contours, hier, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
      let best = null, bestArea = cw * ch * 0.12;
      for (let i = 0; i < contours.size(); i++) {
        const c = contours.get(i);
        const area = cv.contourArea(c);
        if (area > bestArea) {
          const approx = new cv.Mat();
          cv.approxPolyDP(c, approx, 0.02 * cv.arcLength(c, true), true);
          if (approx.rows === 4 && cv.isContourConvex(approx)) {
            best && best.delete();
            best = approx;
            bestArea = area;
          } else approx.delete();
        }
        c.delete();
      }
      if (!best) return null;
      const pts = [];
      for (let i = 0; i < 4; i++) pts.push([best.data32S[i * 2] / k, best.data32S[i * 2 + 1] / k]);
      best.delete();
      // 左上 = x+y 最小、右下 = x+y 最大、右上 = x-y 最大、左下 = x-y 最小
      const by = (f) => pts.reduce((a, b) => (f(b) > f(a) ? b : a));
      return [by((p) => -(p[0] + p[1])), by((p) => p[0] - p[1]), by((p) => p[0] + p[1]), by((p) => p[1] - p[0])];
    } finally {
      src.delete(); gray.delete(); bin.delete(); contours.delete(); hier.delete();
    }
  }
  function drawCrop() {
    const s = cropScale;
    cropCtx.drawImage(ocrImg, 0, 0, cropCanvas.width, cropCanvas.height);
    const H = homography(corners);
    const line = (a, b, wide) => {
      const p = H(...a), q = H(...b);
      cropCtx.beginPath();
      cropCtx.moveTo(p[0] * s, p[1] * s);
      cropCtx.lineTo(q[0] * s, q[1] * s);
      cropCtx.lineWidth = wide ? 2.5 : 1;
      cropCtx.strokeStyle = "rgba(224,120,0,0.9)";
      cropCtx.stroke();
    };
    for (let i = 0; i <= 9; i++) {
      line([i / 9, 0], [i / 9, 1], i % 3 === 0);
      line([0, i / 9], [1, i / 9], i % 3 === 0);
    }
    for (const [x, y] of corners) {
      cropCtx.beginPath();
      cropCtx.arc(x * s, y * s, 11, 0, Math.PI * 2);
      cropCtx.fillStyle = "rgba(255,170,0,0.55)";
      cropCtx.fill();
      cropCtx.lineWidth = 2.5;
      cropCtx.strokeStyle = "#c26a00";
      cropCtx.stroke();
    }
  }
  function canvasPos(e) {
    const r = cropCanvas.getBoundingClientRect();
    return [(e.clientX - r.left) * (cropCanvas.width / r.width), (e.clientY - r.top) * (cropCanvas.height / r.height)];
  }
  cropCanvas.addEventListener("pointerdown", (e) => {
    const [x, y] = canvasPos(e);
    let best = -1, bd = 45 * (cropCanvas.width / cropCanvas.getBoundingClientRect().width);
    corners.forEach(([cx, cy], i) => {
      const d = Math.hypot(cx * cropScale - x, cy * cropScale - y);
      if (d < bd) { bd = d; best = i; }
    });
    dragIdx = best;
    if (best >= 0) {
      cornersMoved = true;
      cropCanvas.setPointerCapture(e.pointerId);
    }
  });
  cropCanvas.addEventListener("pointermove", (e) => {
    if (dragIdx < 0) return;
    const [x, y] = canvasPos(e);
    corners[dragIdx] = [
      Math.max(0, Math.min(ocrImg.naturalWidth, x / cropScale)),
      Math.max(0, Math.min(ocrImg.naturalHeight, y / cropScale)),
    ];
    drawCrop();
  });
  cropCanvas.addEventListener("pointerup", () => { dragIdx = -1; });
  document.getElementById("crop-cancel").addEventListener("click", () => {
    cropEl.hidden = true;
    photoStatus.classList.remove("err", "warn");
    photoStatus.textContent = photoHint;
  });

  function loadOrt() {
    if (window.ort) return Promise.resolve();
    return new Promise((ok, ng) => {
      const s = document.createElement("script");
      s.src = ORT_URL;
      s.onload = ok;
      s.onerror = ng;
      document.head.appendChild(s);
    });
  }

  // AIモデル（数字1〜9専用の小さいCNN）を読み込む。2回目からは読み込み済みのものを使う
  async function loadDigitModel() {
    if (ortSession) return ortSession;
    await loadOrt();
    ort.env.wasm.wasmPaths = ORT_WASM_PATHS;
    ortSession = await ort.InferenceSession.create(MODEL_URL, { executionProviders: ["wasm"] });
    return ortSession;
  }

  // 切り出した数字（二値化した小さな画像）を、学習時と同じ形（28×28・数字の高さ20px・中央寄せ）に直す
  function digitInput(job) {
    let nh = 20, nw = Math.max(1, Math.round(job.bw * nh / job.bh));
    if (nw > 26) { nw = 26; nh = Math.max(1, Math.round(job.bh * nw / job.bw)); }
    const can = document.createElement("canvas");
    can.width = can.height = 28;
    const ctx = can.getContext("2d", { willReadFrequently: true });
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, 28, 28);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(job.dig, Math.round((28 - nw) / 2), Math.round((28 - nh) / 2), nw, nh);
    const px = ctx.getImageData(0, 0, 28, 28).data;
    const out = new Float32Array(28 * 28);
    for (let i = 0; i < 28 * 28; i++) out[i] = (255 - px[i * 4]) / 255;
    return out;
  }

  // 大津の方法：濃さのヒストグラムから「文字」と「紙」を分ける境の濃さを決める
  function otsu(gray) {
    const hist = new Array(256).fill(0);
    for (const g of gray) hist[g]++;
    let sum = 0;
    for (let t = 0; t < 256; t++) sum += t * hist[t];
    let sB = 0, wB = 0, best = 0, thr = 128;
    for (let t = 0; t < 256; t++) {
      wB += hist[t];
      if (!wB || wB === gray.length) continue;
      sB += t * hist[t];
      const mB = sB / wB, mF = (sum - sB) / (gray.length - wB);
      const v = wB * (gray.length - wB) * (mB - mF) ** 2;
      if (v > best) { best = v; thr = t; }
    }
    return thr;
  }

  // 新聞などの紙が波打っていると、四隅だけでまっすぐにしても罫線が曲がって残る（ver.282）。
  // そこで罫線（縦10本・横10本）を細い帯ごとにたどって曲がりを測り、交点 10×10 を返す。
  // bin は四隅の外に余白 P を付けてまっすぐにした NP×NP の二値画像（1=黒）。
  // うまく見つからないときは、四隅だけで決めたまっすぐな格子を返す（今までと同じ読み方）
  function gridMesh(bin, NP, P, N) {
    const CS = N / 9;
    const straight = [];
    for (let n = 0; n < 10; n++) straight.push(Array.from({ length: 10 }, (_, m) => [P + m * CS, P + n * CS]));
    // vertical=true なら縦線 m の x 位置を、帯（高さ S）ごとに求める
    const S = 30, K = Math.floor(NP / S);
    const at = (vertical, a, b) => (vertical ? bin[b * NP + a] : bin[a * NP + b]);
    const track = (vertical, m) => {
      const base = P + m * CS;
      // 盤の真ん中3マス分の長さで合計した山から、だいたいの位置を決める（線は傾いていることもある）
      let g = -1, gv = -1;
      for (let a = Math.max(0, Math.round(base - 40)); a <= Math.min(NP - 1, Math.round(base + 40)); a++) {
        let v = 0;
        for (let b = P + 3 * CS; b < P + 6 * CS; b++) v += at(vertical, a, b);
        if (v > gv) { gv = v; g = a; }
      }
      if (gv < CS * 3 * 0.35) return null;
      // 帯ごとに、その帯の中で黒がいちばん続く位置（線の中心）を探す
      const measure = (k, center, win) => {
        let best = -1, bv = -1, bs = -1e9;
        const cnt = [];
        for (let a = Math.max(0, Math.round(center - win)); a <= Math.min(NP - 1, Math.round(center + win)); a++) {
          let v = 0;
          for (let b = k * S; b < (k + 1) * S; b++) v += at(vertical, a, b);
          cnt.push([a, v]);
          // 同じくらい黒ければ、予想した位置に近いほうを線とみなす（数字の横棒と間違えないため）
          const sc = v - 0.3 * Math.abs(a - center);
          if (sc > bs) { bs = sc; bv = v; best = a; }
        }
        if (bv < S * 0.6) return null;
        // 太い線は幅の真ん中を取る
        let sw = 0, sa = 0;
        for (const [a, v] of cnt) if (v >= bv * 0.5 && Math.abs(a - best) <= 8) { sw += v; sa += a * v; }
        return sa / sw;
      };
      const pos = new Array(K).fill(null);
      const mid = Math.floor(K / 2);
      // 真ん中あたりから始めて、上下（左右）へ少しずつたどる
      let start = -1;
      for (let d = 0; d < K && start < 0; d++) for (const k of [mid + d, mid - d]) {
        if (start >= 0 || k < 0 || k >= K) continue;
        const v = measure(k, g, 25);
        if (v != null && Math.abs(v - g) <= 10) { pos[k] = v; start = k; }
      }
      if (start < 0) return null;
      for (const dir of [1, -1]) {
        let last = pos[start];
        for (let k = start + dir; k >= 0 && k < K; k += dir) {
          const v = measure(k, last, 6);
          if (v != null) { pos[k] = v; last = v; }
        }
      }
      // 測れなかった帯（数字が重なった所・盤の外など）は前後から補う
      const known = pos.map((v, k) => (v == null ? -1 : k)).filter((k) => k >= 0);
      if (known.length < K * 0.5) return null;
      for (let k = 0; k < K; k++) {
        if (pos[k] != null) continue;
        const lo = known.filter((q) => q < k).pop(), hi = known.find((q) => q > k);
        pos[k] = lo == null ? pos[hi] : hi == null ? pos[lo] : pos[lo] + (pos[hi] - pos[lo]) * (k - lo) / (hi - lo);
      }
      // 少しならす（3つの中央値）
      const sm = pos.map((v, k) => [pos[Math.max(0, k - 1)], v, pos[Math.min(K - 1, k + 1)]].sort((a, b) => a - b)[1]);
      // 位置 b での線の位置
      return (b) => {
        const f = Math.min(K - 1, Math.max(0, (b - S / 2) / S));
        const k0 = Math.floor(f), k1 = Math.min(K - 1, k0 + 1);
        return sm[k0] + (sm[k1] - sm[k0]) * (f - k0);
      };
    };
    const vx = [], hy = [];
    for (let m = 0; m < 10; m++) {
      const v = track(true, m), h = track(false, m);
      if (!v || !h) return straight;
      vx.push(v); hy.push(h);
    }
    const pts = [];
    for (let n = 0; n < 10; n++) {
      const row = [];
      for (let m = 0; m < 10; m++) {
        let x = P + m * CS, y = P + n * CS;
        for (let it = 0; it < 4; it++) { x = vx[m](y); y = hy[n](x); }
        row.push([x, y]);
      }
      pts.push(row);
    }
    // 交点の間隔がふつうのマスの大きさから大きく外れたら、見つけ方を信用しない
    for (let n = 0; n < 10; n++) for (let m = 0; m < 9; m++) {
      const dx = pts[n][m + 1][0] - pts[n][m][0], dy = pts[m + 1][n][1] - pts[m][n][1];
      if (dx < CS * 0.6 || dx > CS * 1.4 || dy < CS * 0.6 || dy > CS * 1.4) return straight;
    }
    return pts;
  }

  document.getElementById("crop-ok").addEventListener("click", async () => {
    cropEl.hidden = true;
    photoBox.classList.add("busy");
    photoStatus.classList.remove("err", "warn");
    photoStatus.textContent = "読み取りの準備中です…（初回は少し時間がかかります）";
    try {
      // 写真をまっすぐな正方形に変換して、グレーの濃さにする
      const k = Math.min(1, 2000 / Math.max(ocrImg.naturalWidth, ocrImg.naturalHeight));
      const src = document.createElement("canvas");
      src.width = Math.round(ocrImg.naturalWidth * k);
      src.height = Math.round(ocrImg.naturalHeight * k);
      const sctx = src.getContext("2d", { willReadFrequently: true });
      sctx.drawImage(ocrImg, 0, 0, src.width, src.height);
      const px = sctx.getImageData(0, 0, src.width, src.height).data;
      const H = homography(corners.map(([x, y]) => [x * k, y * k]));
      const N = 900, CS = N / 9, P = 45, NP = N + 2 * P;
      // 黒い背景に白い数字の画面（ダークモードのアプリのスクリーンショットなど）は、
      // 白黒を反対にして、白い紙に黒い数字と同じように読む
      let invert = false;
      const toGray = (sx, sy) => {
        const xi = Math.min(src.width - 1, Math.max(0, Math.round(sx)));
        const yi = Math.min(src.height - 1, Math.max(0, Math.round(sy)));
        const o = (yi * src.width + xi) * 4;
        const v = 0.299 * px[o] + 0.587 * px[o + 1] + 0.114 * px[o + 2];
        return invert ? 255 - v : v;
      };
      // まず四隅の外側に少し余白を付けてまっすぐにし、紙が波打って曲がった罫線を1本ずつたどる
      const wide = new Uint8Array(NP * NP);
      for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) {
        const [sx, sy] = H((i - P + 0.5) / N, (j - P + 0.5) / N);
        wide[j * NP + i] = toGray(sx, sy);
      }
      // 盤の中の濃さのまん中（中央値）が暗ければ、背景が黒い画面とみなす
      {
        const inner = [];
        for (let j = P; j < P + N; j += 3) for (let i = P; i < P + N; i += 3) inner.push(wide[j * NP + i]);
        inner.sort((a, b) => a - b);
        if (inner[inner.length >> 1] < 110) {
          invert = true;
          for (let i = 0; i < NP * NP; i++) wide[i] = 255 - wide[i];
        }
      }
      const wthr = otsu(wide);
      const wbin = new Uint8Array(NP * NP);
      for (let i = 0; i < NP * NP; i++) wbin[i] = wide[i] < wthr ? 1 : 0;
      // 交点（10×10）。見つからなければ四隅だけで決めたまっすぐな格子にする
      const mesh = gridMesh(wbin, NP, P, N);
      // 交点で囲まれたマスごとに写真から取り直す（曲がった罫線がまっすぐに並ぶ）
      const gray = new Uint8Array(N * N);
      for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
        const [ax, ay] = mesh[r][c], [bx, by] = mesh[r][c + 1], [cx, cy] = mesh[r + 1][c + 1], [dx, dy] = mesh[r + 1][c];
        for (let j = 0; j < CS; j++) for (let i = 0; i < CS; i++) {
          const s1 = (i + 0.5) / CS, t1 = (j + 0.5) / CS;
          const wx = (1 - t1) * ((1 - s1) * ax + s1 * bx) + t1 * ((1 - s1) * dx + s1 * cx);
          const wy = (1 - t1) * ((1 - s1) * ay + s1 * by) + t1 * ((1 - s1) * dy + s1 * cy);
          const [sx, sy] = H((wx - P) / N, (wy - P) / N);
          gray[(r * CS + j) * N + c * CS + i] = toGray(sx, sy);
        }
      }
      // 大津の方法で「文字」と「紙」の境を決める
      const thr = otsu(gray);
      // 盤の罫線を消す。変換後の画像では罫線がきっかり100px間隔の位置にあるとは
      // 限らないので、「文字」の画素を縦横に合計した山から罫線の位置を探して消す
      const clean = new Uint8Array(N * N);
      for (let i = 0; i < N * N; i++) clean[i] = gray[i] < thr ? 1 : 0;
      const findBands = (profile) => {
        const bands = [];
        for (let m = 0; m < 10; m++) {
          const center = m * 100;
          const lo = Math.max(0, center - 12), hi = Math.min(N - 1, center + 12);
          let peak = lo;
          for (let i = lo; i <= hi; i++) if (profile[i] > profile[peak]) peak = i;
          if (profile[peak] < 700) continue;
          let a = peak, b = peak;
          while (a > 0 && profile[a - 1] >= 450) a--;
          while (b < N - 1 && profile[b + 1] >= 450) b++;
          bands.push([Math.max(0, a - 1), Math.min(N - 1, b + 1)]);
        }
        return bands;
      };
      const colProfile = new Array(N).fill(0), rowProfile = new Array(N).fill(0);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        if (clean[y * N + x]) { colProfile[x]++; rowProfile[y]++; }
      }
      for (const [a, b] of findBands(colProfile)) for (let y = 0; y < N; y++) for (let x = a; x <= b; x++) clean[y * N + x] = 0;
      for (const [a, b] of findBands(rowProfile)) for (let x = 0; x < N; x++) for (let y = a; y <= b; y++) clean[y * N + x] = 0;
      // 各マスに文字があるか調べ、あれば数字だけを切り出す。
      // 数字がマスいっぱいに書かれていることもあるので、調べる範囲はマスの92%。
      // 罫線の残りや小さなゴミは、つながった画素の塊（連結成分）ごとに取り除く
      const jobs = [];
      for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
        const x0 = Math.round(c * CS + CS * 0.04), x1 = Math.round(c * CS + CS * 0.96);
        const y0 = Math.round(r * CS + CS * 0.04), y1 = Math.round(r * CS + CS * 0.96);
        const WW = x1 - x0;
        const lab = new Int32Array(WW * WW).fill(-1);
        const comps = [];
        for (let y = 0; y < WW; y++) for (let x = 0; x < WW; x++) {
          if (!clean[(y0 + y) * N + x0 + x] || lab[y * WW + x] >= 0) continue;
          const id = comps.length;
          let area = 0, cx0 = 1e9, cy0 = 1e9, cx1 = -1, cy1 = -1;
          const stack = [[x, y]];
          lab[y * WW + x] = id;
          while (stack.length) {
            const [px, py] = stack.pop();
            area++;
            if (px < cx0) cx0 = px; if (px > cx1) cx1 = px;
            if (py < cy0) cy0 = py; if (py > cy1) cy1 = py;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
              const nx = px + dx, ny = py + dy;
              if (nx < 0 || ny < 0 || nx >= WW || ny >= WW) continue;
              if (!clean[(y0 + ny) * N + x0 + nx] || lab[ny * WW + nx] >= 0) continue;
              lab[ny * WW + nx] = id;
              stack.push([nx, ny]);
            }
          }
          comps.push({ id, area, cx0, cy0, cx1, cy1 });
        }
        const usable = comps.filter((cp) => {
          const cw = cp.cx1 - cp.cx0 + 1, ch = cp.cy1 - cp.cy0 + 1;
          const touches = cp.cx0 === 0 || cp.cy0 === 0 || cp.cx1 === WW - 1 || cp.cy1 === WW - 1;
          const lineLike = touches && ((cw > WW * 0.6 && ch <= WW * 0.12) || (ch > WW * 0.6 && cw <= WW * 0.12));
          return !lineLike;
        });
        if (!usable.length) continue;
        const amax = Math.max(...usable.map((cp) => cp.area));
        const keep = new Set(usable.filter((cp) => cp.area >= amax * 0.3).map((cp) => cp.id));
        let n = 0, bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1;
        const inkVals = [];
        for (let y = 0; y < WW; y++) for (let x = 0; x < WW; x++) {
          if (!keep.has(lab[y * WW + x])) continue;
          n++;
          inkVals.push(gray[(y0 + y) * N + x0 + x]);
          if (x < bx0) bx0 = x; if (x > bx1) bx1 = x;
          if (y < by0) by0 = y; if (y > by1) by1 = y;
        }
        const bw = bx1 - bx0 + 1, bh = by1 - by0 + 1;
        // 数字がマスに比べて小さい盤（スマホアプリの画面など）も読む（ver.299）。
        // ふつうの大きさ（高さがマスの25%以上）はそのまま。小さいもの（12%以上）は、
        // 候補の小さなメモ書き（マスの隅に寄る）を拾わないよう、マスのまん中にあるものだけ
        if (bh < CS * 0.12 || n < bw * bh * 0.15 || n < 20) continue;
        const small = bh < CS * 0.25;
        if (small) {
          const mx = (bx0 + bx1) / 2 - WW / 2, my = (by0 + by1) / 2 - WW / 2;
          if (Math.abs(mx) > CS * 0.2 || Math.abs(my) > CS * 0.2) continue;
        } else if (n < WW * WW * 0.02) continue;
        const dig = document.createElement("canvas");
        dig.width = bw; dig.height = bh;
        const dctx = dig.getContext("2d");
        const im = dctx.createImageData(bw, bh);
        for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
          const v = keep.has(lab[(by0 + y) * WW + bx0 + x]) ? 0 : 255;
          const o = (y * bw + x) * 4;
          im.data[o] = im.data[o + 1] = im.data[o + 2] = v;
          im.data[o + 3] = 255;
        }
        dctx.putImageData(im, 0, 0);
        // このマスの「紙の明るさ」と「文字の濃さ」の差（コントラスト）を測る
        const region = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) region.push(gray[y * N + x]);
        region.sort((a, b) => a - b);
        inkVals.sort((a, b) => a - b);
        const paper = region[Math.floor(region.length * 0.85)];
        const contrast = paper - inkVals[Math.floor(inkVals.length / 2)];
        jobs.push({ r, c, dig, bw, bh, contrast, small });
      }
      // 小さい字は、盤のほかの数字と比べてもはっきり小さければ（大きな数字の横の候補メモなど）読まない
      if (jobs.some((j) => j.small)) {
        const hs = jobs.map((j) => j.bh).sort((a, b) => a - b);
        const medH = hs[hs.length >> 1];
        for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].small && jobs[i].bh < medH * 0.6) jobs.splice(i, 1);
      }
      // 薄い鉛筆メモなどを拾わないよう、コントラストの弱いマスを空きマス扱いにする。
      // 盤全体が薄い（全部鉛筆書きなど）場合は、基準を全体の濃さに合わせて緩める
      if (jobs.length) {
        const cs = jobs.map((j) => j.contrast).sort((a, b) => a - b);
        const med = cs[Math.floor(cs.length / 2)];
        const gate = med >= 130 ? 100 : med * 0.55;
        for (let i = jobs.length - 1; i >= 0; i--) if (jobs[i].contrast < gate) jobs.splice(i, 1);
      }
      // 数字専用のAIモデルで全マスをまとめて読む（端末の中で処理する）
      photoStatus.textContent = "AIモデルで読み取り中です…";
      const session = await loadDigitModel();
      const result = new Array(81).fill("0");
      const unsure = [];
      lastOcrSamples = {};
      lastRescued = 0;
      if (jobs.length) {
        const batch = new Float32Array(jobs.length * 28 * 28);
        jobs.forEach((j, i) => batch.set(digitInput(j), i * 28 * 28));
        const input = new ort.Tensor("float32", batch, [jobs.length, 1, 28, 28]);
        const out = await session.run({ input });
        const logits = out.logits.data;
        const embeds = out.embed ? out.embed.data : null;
        // まずCNNだけで全マスを読む
        jobs.forEach((j, i) => {
          const probs = [];
          let mx = -Infinity;
          for (let k = 0; k < 9; k++) mx = Math.max(mx, logits[i * 9 + k]);
          let sum = 0;
          for (let k = 0; k < 9; k++) { probs[k] = Math.exp(logits[i * 9 + k] - mx); sum += probs[k]; }
          for (let k = 0; k < 9; k++) probs[k] /= sum;
          j.probs = probs;
          if (embeds) {
            j.embed = Array.from(embeds.slice(i * 96, i * 96 + 96));
            // 手書き学習用に特徴ベクトルを控えておく（登録完了時に正解と一緒に覚える）
            lastOcrSamples[j.r + "," + j.c] = j.embed;
          }
        });
        // 盤内で自信を持って読めたマスから、その盤のフォントの原型を作る。
        // 書き手プロファイルの原型があれば、両方を合わせて補正する
        const fontProtos = embeds ? boardFontPrototypes(jobs) : {};
        const protos = mergeProtos(writerPrototypes(writerActiveProfile()), fontProtos);
        let rescued = 0;
        jobs.forEach((j) => {
          // 確率がいちばん高い数字を答えにし、2番目との差が小さいときは「要確認」の印を付ける
          let finalProbs = j.probs;
          if (j.embed) {
            const adjusted = protosAdjust(j.embed, j.probs, protos);
            if (adjusted) finalProbs = adjusted;
          }
          const top = (ps) => {
            let b1 = -1, b2 = -1, d1 = 0;
            for (let k = 0; k < 9; k++) {
              const p = ps[k];
              if (p > b1) { b2 = b1; b1 = p; d1 = k; } else if (p > b2) b2 = p;
            }
            return { b1, b2, d1 };
          };
          const before = top(j.probs);
          const after = top(finalProbs);
          result[j.r * 9 + j.c] = String(after.d1 + 1);
          j.final = finalProbs;
          const unsureNow = after.b1 < 0.9 || after.b1 - after.b2 < 0.3;
          if (unsureNow) unsure.push(j);
          else if (before.b1 < 0.9 || before.b1 - before.b2 < 0.3) rescued++;
        });
        lastRescued = rescued;
      }
      const miss = 0;
      // 自信のないマスは、2番目以降の読み方も試して、唯一解になる読み方を探す
      let fixed = null;
      if (unsure.length) {
        photoStatus.textContent = "唯一解になる読み方を探しています…";
        await new Promise((r) => setTimeout(r, 30));
        fixed = findUniqueReading(result, unsure);
      }
      if (board.dataset.mode !== "register") return;
      clearBoard();
      let n = 0;
      result.forEach((v, i) => {
        if (v === "0") return;
        const c = cellAt(Math.floor(i / 9), i % 9);
        c.dataset.value = v;
        c.querySelector(".big").textContent = v;
        c.classList.add("fixed");
        n++;
      });
      for (const j of unsure) cellAt(j.r, j.c).classList.add("ocr-unsure");
      // 唯一解になる読み方が見つかったら黙って直す（？の枠は残す。「戻る」で元の読みに戻せる）
      if (fixed && fixed.length) {
        undoStack.push(snapshot());
        undoBtn.disabled = false;
        for (const f of fixed) {
          const c = cellAt(f.r, f.c);
          c.dataset.value = f.to;
          c.querySelector(".big").textContent = f.to;
        }
      }
      markConflicts();
      const writerProfile = writerActiveProfile();
      photoStatus.textContent = `${n} マスを読み取りました` + (miss ? `（読めなかったマスが ${miss} か所あります）` : "") + "。"
        + (unsure.length ? `オレンジの枠の ${unsure.length} マスは読み取りに自信がありません。特に写真とよく見比べてください。` : "")
        + "間違いがあれば直してから「問題登録完了」を押してください。"
        + (lastRescued ? `${lastRescued} マスは、盤のほかの数字から推定したフォントで読み直しました。` : "")
        + (writerProfile && n ? `登録が完了すると、この字を書き手「${writerProfile.name}」の特徴として覚えます。` : "");
      if (unsure.length) photoStatus.classList.add("warn");
    } catch (e) {
      photoStatus.classList.add("err");
      photoStatus.textContent = "読み取りの準備ができませんでした。インターネットにつながっているか確かめて、もう一度試してください。";
    } finally {
      photoBox.classList.remove("busy");
    }
  });

  // 自信のないマスの読み方の組み合わせを、確からしい順に唯一解チェックにかける。
  // 今の読みで唯一解なら []、唯一解になる組み合わせがあればその直し方 [{r,c,from,to}]、無ければ null
  function findUniqueReading(result, unsure) {
    const base = result.map(Number);
    const eng = engine();
    if (eng.count(base, 2) === 1) return [];
    const MAX_COMBOS = 2000, MAX_MS = 1500;
    // マスごとの候補：確からしさ5%以上を上位3つまで（1番目は必ず入る）
    let cells = unsure.map((j) => {
      const ps = j.final || j.probs;
      const opts = [...Array(9).keys()].sort((x, y) => ps[y] - ps[x]).slice(0, 3)
        .filter((k, i) => i === 0 || ps[k] >= 0.05).map((k) => ({ d: k + 1, lp: Math.log(Math.max(ps[k], 1e-9)) }));
      return { i: j.r * 9 + j.c, opts };
    }).filter((x) => x.opts.length > 1);
    if (!cells.length) return null;
    // 組み合わせが多すぎるときは、いちばん確からしさの低い候補から外していく
    const total = () => cells.reduce((m, x) => m * x.opts.length, 1);
    while (total() > MAX_COMBOS) {
      let w = null;
      for (const x of cells) if (x.opts.length > 1 && (!w || x.opts[x.opts.length - 1].lp < w.opts[w.opts.length - 1].lp)) w = x;
      w.opts.pop();
    }
    cells = cells.filter((x) => x.opts.length > 1);
    if (!cells.length) return null;
    let combos = [{ pick: [], lp: 0 }];
    for (const x of cells) combos = combos.flatMap((c) => x.opts.map((o, k) => ({ pick: [...c.pick, k], lp: c.lp + o.lp })));
    combos.sort((a, b) => b.lp - a.lp);
    const t0 = performance.now();
    for (const c of combos) {
      if (performance.now() - t0 > MAX_MS) break;
      if (c.pick.every((k) => k === 0)) continue;
      const g = base.slice();
      cells.forEach((x, n) => { g[x.i] = x.opts[c.pick[n]].d; });
      if (eng.count(g, 2) !== 1) continue;
      return cells.filter((x) => g[x.i] !== base[x.i])
        .map((x) => ({ r: Math.floor(x.i / 9), c: x.i % 9, from: String(base[x.i]), to: String(g[x.i]) }));
    }
    return null;
  }

  function showRegister() {
    setPauseLock(false);
    clearUndo();
    undoBtn.hidden = false;
    photoStatus.classList.remove("err", "warn");
    photoStatus.textContent = photoHint;
    prompt.textContent = "問題を登録してください";
    note.textContent = registerNote;
    nameField.hidden = false;
    pname.value = currentName;
    edit.hidden = true;
    reset.hidden = true;
    replayBtn.hidden = true;
    saveSolvedBtn.hidden = true; document.getElementById("share-solved").hidden = true;
    stopReplay();
    confirmBox.hidden = true;
    done.hidden = false;
    regCancel.hidden = false;
    exportCur.hidden = true;
    saveProgress.hidden = true;
    snapOpen.hidden = true;
    closeSnapUI();
    hintBtn.hidden = true;
    document.getElementById("check").hidden = true;
    document.getElementById("hint-menu").hidden = true;
    viewBtn.hidden = true;
    document.getElementById("view-menu").hidden = true;
    workMsg.textContent = "";
    updatePhoto();
  }

