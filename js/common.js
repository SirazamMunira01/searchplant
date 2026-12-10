// Shared helpers for both pages: knowledge base, section rendering, scan history, small UI bits.
export const ICONS = {
  leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20c0-9 6-15 16-16-1 10-7 16-16 16Z"/><path d="M4 20 14 10"/></svg>',
  tree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22v-7"/><path d="M7 15h10l-3-4h2l-4-5-4 5h2Z"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
  cross: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3h4v7h7v4h-7v7h-4v-7H3v-4h7Z"/></svg>',
  bowl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11h18a9 9 0 0 1-18 0Z"/><path d="M8 7c0-2 2-2 2-4M13 7c0-2 2-2 2-4"/></svg>',
  warn: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2 20h20Z"/><path d="M12 10v4M12 17h.01"/></svg>',
  sprout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21v-9"/><path d="M12 12C12 7 8 5 4 5c0 5 3 7 8 7Z"/><path d="M12 10c0-4 3-6 8-6 0 4-3 6-8 6Z"/></svg>',
  book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h7a3 3 0 0 1 3 3v13a2 2 0 0 0-2-2H4Z"/><path d="M20 4h-4a2 2 0 0 0-2 2"/><path d="M20 4v14h-6"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3v11H4Z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4Z"/></svg>',
  download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v12M7 11l5 5 5-5"/><path d="M4 20h16"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>',
  send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12 20 4l-6 16-3-7Z"/></svg>',
};

export const SECTIONS = [
  { id: "overview", title: "Overview", cls: "sec-overview", icon: "leaf", wide: true,
    fields: [["Scientific_Name", "Scientific name"], ["Bangla_Name", "Bangla name"], ["Other_Common_and_Local_Names", "Other & local names"], ["Plant_Type_Habit", "Plant type"], ["Origin_Native_Region", "Native region"], ["Where_Commonly_Seen", "Where it is seen"]] },
  { id: "identify", title: "How to identify", cls: "sec-identify", icon: "eye", light: true,
    fields: [["Leaf_Identification_Cues", "Leaf cues"], ["Key_Visual_Characteristics", "Visual characteristics"], ["Similar_or_Lookalike_Plants", "Look-alike plants"]] },
  { id: "medicinal", title: "Medicinal use", cls: "sec-medicinal", icon: "cross", light: true,
    fields: [["Medicinal_Qualities", "Medicinal qualities"], ["Target_Ailments_Keywords", "Used for"], ["How_to_Apply_as_Medicine", "How it is used"], ["Parts_Used", "Parts used"], ["Key_Bioactive_Compounds", "Bioactive compounds"], ["Advantages_Benefits", "Advantages"]] },
  { id: "safety", title: "Caution & safety", cls: "sec-safety", icon: "warn", light: true, wide: true,
    fields: [["Side_Effects_and_Toxicity", "Side effects & toxicity"], ["Contraindications_and_Drug_Interactions", "Who should avoid it · drug interactions"], ["Safe_Dosage_and_Usage_Limits", "Dosage & usage limits"], ["Disadvantages_Limitations", "Limitations"]] },
  { id: "food", title: "Food & nutrition", cls: "sec-food", icon: "bowl",
    fields: [["Edible_Status", "Edible?"], ["How_to_Eat_Culinary_Uses", "How it is eaten"], ["Vitamins_and_Nutritional_Value", "Nutrition"]] },
  { id: "grow", title: "Growing & harvest", cls: "sec-grow", icon: "sprout", light: true,
    fields: [["Home_Growing_and_Care", "Growing at home"], ["Seasonality_and_Availability", "Season & availability"], ["Harvesting_and_Storage", "Harvesting & storage"]] },
  { id: "taxonomy", title: "Classification", cls: "sec-taxonomy", icon: "tree",
    fields: [["Kingdom", "Kingdom"], ["Order", "Order"], ["Family", "Family"], ["Genus", "Genus"], ["Species", "Species"]] },
  { id: "evidence", title: "Evidence & sources", cls: "sec-evidence", icon: "book", light: true,
    fields: [["Evidence_Level", "Evidence level"], ["Primary_Trusted_Source_1", "Source 1"], ["Primary_Trusted_Source_2", "Source 2"]] },
];

let _kb = null;
export async function loadKB() {
  if (_kb) return _kb;
  const s = await getServer();
  if (s) try { _kb = await (await fetch(`${s.url}/api/kb`)).json(); return _kb; } catch { /* fall back to the bundled copy */ }
  _kb = await (await fetch("data/kb.json")).json();
  return _kb;
}
export const byName = (kb, name) => kb.find((p) => p.Dataset_Class_Name === name);
export const isPoisonous = (rec) => /poison/i.test(rec?.Edible_Status || "");

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const linkify = (s) => esc(s).replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
const bnWrap = (s) => esc(s).replace(/([ঀ-৿][ঀ-৿\s/]*[ঀ-৿]|[ঀ-৿])/g, '<span class="bn">$1</span>');

// tiny, safe markdown for chatbot answers: **bold**, bullet lists, paragraphs, links
export function md(text) {
  const lines = esc(text).split(/\n/);
  let html = "", inList = false;
  for (let l of lines) {
    l = l.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(https?:\/\/[^\s)]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
    if (/^\s*[-*•]\s+/.test(l)) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${l.replace(/^\s*[-*•]\s+/, "")}</li>`; }
    else { if (inList) { html += "</ul>"; inList = false; } if (l.trim()) html += `<p>${l}</p>`; }
  }
  return html + (inList ? "</ul>" : "");
}

export function sectionCard(rec, sec, index, total) {
  const rows = sec.fields.map(([f, label]) => {
    const v = rec[f]; if (!v) return "";
    const val = f.startsWith("Primary_Trusted_Source") ? linkify(v) : bnWrap(v);
    return `<dt>${esc(label)}</dt><dd>${val}</dd>`;
  }).join("");
  const summary = sec.id === "overview" ? `<p class="summary-text">${bnWrap(rec.RAG_Summary_Text)}</p>` : "";
  return `<article id="sec-${sec.id}" class="slab sec ${sec.cls} ${sec.wide ? "wide" : ""} ${sec.light ? "light-text" : ""}">
      <header>${ICONS[sec.icon]}<h3>${esc(sec.title)}</h3><span class="num mono">§ ${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}</span></header>
      ${summary}<dl>${rows}</dl></article>`;
}

export function renderSections(rec, navEl, gridEl) {
  navEl.innerHTML = SECTIONS.map((s) => `<a href="#sec-${s.id}" class="${s.cls}" style="--c:var(--c)"><i></i>${esc(s.title)}</a>`).join("");
  gridEl.innerHTML = SECTIONS.map((s, i) => sectionCard(rec, s, i, SECTIONS.length)).join("");
}

// ---- scan history (stays in this browser only)
const HKEY = "searchplant.scans.v1";
export function getScans() { try { return JSON.parse(localStorage.getItem(HKEY) || "[]"); } catch { return []; } }
export function addScan(scan) {
  try {
    const all = [scan, ...getScans()].slice(0, 12);
    localStorage.setItem(HKEY, JSON.stringify(all));
  } catch { /* storage full or blocked - history is optional */ }
}

// ---- gentle 3D tilt for elements with [data-tilt]
export function enableTilt(root = document) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(hover: none)").matches) return;
  root.querySelectorAll("[data-tilt]").forEach((el) => {
    el.classList.add("tilt");
    el.addEventListener("mousemove", (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      el.style.transform = `perspective(900px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg) translate(-2px,-2px)`;
    });
    el.addEventListener("mouseleave", () => { el.style.transform = ""; });
  });
}

export function registerSW() {
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ---- research server (the Kaggle notebook). Order: ?server=<url> -> saved URL -> same origin (app served by Kaggle)
const SKEY = "searchplant.server.v1";
let _server;
async function probe(base) {
  try {
    const r = await fetch(`${base.replace(/\/$/, "")}/api/health`, { signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    return j.server === "kaggle" ? { url: base.replace(/\/$/, ""), ...j } : null;
  } catch { return null; }
}
export async function getServer() {
  if (_server !== undefined) return _server;
  const param = new URLSearchParams(location.search).get("server");
  if (param) try { localStorage.setItem(SKEY, param); } catch {}
  let saved = null; try { saved = localStorage.getItem(SKEY); } catch {}
  _server = (param && await probe(param)) || (saved && saved !== param && await probe(saved)) || await probe(location.origin) || null;
  showServerBadge(_server);
  return _server;
}
export function serverURL(path) { return _server ? `${_server.url}${path}` : null; }
function showServerBadge(s) {
  const bar = document.querySelector(".topbar .wrap"); if (!bar || document.getElementById("srvBadge")) return;
  const b = document.createElement("span");
  b.id = "srvBadge"; b.className = "chip srv-badge " + (s ? "green" : "");
  b.title = s ? `Connected to the research notebook on Kaggle (${s.device}, ${s.model})` : "Research notebook offline - using the on-device copy of the model";
  b.innerHTML = `<i class="dot"></i><span>${s ? "Research server · live" : "On-device mode"}</span>`;
  bar.insertBefore(b, bar.querySelector(".nav"));
}
