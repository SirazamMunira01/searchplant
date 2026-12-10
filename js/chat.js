// Ask page: quick browsing with option buttons (straight from the knowledge base, no AI needed)
// and free-text questions answered by /api/chat (retrieval + language model, grounded in the knowledge base).
import { ICONS, SECTIONS, loadKB, byName, esc, md, sectionCard, getScans, registerSW, getServer, serverURL } from "./common.js";

const $ = (s) => document.querySelector(s);
const log = $("#log"), form = $("#form"), q = $("#q");
let kb = [], current = null;
const history = [];

function add(html, who = "bot", extra = "") {
  const div = document.createElement("div");
  div.className = `msg ${who} ${extra}`;
  div.innerHTML = html;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

function setContext(name) {
  current = name;
  $("#ctx").classList.toggle("on", !!name);
  $("#ctxName").innerHTML = name ? `Talking about: <b>${esc(name)}</b>` : "";
  document.querySelectorAll(".plant-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.plant === name)));
}

function topicButtons(name) {
  return `<div class="opts">${SECTIONS.map((s) => `<button class="opt" data-topic="${s.id}" data-plant="${esc(name)}">${esc(s.title)}</button>`).join("")}
    <button class="opt" data-photos="${esc(name)}">My photos</button></div>`;
}

function choosePlant(name) {
  const rec = byName(kb, name); if (!rec) return;
  setContext(name);
  add(esc(name), "user");
  add(`<p><b>${esc(name)}</b> <span class="bn">(${esc(rec.Bangla_Name)})</span> — <i>${esc(rec.Scientific_Name)}</i></p>
       <p>${esc(rec.RAG_Summary_Text)}</p><p>What would you like to see?</p>${topicButtons(name)}`);
}

function showTopic(name, id) {
  const rec = byName(kb, name), i = SECTIONS.findIndex((s) => s.id === id);
  add(`${esc(name)} · ${esc(SECTIONS[i].title)}`, "user");
  const m = add(sectionCard(rec, SECTIONS[i], i, SECTIONS.length), "bot", "sec-msg");
  m.insertAdjacentHTML("beforeend", `<div style="padding:0 14px 12px">${topicButtons(name)}</div>`);
}

function showPhotos(name) {
  add(`Show my photos of ${esc(name)}`, "user");
  const mine = getScans().filter((s) => s.plant === name);
  if (!mine.length) { add(`<p>You haven't scanned <b>${esc(name)}</b> on this device yet.</p><p><a href="./#scan">Scan a photo</a> and it will appear here.</p>`); return; }
  add(`<p>Your ${mine.length} scan${mine.length > 1 ? "s" : ""} identified as <b>${esc(name)}</b>:</p>
       <div class="my-photos">${mine.map((s) => `<img src="${s.thumb}" alt="Your photo of ${esc(name)}, ${Math.round(s.p * 100)}% confidence">`).join("")}</div>`);
}

async function ask(text) {
  add(esc(text), "user");
  // "show me photos of X" is answered from the photos you scanned on this device
  if (/\b(photo|picture|image|pic)s?\b|ছবি/i.test(text)) {
    const hit = kb.find((p) => [p.Dataset_Class_Name, ...p._aliases].some((n) => text.toLowerCase().includes(n.toLowerCase()))) || (current && byName(kb, current));
    if (hit) { log.lastChild.remove(); showPhotos(hit.Dataset_Class_Name); return; }
  }
  const wait = add('<span class="typing"><i></i><i></i><i></i></span>');
  try {
    const srv = await getServer();
    const r = await fetch(srv ? serverURL("/api/chat") : "api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: text, plant: current, history }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    const src = (j.sources || []).map((s) => `<span class="chip">${esc(s.plant)} · ${esc(s.title)}</span>`).join("");
    wait.innerHTML = md(j.answer) + (src ? `<div class="src"><span class="mono" style="align-self:center">Sources</span>${src}</div>` : "")
      + `<div class="mono" style="margin-top:8px;color:var(--muted);font-size:.66rem">${srv ? "Research server (Kaggle)" : "Website"} · ${esc(j.provider || "")}</div>`
      + (j.plant ? topicButtons(j.plant) : "");
    if (j.plants?.length === 1) setContext(j.plants[0]);
    history.push({ role: "user", content: text }, { role: "assistant", content: j.answer });
  } catch (e) {
    wait.innerHTML = `<p>Sorry — the assistant is not reachable right now (${esc(e.message)}). You can still browse the plants with the buttons.</p>`;
  }
  log.scrollTop = log.scrollHeight;
}

log.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.topic) showTopic(b.dataset.plant, b.dataset.topic);
  else if (b.dataset.photos) showPhotos(b.dataset.photos);
  else if (b.dataset.plant) choosePlant(b.dataset.plant);
  else if (b.dataset.ask) ask(b.dataset.ask);
});
form.addEventListener("submit", (e) => { e.preventDefault(); const t = q.value.trim(); if (!t) return; q.value = ""; q.style.height = ""; ask(t); });
q.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
q.addEventListener("input", () => { q.style.height = "auto"; q.style.height = Math.min(140, q.scrollHeight) + "px"; });
$("#ctxClear").addEventListener("click", () => setContext(null));
$("#sendIcon").outerHTML = ICONS.send;

(async () => {
  kb = await loadKB();
  $("#plantList").innerHTML = kb.map((p) => `<button class="plant-btn" data-plant="${esc(p.Dataset_Class_Name)}" aria-pressed="false"><span>${esc(p.Dataset_Class_Name)}</span><span class="bn">${esc(p.Bangla_Name.split(" (")[0])}</span></button>`).join("");
  $("#plantList").addEventListener("click", (e) => { const b = e.target.closest("[data-plant]"); if (b) choosePlant(b.dataset.plant); });
  add(`<p>Hello! I can answer questions about the <b>15 medicinal plants</b> in SearchPlant — uses, cautions, dosage limits, identification and growing — in English or বাংলা.</p>
       <p>Pick a plant, or try one of these:</p>
       <div class="opts">
         <button class="opt" data-ask="Which plants help with cough?">Which plants help with cough?</button>
         <button class="opt" data-ask="Which of the 15 plants are poisonous?">Which plants are poisonous?</button>
         <button class="opt" data-ask="How can I tell Bitter Gourd from Bitter Vine leaves?">Bitter Gourd vs Bitter Vine</button>
         <button class="opt" data-ask="তুলসী কী কী কাজে লাগে?">তুলসী কী কাজে লাগে?</button>
       </div>`);
  const pre = new URLSearchParams(location.search).get("plant");
  if (pre && byName(kb, pre)) choosePlant(pre);
  registerSW();
})();
