// Retrieval for the SearchPlant chatbot: BM25 over (plant x section) chunks of the knowledge base,
// boosted by the plant(s) and topic detected in the question.
import KB from "./_kb.js";

export const SECTIONS = [
  { id: "overview", title: "Overview", fields: ["RAG_Summary_Text", "Scientific_Name", "Bangla_Name", "Other_Common_and_Local_Names", "Plant_Type_Habit", "Origin_Native_Region", "Where_Commonly_Seen"] },
  { id: "taxonomy", title: "Classification", fields: ["Kingdom", "Order", "Family", "Genus", "Species"] },
  { id: "identify", title: "How to identify", fields: ["Key_Visual_Characteristics", "Leaf_Identification_Cues", "Similar_or_Lookalike_Plants"] },
  { id: "medicinal", title: "Medicinal use", fields: ["Parts_Used", "Medicinal_Qualities", "Key_Bioactive_Compounds", "How_to_Apply_as_Medicine", "Target_Ailments_Keywords", "Advantages_Benefits"] },
  { id: "food", title: "Food & nutrition", fields: ["Edible_Status", "How_to_Eat_Culinary_Uses", "Vitamins_and_Nutritional_Value"] },
  { id: "safety", title: "Safety & dosage", fields: ["Side_Effects_and_Toxicity", "Contraindications_and_Drug_Interactions", "Safe_Dosage_and_Usage_Limits", "Disadvantages_Limitations", "Edible_Status"] },
  { id: "grow", title: "Growing & harvest", fields: ["Seasonality_and_Availability", "Home_Growing_and_Care", "Harvesting_and_Storage"] },
  { id: "evidence", title: "Evidence & sources", fields: ["Evidence_Level", "Primary_Trusted_Source_1", "Primary_Trusted_Source_2"] },
];

const TOPIC_WORDS = {
  safety: ["side effect", "side-effect", "toxic", "poison", "danger", "safe", "pregnan", "breastfeed", "contraindicat", "interact", "warning", "harm", "risk", "child", "dose", "dosage", "how much", "limit", "overdose", "allerg", "পার্শ্বপ্রতিক্রিয়া", "বিষ", "নিরাপদ", "গর্ভ", "মাত্রা", "ক্ষতি", "ঝুঁকি"],
  medicinal: ["medicin", "benefit", "treat", "cure", "remedy", "disease", "ailment", "apply", "compound", "good for", "help", "use", "uses", "used for", "health", "digest", "cough", "cold", "fever", "skin", "hair", "diabet", "sugar", "pain", "wound", "ঔষধ", "উপকার", "ব্যবহার", "রোগ", "চিকিৎসা"],
  food: ["eat", "edible", "cook", "recipe", "food", "taste", "nutrition", "nutrient", "vitamin", "culinary", "juice", "tea", "খাওয়া", "খাদ্য", "রান্না", "ভিটামিন", "পুষ্টি"],
  identify: ["identify", "look like", "looks like", "leaf", "leaves", "recogni", "appearance", "lookalike", "look-alike", "similar", "differ", "tell apart", "confus", "চেনা", "পাতা", "দেখতে"],
  grow: ["grow", "care", "water", "soil", "sun", "pot", "harvest", "store", "storage", "season", "available", "when", "cultivat", "চাষ", "লাগানো", "সংরক্ষণ", "মৌসুম"],
  overview: ["tell me about", "origin", "native", "found", "where", "name", "bangla", "local name", "habit", "সম্পর্কে", "নাম", "পরিচিতি"],
  taxonomy: ["family", "order", "genus", "species", "scientific", "taxonom", "classification", "বৈজ্ঞানিক"],
  evidence: ["evidence", "study", "studies", "research", "clinical", "proof", "proven", "source", "reference", "trial", "গবেষণা", "প্রমাণ"],
};

const STOP = new Set("a an and are as at be but by can could do does for from had has have how i in is it its me my of on or our should so that the their them then there these this to us was we what when which who why will with would you your".split(" "));
const tokenize = (s) => (s.toLowerCase().match(/[a-z0-9]+|[ঀ-৿]+/g) || []).filter((t) => t.length > 1 && !STOP.has(t));

// ---- build chunks + BM25 index once per cold start
const CHUNKS = [];
for (const p of KB) {
  for (const s of SECTIONS) {
    const text = s.fields.map((f) => `${f.replace(/_/g, " ")}: ${p[f]}`).join("\n");
    CHUNKS.push({ plant: p.Dataset_Class_Name, section: s.id, title: s.title, text, tokens: tokenize(`${p.Dataset_Class_Name} ${s.title} ${text}`) });
  }
}
const N = CHUNKS.length, avgdl = CHUNKS.reduce((a, c) => a + c.tokens.length, 0) / N;
const DF = new Map();
for (const c of CHUNKS) for (const t of new Set(c.tokens)) DF.set(t, (DF.get(t) || 0) + 1);
for (const c of CHUNKS) { c.tf = new Map(); for (const t of c.tokens) c.tf.set(t, (c.tf.get(t) || 0) + 1); }

function bm25(qTokens, c, k1 = 1.4, b = 0.75) {
  let s = 0;
  for (const t of qTokens) {
    const f = c.tf.get(t); if (!f) continue;
    const idf = Math.log(1 + (N - DF.get(t) + 0.5) / (DF.get(t) + 0.5));
    s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + (b * c.tokens.length) / avgdl));
  }
  return s;
}

export function detectPlants(q) {
  const ql = q.toLowerCase(), hits = [];
  for (const p of KB) {
    const names = [p.Dataset_Class_Name, ...(p._aliases || [])];
    if (names.some((n) => n.length >= 3 && ql.includes(n.toLowerCase()))) hits.push(p.Dataset_Class_Name);
  }
  return hits;
}

export function detectTopics(q) {
  const ql = q.toLowerCase();
  return Object.entries(TOPIC_WORDS).filter(([, ws]) => ws.some((w) => ql.includes(w))).map(([k]) => k);
}

export function retrieve(question, contextPlant = null, k = 4) {
  const named = detectPlants(question), topics = detectTopics(question), q = tokenize(question);
  const bestGlobal = Math.max(0, ...CHUNKS.map((c) => bm25(q, c)));
  // a follow-up like "is it safe?" uses the plant being discussed; an unrelated question does not
  const relevant = named.length > 0 || topics.length > 0 || bestGlobal > 4;
  let plants = named;
  // "which plants are poisonous/toxic?" -> answer from the plants marked poisonous in the knowledge base
  if (!plants.length && /poison|toxic|বিষ/i.test(question) && !contextPlant)
    plants = KB.filter((p) => /poison/i.test(p.Edible_Status)).map((p) => p.Dataset_Class_Name);
  if (!plants.length && relevant && contextPlant && KB.some((p) => p.Dataset_Class_Name === contextPlant)) plants = [contextPlant];
  const scored = CHUNKS
    .filter((c) => !plants.length || plants.includes(c.plant))
    .map((c) => ({ c, score: bm25(q, c) + (topics.includes(c.section) ? (plants.length ? 6 : 3) : 0) + (c.section === "overview" ? 0.3 : 0) }))
    .sort((a, b) => b.score - a.score);
  // when several plants are named (comparisons), take the best chunks of each
  let picked;
  if (plants.length > 1) {
    const per = Math.max(2, Math.ceil(k / plants.length));
    picked = plants.flatMap((pl) => scored.filter((x) => x.c.plant === pl).slice(0, per));
  } else picked = scored.slice(0, k);
  // always include safety when the plant is poisonous
  for (const pl of plants) {
    const rec = KB.find((p) => p.Dataset_Class_Name === pl);
    if (/poison/i.test(rec.Edible_Status) && !picked.some((x) => x.c.plant === pl && x.c.section === "safety"))
      picked.push(scored.find((x) => x.c.plant === pl && x.c.section === "safety"));
  }
  return { plants, topics, inScope: relevant, chunks: picked.filter(Boolean).map((x) => ({ plant: x.c.plant, section: x.c.section, title: x.c.title, text: x.c.text, score: +x.score.toFixed(2) })) };
}

export function banglaName(plant) {
  const rec = KB.find((p) => p.Dataset_Class_Name === plant);
  return rec ? rec.Bangla_Name.split(" (")[0] : "";
}

export const PLANT_NAMES = KB.map((p) => p.Dataset_Class_Name);
