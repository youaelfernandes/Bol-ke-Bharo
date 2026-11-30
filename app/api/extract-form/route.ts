import { NextResponse } from "next/server";
import { sanitizeSchema } from "@/lib/sanitize-schema";

export const runtime = "nodejs";
export const maxDuration = 60;

const PROMPT = `You are reading a photo of an Indian form (scholarship, ration card, certificate, welfare scheme, etc.). It may be in English, Hindi or both, and the photo may be tilted or low quality.

List ONLY the fields a person must fill in themselves. Skip signatures, stamps, "for office use", declarations and instructions. At most 14 fields, in the order they appear.

Return ONLY JSON in exactly this shape:
{
  "title": "short form title",
  "fields": [
    {
      "id": "snake_case_ascii_id",
      "label_en": "...", "label_hi": "... (Devanagari)",
      "kind": "text | date | choice | number | digits",
      "minLen": 12, "maxLen": 12,
      "choices": [{"value": "Male", "aliases": ["male", "man", "purush", "पुरुष"]}],
      "risky": true,
      "prompt_en": "question asked aloud, short and polite",
      "prompt_hi": "same question in simple Hindi (Devanagari)",
      "meaning_en": "one plain sentence explaining a hard term",
      "meaning_hi": "same in simple Hindi (Devanagari)",
      "retry_en": "what to say if the answer was not understood, with a short example",
      "retry_hi": "same in Hindi (Devanagari)"
    }
  ]
}

Rules:
- kind "text": names, addresses, places. "date": any date. "number": money amounts or counts. "digits": ID-like numbers read digit by digit (Aadhaar 12, mobile 10, pincode 6, bank account 9 to 18), and set minLen/maxLen. "choice": checkboxes, radio buttons and fixed options, with 2 or more choices; give each choice Hindi, Hinglish and English aliases.
- minLen/maxLen only for kind "digits". choices only for kind "choice".
- risky = true for full name, date of birth, Aadhaar and bank account numbers, otherwise false.
- Use simple everyday Hindi for people who rarely read formal forms.
- If the image is not a form, return {"title": "", "fields": []}.`;

const FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-3.5-flash"];

async function callGemini(model: string, key: string, b64: string) {
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    signal: AbortSignal.timeout(30000),
    headers: { "Content-Type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: PROMPT }, { inline_data: { mime_type: "image/jpeg", data: b64 } }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
    }),
  });
  return res;
}

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return NextResponse.json({ error: "Gemini key not set. Using the sample form." }, { status: 503 });

  let b64 = "";
  try {
    const form = await req.formData();
    const file = form.get("image");
    if (!(file instanceof Blob)) return NextResponse.json({ error: "No image received" }, { status: 400 });
    b64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  } catch {
    return NextResponse.json({ error: "Could not read the image" }, { status: 400 });
  }

  const models = Array.from(new Set([process.env.GEMINI_MODEL, ...FALLBACK_MODELS].filter(Boolean))) as string[];
  let lastStatus = 0;
  const failures: string[] = [];

  for (const model of models) {
    const started = Date.now();
    try {
      console.log(`[extract-form] trying ${model}, image ${Math.round(b64.length / 1024)} KB (base64)`);
      const res = await callGemini(model, key, b64);
      console.log(`[extract-form] ${model} answered ${res.status} after ${Date.now() - started} ms`);
      lastStatus = res.status;
      if (!res.ok) {
        const detail = (await res.clone().text()).slice(0, 300);
        console.error(`[extract-form] ${model} ${res.status} ${detail}`);
        failures.push(`${model}: ${res.status}`);
      }
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const t = await res.text();
        if (/api key|API_KEY|permission/i.test(t))
          return NextResponse.json({ error: "Gemini key is not valid. Check GEMINI_API_KEY in .env." }, { status: 502 });
        continue;
      }
      if (!res.ok) continue; // 404 / 429 / 5xx: try the next model
      const data = await res.json();
      const parts: any[] = data?.candidates?.[0]?.content?.parts || [];
      const text = parts.filter((p) => !p.thought && typeof p.text === "string").map((p) => p.text).join("");
      const json = JSON.parse(text.replace(/^```json\s*|```\s*$/g, "").trim());
      const out = sanitizeSchema(json);
      if (out.fields.length < 2)
        return NextResponse.json({ error: "Could not find form fields in that photo. Try a clearer, straight photo." }, { status: 422 });
      return NextResponse.json(out);
    } catch (e) {
      const reason = e instanceof Error ? e.message : "unknown error";
      console.error(`[extract-form] ${model} failed: ${reason}`);
      failures.push(`${model}: ${reason.slice(0, 80)}`);
      continue;
    }
  }
  const msg = lastStatus === 429
    ? "Gemini free limit reached. Wait a minute and try again."
    : "Could not read the form right now. Try again.";
  return NextResponse.json({ error: `${msg} (${failures.join("; ")})` }, { status: 502 });
}