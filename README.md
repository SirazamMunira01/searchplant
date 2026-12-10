# SearchPlant

Identify 15 medicinal plants of Bangladesh from a leaf photo (MobileNetV3, runs in the browser),
see Grad-CAM / Grad-CAM++ explanations, read the full knowledge-base entry, and ask questions
in English or Bangla (retrieval from the knowledge base + an LLM).

## Folder
- `index.html`, `chat.html` – the two pages
- `js/`, `css/` – app code and design
- `model/` – put `searchplant_mnv3.onnx` and `classes.json` here (exported from Kaggle, Cell 6)
- `data/kb.json` – knowledge base (from the checked Excel file)
- `api/chat.js` – chatbot backend (Vercel serverless function)
- `vendor/ort/` – ONNX Runtime Web (runs the model in the browser)

## Settings you may want to change
- `js/detect.js` → `CONFIG`: confidence levels for "identified" / "not sure" / "can't identify"
- Vercel environment variables: `GROQ_API_KEY`, `GEMINI_API_KEY` (backup),
  optional `GROQ_MODEL`, `GEMINI_MODEL`

## Health check
Open `https://<your-app>.vercel.app/api/chat` – it shows which LLM keys are active.
