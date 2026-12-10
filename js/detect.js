// Identify page: preprocessing identical to training (EXIF-aware decode -> centre-crop very tall/wide photos
// to 3:4 -> letterbox to 224 with ImageNet-mean padding), ONNX inference in the browser, Grad-CAM overlays.
import { ICONS, SECTIONS, loadKB, byName, isPoisonous, esc, renderSections, getScans, addScan, enableTilt, registerSW, getServer, serverURL } from "./common.js";

// ---- decision thresholds (edit here to make the app stricter or looser)
export const CONFIG = {
  IDENTIFIED_MIN: 0.70,  // top probability needed to name the plant
  MARGIN_MIN: 0.25,      // ...and its lead over the 2nd guess
  NO_MATCH_MAX: 0.15,    // best match below this = no real similarity -> "couldn't recognize" (random guessing = 1/15 = 6.7%)
  SMALL_LONG_SIDE: 1000, // warn if the photo's longest side is below this (test accuracy fell from 99.3% to 95.5% on such images)
  BLUR_MIN: 100,         // Laplacian variance below this -> "looks blurry" (same rule as the dataset cleaning)
};
const SIZE = 224, PAD = [124, 116, 104], EXTREME = 1.5;
const $ = (s) => document.querySelector(s);

let session = null, classes = null, kb = null, last = null;

// ---------- model ----------
async function getSession() {
  if (session) return session;
  ort.env.wasm.wasmPaths = new URL("vendor/ort/", location.href).href;
  ort.env.wasm.numThreads = 1;
  [classes, session] = await Promise.all([
    fetch("model/classes.json").then((r) => r.json()),
    ort.InferenceSession.create("model/searchplant_mnv3.onnx", { executionProviders: ["wasm"], graphOptimizationLevel: "all" }),
  ]);
  return session;
}

// ---------- preprocessing ----------
function loadImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => res({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("This file could not be opened as an image.")); };
    img.src = url;   // modern browsers apply the EXIF rotation when decoding
  });
}

function cropBox(w, h) {           // centre-crop very tall/wide photos to 3:4 (same rule as training)
  if (Math.max(w, h) / Math.min(w, h) <= EXTREME) return { sx: 0, sy: 0, sw: w, sh: h };
  const t = Math.round(Math.min(w, h) * 4 / 3);
  return h > w ? { sx: 0, sy: Math.floor((h - t) / 2), sw: w, sh: t } : { sx: Math.floor((w - t) / 2), sy: 0, sw: t, sh: h };
}

function resizeHQ(src, sx, sy, sw, sh, tw, th) {   // step-down resize so large photos are averaged, not aliased
  let c = document.createElement("canvas"), cw = sw, ch = sh;
  c.width = cw; c.height = ch; c.getContext("2d").drawImage(src, sx, sy, sw, sh, 0, 0, cw, ch);
  while (cw / 2 >= tw && ch / 2 >= th) {
    const n = document.createElement("canvas"); n.width = Math.round(cw / 2); n.height = Math.round(ch / 2);
    const g = n.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, n.width, n.height);
    c = n; cw = n.width; ch = n.height;
  }
  const out = document.createElement("canvas"); out.width = tw; out.height = th;
  const g = out.getContext("2d"); g.imageSmoothingQuality = "high"; g.drawImage(c, 0, 0, tw, th);
  return out;
}

function preprocess(img) {
  const W = img.naturalWidth, H = img.naturalHeight, box = cropBox(W, H);
  const scale = SIZE / Math.max(box.sw, box.sh);
  const nw = Math.max(1, Math.round(box.sw * scale)), nh = Math.max(1, Math.round(box.sh * scale));
  const ox = Math.floor((SIZE - nw) / 2), oy = Math.floor((SIZE - nh) / 2);
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = SIZE;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.fillStyle = `rgb(${PAD})`; g.fillRect(0, 0, SIZE, SIZE);
  g.drawImage(resizeHQ(img, box.sx, box.sy, box.sw, box.sh, nw, nh), ox, oy);
  const px = g.getImageData(0, 0, SIZE, SIZE).data, data = new Float32Array(3 * SIZE * SIZE), A = SIZE * SIZE;
  for (let i = 0; i < A; i++) { data[i] = px[i * 4]; data[A + i] = px[i * 4 + 1]; data[2 * A + i] = px[i * 4 + 2]; }
  return { tensor: new ort.Tensor("float32", data, [1, 3, SIZE, SIZE]), px, box, content: { ox, oy, nw, nh }, W, H };
}

function quality(px, content, W, H) {
  const warn = [], { ox, oy, nw, nh } = content, gray = new Float32Array(nw * nh);
  let sum = 0;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const i = ((oy + y) * SIZE + ox + x) * 4, v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
    gray[y * nw + x] = v; sum += v;
  }
  const mean = sum / gray.length;
  let lsum = 0, lsq = 0, n = 0;
  for (let y = 1; y < nh - 1; y++) for (let x = 1; x < nw - 1; x++) {
    const k = y * nw + x, l = -4 * gray[k] + gray[k - 1] + gray[k + 1] + gray[k - nw] + gray[k + nw];
    lsum += l; lsq += l * l; n++;
  }
  const lapVar = n ? lsq / n - (lsum / n) ** 2 : 0;
  if (Math.max(W, H) < CONFIG.SMALL_LONG_SIDE) warn.push(["Small image", `This photo is only ${W}×${H} px. Small images are identified less reliably — a full-size camera photo works best.`]);
  if (mean < 40) warn.push(["Too dark", "Try again in daylight or with more light on the leaves."]);
  if (mean > 215) warn.push(["Too bright", "The photo looks over-exposed. Avoid direct glare on the leaves."]);
  if (lapVar < CONFIG.BLUR_MIN) warn.push(["Looks blurry", "Hold the phone steady and tap the leaf to focus before taking the photo."]);
  return warn;
}

// ---------- Grad-CAM rendering ----------
function turbo(t) {   // Turbo colour map (polynomial approximation), t in [0,1] -> [r,g,b]
  t = Math.min(1, Math.max(0, t));
  const r = 34.61 + t * (1172.33 - t * (10793.56 - t * (33300.12 - t * (38394.49 - t * 14825.05))));
  const g = 23.31 + t * (557.33 + t * (1225.33 - t * (3574.96 - t * (1073.77 + t * 707.56))));
  const b = 27.2 + t * (3211.1 - t * (15327.97 - t * (27814 - t * (22569.18 - t * 6838.66))));
  return [r, g, b].map((v) => Math.max(0, Math.min(255, v)));
}

function drawStage(view, alpha) {
  const { photoCanvas, stage, cams, content } = last;
  const g = stage.getContext("2d"), w = stage.width, h = stage.height;
  g.drawImage(photoCanvas, 0, 0, w, h);
  if (view === "original") return;
  const cam = cams[view], lo = Math.min(...cam), hi = Math.max(...cam), rng = hi - lo || 1;
  const photo = g.getImageData(0, 0, w, h), out = photo.data;
  for (let v = 0; v < h; v++) {
    const yy = content.oy + ((v + 0.5) / h) * content.nh, gy = Math.min(6, Math.max(0, yy / 32 - 0.5));
    const y0 = Math.floor(gy), y1 = Math.min(6, y0 + 1), fy = gy - y0;
    for (let u = 0; u < w; u++) {
      const xx = content.ox + ((u + 0.5) / w) * content.nw, gx = Math.min(6, Math.max(0, xx / 32 - 0.5));
      const x0 = Math.floor(gx), x1 = Math.min(6, x0 + 1), fx = gx - x0;
      const val = (cam[y0 * 7 + x0] * (1 - fx) + cam[y0 * 7 + x1] * fx) * (1 - fy) + (cam[y1 * 7 + x0] * (1 - fx) + cam[y1 * 7 + x1] * fx) * fy;
      const [r, gg, b] = turbo((val - lo) / rng), i = (v * w + u) * 4;
      out[i] = (1 - alpha) * out[i] + alpha * r; out[i + 1] = (1 - alpha) * out[i + 1] + alpha * gg; out[i + 2] = (1 - alpha) * out[i + 2] + alpha * b;
    }
  }
  g.putImageData(photo, 0, 0);
}

// ---------- UI ----------
const pct = (p) => `${(p * 100).toFixed(1)}%`;
function ring(p, colour) {
  const r = 46, c = 2 * Math.PI * r;
  return `<div class="ring"><svg viewBox="0 0 112 112"><circle cx="56" cy="56" r="${r}" fill="none" stroke="#e9e1cf" stroke-width="12"/>
    <circle cx="56" cy="56" r="${r}" fill="none" stroke="${colour}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - p)}"/></svg>
    <div class="val">${Math.round(p * 100)}%<small>CONFIDENCE</small></div></div>`;
}
const alertBox = (title, text, warn = false) => `<div class="alert ${warn ? "warn" : ""}">${ICONS.warn}<div><b>${esc(title)}</b>${esc(text)}</div></div>`;

function setStatus(html) { $("#status").innerHTML = html; }

async function analyse(file) {
  if (!file) return;
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif|bmp|gif)$/i.test(file.name)) { setStatus("Please choose an image file."); return; }
  setStatus('<span class="spinner"></span>Reading the photo…');
  try {
    const srv = await getServer();
    const { img, url } = await loadImage(file);
    kb = kb || await loadKB();
    const pre = preprocess(img);            // also gives the display crop and letterbox position
    let top, state, ms, cams, warns, remote = null;
    if (srv) {
      setStatus('<span class="spinner"></span>Analysing on the research server (Kaggle)…');
      const fd = new FormData(); fd.append("file", file, file.name || "photo.jpg");
      const r = await fetch(serverURL("/api/predict"), { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.detail || `server error ${r.status}`);
      ({ top, state, ms } = j); cams = { gradcam: j.gradcam, gradcampp: j.gradcampp }; warns = j.warnings; remote = j;
    } else {
      await getSession(); setStatus('<span class="spinner"></span>Analysing on this device…');
      const t0 = performance.now();
      const out = await session.run({ image: pre.tensor });
      ms = performance.now() - t0;
      const probs = Array.from(out.probs.data), order = probs.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]);
      top = order.slice(0, 3).map(([p, i]) => ({ name: classes[i], p }));
      state = top[0].p >= CONFIG.IDENTIFIED_MIN && top[0].p - top[1].p >= CONFIG.MARGIN_MIN ? "identified" : top[0].p >= CONFIG.NO_MATCH_MAX ? "unsure" : "unknown";
      cams = { gradcam: Array.from(out.gradcam.data), gradcampp: Array.from(out.gradcampp.data) };
      warns = quality(pre.px, pre.content, pre.W, pre.H);
    }

    // display photo = exactly the region the model saw (after the 3:4 crop), at screen resolution
    const dispW = Math.min(720, pre.box.sw), dispH = Math.round(dispW * pre.box.sh / pre.box.sw);
    const photoCanvas = resizeHQ(img, pre.box.sx, pre.box.sy, pre.box.sw, pre.box.sh, dispW, dispH);
    URL.revokeObjectURL(url);
    const stage = document.createElement("canvas"); stage.width = dispW; stage.height = dispH; stage.getContext("2d", { willReadFrequently: true });
    last = { photoCanvas, stage, content: pre.content, cams, top, state, ms, warns, remote, limeImg: null };

    const thumb = resizeHQ(photoCanvas, 0, 0, dispW, dispH, 160, Math.round(160 * dispH / dispW)).toDataURL("image/jpeg", 0.7);
    last.thumb = thumb;
    if (state !== "unknown") addScan({ plant: top[0].name, p: top[0].p, state, thumb, time: Date.now() });
    renderResult(state === "unknown" ? null : top[0].name);
    renderRecent();
    setStatus(remote ? `Done in ${Math.round(ms)} ms · ${esc(remote.computed_on)}` : `Done in ${Math.round(ms)} ms on this device.`);
  } catch (e) {
    console.error(e);
    setStatus(`<span style="color:var(--danger)">Error. Can't identify — ${esc(e.message || "something went wrong")}</span>`);
  }
}

function renderResult(shownPlant) {
  const { top, state, warns } = last, res = $("#result");
  res.hidden = false;
  const stageHTML = `<div class="slab stage">
      <div class="stage-top"><span class="mono">Your photo${state === "unknown" ? "" : " · what the model looked at"}</span>
        ${state === "unknown" ? "" : `<div class="seg" role="group" aria-label="Explanation view">
          <button data-view="original" aria-pressed="false">Photo</button><button data-view="gradcam" aria-pressed="true">Grad-CAM</button><button data-view="gradcampp" aria-pressed="false">Grad-CAM++</button>${last.remote ? '<button data-view="lime" aria-pressed="false">LIME</button>' : ""}</div>`}
      </div>
      <div class="photo-wrap" id="photoWrap"></div>
      ${state === "unknown" ? "" : `<div class="legend"><span>low</span><span class="ramp"></span><span>high influence</span>
        <label>Overlay <input type="range" id="alpha" min="0" max="0.85" step="0.05" value="0.45"></label></div>
        <p class="xai-note">Warm areas are the parts of the photo that pushed the model towards <b>${esc(top[0].name)}</b>. Good results focus on the leaves, not the background.</p>`}
    </div>`;

  let verdict;
  if (state === "unknown") {
    const weak = top.map((t) => `<div class="bar" style="opacity:.6;cursor:default"><span>${esc(t.name)}</span><span class="track"><span class="fill" style="width:${(t.p * 100).toFixed(1)}%;background:var(--muted)"></span></span><span class="pct">${pct(t.p)}</span></div>`).join("");
    verdict = `<div class="slab unknown"><span class="mono">No match</span><h2>Error — couldn't recognize this photo.</h2>
      <p>It has no real similarity to any of the 15 plants SearchPlant knows.</p>
      <div class="bars" style="text-align:left;margin:12px 0">${weak}</div>
      <ul><li>Photograph the <b>leaves</b> up close, not flowers or the whole garden.</li><li>Use daylight and keep the photo sharp.</li><li>SearchPlant only knows these 15 medicinal plants.</li></ul>
      <div class="actions" style="justify-content:center"><a class="btn primary" href="#scan">Try another photo</a></div></div>`;
  } else {
    const rec = byName(kb, shownPlant), main = top[0];
    const colour = state === "identified" ? "#2f4a3a" : main.p >= 0.4 ? "#d99a2b" : "#b8532f";
    const toxic = top.slice(0, 2).map((t) => byName(kb, t.name)).filter(isPoisonous);
    const bars = top.map((t) => `<button class="bar" data-pick="${esc(t.name)}" title="Show ${esc(t.name)}"><span>${esc(t.name)}</span><span class="track"><span class="fill" style="width:${(t.p * 100).toFixed(1)}%"></span></span><span class="pct">${pct(t.p)}</span></button>`).join("");
    verdict = `<div class="slab verdict" data-tilt>
      <div class="verdict-head">${ring(main.p, colour)}
        <div><span class="mono">${state === "identified" ? `Identified · ${Math.round(main.p * 100)}% sure` : `Possible match · ${Math.round(main.p * 100)}% similar`}</span>
          <h2>${esc(rec.Dataset_Class_Name)}</h2>
          <div class="sci">${esc(rec.Scientific_Name)}</div>
          <div class="bn-name bn">${esc(rec.Bangla_Name)}</div></div></div>
      <div class="label-row"><span class="chip">${esc(rec.Family)}</span><span class="chip ${isPoisonous(rec) ? "red" : /^Edible/.test(rec.Edible_Status) ? "green" : "amber"}">${esc(rec.Edible_Status)}</span>
        ${shownPlant !== main.name ? `<span class="chip amber">You picked this plant</span>` : ""}</div>
      ${toxic.map((r) => alertBox(`${r.Dataset_Class_Name} is poisonous`, r.Dataset_Class_Name === shownPlant ? " Do not eat, drink or smoke any part of it. Keep it away from children and pets." : " It is one of the closest matches for this photo — be careful until you are certain.")).join("")}
      ${state === "unsure" ? alertBox(`Low confidence — ${pct(main.p)} similar to ${main.name}`, " This is the closest match, but not a sure one. Compare the leaf cues below, tap another match, or try a clearer photo of the leaves.", true) : ""}
      ${warns.map(([t, d]) => alertBox(t, " " + d, true)).join("")}
      <div><span class="mono">Top matches</span><div class="bars" style="margin-top:8px">${bars}</div></div>
      <div class="actions">
        <a class="btn primary" href="chat.html?plant=${encodeURIComponent(rec.Dataset_Class_Name)}">${ICONS.chat}Ask about ${esc(rec.Dataset_Class_Name)}</a>
        <button class="btn" id="saveCard">${ICONS.download}Save result</button>
        <a class="btn ghost" href="#scan">New photo</a></div>
      <p class="xai-note">${last.remote ? `Computed on the research server: ${esc(last.remote.computed_on)} · ${Math.round(last.ms)} ms` : `${ICONS.lock.replace("<svg", '<svg style="width:14px;display:inline;vertical-align:-2px"')} Analysed on this device in ${Math.round(last.ms)} ms`} · general information, not medical advice.</p>
    </div>`;
  }
  res.className = state === "unknown" ? "result" : "result";
  res.innerHTML = stageHTML + verdict;
  $("#photoWrap").appendChild(last.stage);
  last.view = state === "unknown" ? "original" : "gradcam"; last.alpha = 0.45;
  drawStage(last.view, last.alpha);

  res.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => {
    res.querySelectorAll("[data-view]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    last.view = b.dataset.view;
    if (last.view === "lime") showLime(); else { showCanvas(); drawStage(last.view, last.alpha); }
  }));
  const a = $("#alpha"); if (a) a.addEventListener("input", () => { last.alpha = +a.value; drawStage(last.view, last.alpha); });
  res.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => { renderResult(b.dataset.pick); }));
  const sv = $("#saveCard"); if (sv) sv.addEventListener("click", () => saveCard(shownPlant));
  enableTilt(res);

  const nav = $("#secNav"), grid = $("#sections");
  if (state === "unknown") { nav.hidden = grid.hidden = true; }
  else { renderSections(byName(kb, shownPlant), nav, grid); nav.hidden = grid.hidden = false; }
  res.scrollIntoView({ behavior: "smooth", block: "start" });
}

function showCanvas() {
  const wrap = $("#photoWrap"); if (!wrap.contains(last.stage)) { wrap.innerHTML = ""; wrap.appendChild(last.stage); }
}
async function showLime() {
  const wrap = $("#photoWrap");
  if (!last.limeImg) {
    wrap.innerHTML = `<div class="status" style="padding:60px 10px"><span class="spinner"></span>Computing LIME on the research server (500 samples)…</div>`;
    try {
      const r = await fetch(serverURL(`/api/lime/${last.remote.id}`)); const j = await r.json();
      if (!r.ok) throw new Error(j.detail || r.status);
      last.limeImg = j.image;
    } catch (e) { wrap.innerHTML = `<p class="status">LIME failed: ${esc(e.message)}</p>`; return; }
  }
  if (last.view === "lime") wrap.innerHTML = `<img class="lime-img" src="${last.limeImg}" alt="LIME explanation: yellow outlines mark the image regions that most support the prediction">`;
}

async function renderResearch() {
  const srv = await getServer(), box = $("#research"); if (!srv || !box) return;
  try {
    const d = await (await fetch(serverURL("/api/research"))).json(), p = d.proposed || {};
    const f = (v, n = 2) => (v == null || isNaN(v) ? "–" : (+v * 100).toFixed(n) + "%");
    const kpi = (label, val) => `<div class="kpi"><b>${val}</b><span>${label}</span></div>`;
    const rows = (d.leaderboard || []).map((r) => `<tr class="${r.Model === "MobileNetV3-Large" ? "me" : ""}"><td>${esc(r.Model)}</td><td>${esc(r.Family || "")}</td><td>${f(r.Accuracy)}</td><td>${f(r["Macro F1-score"])}</td><td>${(+r["Matthews Correlation Coefficient (MCC)"]).toFixed(4)}</td><td>${(+r["Parameters (M)"]).toFixed(1)}</td><td>${(+r["Inference latency, single image (ms)"]).toFixed(1)}</td></tr>`).join("");
    box.innerHTML = `<span class="mono">Live from the research notebook · ${esc(d.model_file)} · best epoch ${d.best_epoch}</span>
      <h3>The model behind SearchPlant</h3>
      <p>Proposed model: <b>MobileNetV3-Large</b>, chosen from 10 CNN, Transformer and hybrid baselines. Test set: ${d.splits?.test ?? "–"} images never seen in training${d.splits?.train ? `; ${d.splits.train} training images (after balancing)` : ""}.</p>
      <div class="kpis">${kpi("Accuracy", f(p.Accuracy))}${kpi("Macro F1", f(p["Macro F1-score"]))}${kpi("MCC", p["Matthews Correlation Coefficient (MCC)"] != null ? (+p["Matthews Correlation Coefficient (MCC)"]).toFixed(4) : "–")}${kpi("Cohen's κ", p["Cohen's Kappa"] != null ? (+p["Cohen's Kappa"]).toFixed(4) : "–")}${kpi("ROC-AUC", p["ROC-AUC (macro, one-vs-rest)"] != null ? (+p["ROC-AUC (macro, one-vs-rest)"]).toFixed(4) : "–")}${kpi("Parameters", p["Parameters (M)"] != null ? (+p["Parameters (M)"]).toFixed(1) + " M" : "–")}</div>
      ${rows ? `<div class="table-wrap"><table class="lb"><thead><tr><th>Model</th><th>Family</th><th>Accuracy</th><th>Macro F1</th><th>MCC</th><th>Params (M)</th><th>Latency (ms)</th></tr></thead><tbody>${rows}</tbody></table></div>` : ""}`;
    box.hidden = false;
  } catch { /* panel is optional */ }
}

function renderRecent() {
  const scans = getScans(), box = $("#recent");
  if (!scans.length) { box.hidden = true; return; }
  box.hidden = false;
  $("#recentRow").innerHTML = scans.map((s, i) => `<button class="slab thumb lift" data-i="${i}"><img src="${s.thumb}" alt=""><b>${esc(s.plant)}</b><span>${Math.round(s.p * 100)}% · ${new Date(s.time).toLocaleDateString()}</span></button>`).join("");
  box.querySelectorAll("[data-i]").forEach((b) => b.addEventListener("click", async () => {
    kb = kb || await loadKB();
    const s = scans[+b.dataset.i], nav = $("#secNav"), grid = $("#sections");
    renderSections(byName(kb, s.plant), nav, grid); nav.hidden = grid.hidden = false;
    nav.scrollIntoView({ behavior: "smooth" });
  }));
}

async function saveCard(plant) {
  const rec = byName(kb, plant), W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d");
  await document.fonts?.ready;
  g.fillStyle = "#f2ecdf"; g.fillRect(0, 0, W, H);
  g.strokeStyle = "rgba(23,36,30,.06)"; for (let x = 0; x < W; x += 36) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); } for (let y = 0; y < H; y += 36) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
  const pw = 880, ph = Math.min(820, Math.round(pw * last.stage.height / last.stage.width)), px = 100, py = 90;
  g.fillStyle = "#17241e"; g.fillRect(px + 12, py + 12, pw, ph); g.drawImage(last.stage, px, py, pw, ph); g.lineWidth = 4; g.strokeRect(px, py, pw, ph);
  let y = py + ph + 90;
  g.fillStyle = "#17241e"; g.font = "600 64px Fraunces, Georgia, serif"; g.fillText(rec.Dataset_Class_Name, px, y);
  g.font = "italic 32px Fraunces, Georgia, serif"; g.fillStyle = "#3c4a42"; g.fillText(rec.Scientific_Name.slice(0, 52), px, y += 52);
  g.font = "600 38px 'Hind Siliguri', 'Noto Sans Bengali', sans-serif"; g.fillStyle = "#2f4a3a"; g.fillText(rec.Bangla_Name, px, y += 56);
  g.font = "500 26px 'IBM Plex Mono', monospace"; g.fillStyle = "#17241e";
  g.fillText(`CONFIDENCE ${(last.top.find((t) => t.name === plant)?.p * 100 || 0).toFixed(1)}%  ·  ${new Date().toLocaleDateString()}`, px, y += 60);
  g.font = "600 30px 'IBM Plex Sans', sans-serif"; g.fillText("SearchPlant", px, H - 60);
  g.font = "22px 'IBM Plex Sans', sans-serif"; g.fillStyle = "#6b7569"; g.fillText("General information only — not medical advice.", px + 210, H - 60);
  const a = document.createElement("a"); a.download = `SearchPlant-${plant.replace(/\s+/g, "_")}.png`; a.href = c.toDataURL("image/png"); a.click();
}

// ---------- wire up ----------
$("#iconUpload").outerHTML = ICONS.upload; $("#iconCamera").outerHTML = ICONS.camera; $("#lockIcon").innerHTML = ICONS.lock;
for (const id of ["#fileInput", "#cameraInput"]) $(id).addEventListener("change", (e) => { analyse(e.target.files[0]); e.target.value = ""; });

// ---------- in-page camera ----------
// Opening the phone's camera app sends the browser to the background, and Android often closes the tab to free
// memory, so the photo is lost. Here the photo is taken inside the page (getUserMedia); the old file input with
// capture="environment" is only a fallback for browsers without camera access.
let camStream = null, camFacing = "environment";
async function startCamera() {
  camStream = await navigator.mediaDevices.getUserMedia({
    audio: false, video: { facingMode: { ideal: camFacing }, width: { ideal: 1920 }, height: { ideal: 1920 } },
  });
  const v = $("#camVideo"); v.srcObject = camStream; await v.play().catch(() => {});
}
function stopCamera() { camStream?.getTracks().forEach((t) => t.stop()); camStream = null; }
function closeCamera() { stopCamera(); $("#cam").hidden = true; document.body.style.overflow = ""; }
async function openCamera() {
  if (!navigator.mediaDevices?.getUserMedia || !window.isSecureContext) { $("#cameraInput").click(); return; }
  $("#cam").hidden = false; document.body.style.overflow = "hidden";
  try { await startCamera(); }
  catch (e) {
    closeCamera();
    setStatus(e && e.name === "NotAllowedError"
      ? "Camera access was blocked. Allow the camera for this site in your browser settings, or use <b>Upload photo</b>."
      : "The camera could not be started on this device. Please use <b>Upload photo</b>.");
  }
}
$("#cameraBtn").addEventListener("click", openCamera);
$("#camCancel").addEventListener("click", closeCamera);
$("#camFlip").addEventListener("click", async () => {
  camFacing = camFacing === "environment" ? "user" : "environment";
  stopCamera(); try { await startCamera(); } catch { closeCamera(); }
});
$("#camShot").addEventListener("click", () => {
  const v = $("#camVideo"); if (!v.videoWidth) return;
  const c = document.createElement("canvas"); c.width = v.videoWidth; c.height = v.videoHeight;
  c.getContext("2d").drawImage(v, 0, 0);
  c.toBlob((b) => { closeCamera(); if (b) analyse(new File([b], "camera.jpg", { type: "image/jpeg" })); }, "image/jpeg", 0.92);
});
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("#cam").hidden) closeCamera(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && camStream) closeCamera(); });
const drop = $("#drop");
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => analyse(e.dataTransfer.files[0]));
const cube = $("#cube");
if (cube && matchMedia("(hover: hover)").matches) document.addEventListener("mousemove", (e) => {
  const x = e.clientX / innerWidth - .5, y = e.clientY / innerHeight - .5;
  cube.style.transform = `rotateX(${-24 - y * 14}deg) rotateY(${-38 + x * 26}deg)`;
});
enableTilt();
renderRecent();
registerSW();
// warm up the model in the background so the first photo is fast
getServer().then((srv) => {
  renderResearch();
  // phones: load the model only when a photo arrives, so the page stays light while the photo picker is open
  if (!srv && !matchMedia("(pointer: coarse)").matches) (window.requestIdleCallback || setTimeout)(() => getSession().catch((e) => setStatus(`<span style="color:var(--danger)">Could not load the model: ${esc(e.message)}</span>`)));
});
