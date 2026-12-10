// POST /api/chat  { message, plant?, history? }  ->  { answer, plant, plants, sources, provider }
// Vercel serverless function. API keys live in Vercel "Environment Variables", never in the code.
import { retrieve, banglaName, PLANT_NAMES } from "./_rag.js";

const PROVIDERS = [
  { name: "groq", key: () => process.env.GROQ_API_KEY, url: "https://api.groq.com/openai/v1/chat/completions",
    model: () => process.env.GROQ_MODEL || "openai/gpt-oss-120b" },
  { name: "gemini", key: () => process.env.GEMINI_API_KEY, url: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    model: () => process.env.GEMINI_MODEL || "gemini-3.5-flash-lite" },
];

const SYSTEM = `You are the plant assistant of "SearchPlant", an app about 15 medicinal plants of Bangladesh:
${PLANT_NAMES.join(", ")}.
Rules:
- Answer ONLY from the CONTEXT below. If the context does not contain the answer, say you don't have that information.
- If the question is not about these 15 plants, say politely that you can only answer about them.
- Reply in the language stated in the LANGUAGE line below.
- In English answers, give the Bangla name in brackets at the first mention of a plant, e.g. Neem (নিম). In Bangla answers, write the plant name once, in Bangla only.
- Be concise: 2-6 short sentences or a few bullet points. Use **bold** for key terms.
- For any dose, medicinal use or toxicity, keep every warning and condition from the context. Never invent doses.
- End answers about medicinal use or safety with: "This is general information, not medical advice."`;

const hits = new Map();   // tiny per-instance rate limit
function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter((t) => now - t < 60_000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > 20;
}

async function geminiNative(key, model, messages) {   // native endpoint: works with the new "AQ." Gemini keys
  const system = messages.filter((m) => m.role === "system").map((m) => m.content).join("\n\n");
  const contents = messages.filter((m) => m.role !== "system").map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));
  const body = { contents, generationConfig: { temperature: 0.2, maxOutputTokens: 700 }, ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}) };
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
  if (!r.ok) { console.error("gemini", r.status, (await r.text()).slice(0, 300)); return null; }
  const j = await r.json();
  return (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || "").join("").trim() || null;
}

async function callLLM(messages) {
  for (const p of PROVIDERS) {
    const key = p.key(); if (!key) continue;
    try {
      const model = p.model();
      if (p.name === "gemini") { const t = await geminiNative(key, model, messages); if (t) return { text: t, provider: `gemini:${model}` }; continue; }
      const body = { model, messages, temperature: 0.2, max_tokens: 700 };
      if (p.name === "groq" && model.includes("gpt-oss")) body.reasoning_effort = "low";
      const r = await fetch(p.url, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify(body), signal: AbortSignal.timeout(25_000) });
      if (!r.ok) { console.error(p.name, r.status, (await r.text()).slice(0, 300)); continue; }
      const j = await r.json();
      const text = j.choices?.[0]?.message?.content?.trim();
      if (text) return { text, provider: `${p.name}:${model}` };
    } catch (e) { console.error(p.name, e.message); }
  }
  return null;
}

function extractive(ret) {   // used when no API key is set or every provider failed
  if (!ret.chunks.length) return "I can only answer questions about the 15 plants in SearchPlant.";
  return ret.chunks.slice(0, 2).map((c) => {
    const lines = c.text.split("\n").filter((l) => !/^Primary Trusted Source/.test(l)).slice(0, 4);
    return `**${c.plant} (${banglaName(c.plant)}) — ${c.title}**\n` + lines.map((l) => `- ${l}`).join("\n");
  }).join("\n\n");
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    return res.status(200).json({ ok: true, llm: PROVIDERS.filter((p) => p.key()).map((p) => p.name) });
  }
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const ip = (req.headers["x-forwarded-for"] || "").split(",")[0] || "local";
  if (limited(ip)) return res.status(429).json({ error: "Too many questions - please wait a minute." });

  const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : (req.body || {});
  const message = String(body.message || "").slice(0, 800).trim();
  if (!message) return res.status(400).json({ error: "Empty message" });
  const ret = retrieve(message, body.plant || null);

  if (!ret.inScope) {
    return res.status(200).json({ answer: "I can only answer questions about the 15 medicinal plants in SearchPlant. Try asking about one of them - for example, \"What are the side effects of Neem?\"", plant: null, plants: [], sources: [], provider: "rule" });
  }
  const context = ret.chunks.map((c, i) => `[${i + 1}] ${c.plant} (${banglaName(c.plant)}) — ${c.title}\n${c.text}`).join("\n\n");
  const history = Array.isArray(body.history) ? body.history.slice(-6).map((h) => ({ role: h.role === "user" ? "user" : "assistant", content: String(h.content).slice(0, 1200) })) : [];
  const lang = /[\u0980-\u09ff]/.test(message) ? "Bangla" : "English";
  const langLine = `LANGUAGE: Write the whole answer in ${lang}${lang === "English" ? " (Bangla plant names may appear in brackets)." : "."}`;
  const messages = [{ role: "system", content: `${SYSTEM}\n${langLine}\n\nCONTEXT:\n${context}` }, ...history, { role: "user", content: `${message}\n\n(Answer in ${lang}.)` }];

  const out = await callLLM(messages);
  return res.status(200).json({
    answer: out ? out.text : extractive(ret),
    plant: ret.plants[0] || null, plants: ret.plants,
    sources: ret.chunks.map((c) => ({ plant: c.plant, section: c.section, title: c.title })),
    provider: out ? out.provider : "knowledge-base (no LLM key set)",
  });
}
