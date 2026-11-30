import { Field, Bi } from "./form-schema";

const KINDS = ["text", "date", "choice", "number", "digits"] as const;

function str(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

// Turns whatever the AI returned into safe Field objects the app can use
export function sanitizeSchema(raw: any): { title: string; fields: Field[] } {
  const title = str(raw?.title, 100) || "Uploaded form";
  const list: any[] = Array.isArray(raw?.fields) ? raw.fields.slice(0, 14) : [];
  const used = new Set<string>();
  const fields: Field[] = [];

  list.forEach((r, idx) => {
    const labelEn = str(r?.label_en) || str(r?.label_hi);
    if (!labelEn) return;
    const labelHi = str(r?.label_hi) || labelEn;
    let id = str(r?.id, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_") || `field_${idx + 1}`;
    while (used.has(id)) id += "_x";
    used.add(id);

    let kind = KINDS.includes(r?.kind) ? (r.kind as Field["kind"]) : "text";
    let choices: Field["choices"];
    if (kind === "choice") {
      const arr: any[] = Array.isArray(r?.choices) ? r.choices : [];
      choices = arr
        .map((c) => ({
          value: str(c?.value, 40),
          aliases: (Array.isArray(c?.aliases) ? c.aliases : []).map((a: unknown) => str(a, 40)).filter(Boolean),
        }))
        .filter((c) => c.value);
      if (choices.length < 2) { kind = "text"; choices = undefined; }
    }

    let minLen: number | undefined;
    let maxLen: number | undefined;
    if (kind === "digits") {
      minLen = Math.max(1, Math.min(20, Number(r?.minLen) || 1));
      maxLen = Math.max(minLen, Math.min(20, Number(r?.maxLen) || minLen));
    }

    const bi = (en: unknown, hi: unknown, fallbackEn: string, fallbackHi: string): Bi => ({
      en: str(en, 300) || fallbackEn,
      hi: str(hi, 300) || str(en, 300) || fallbackHi,
    });

    fields.push({
      id, kind, choices, minLen, maxLen,
      risky: Boolean(r?.risky),
      label: { en: labelEn, hi: labelHi },
      prompt: bi(r?.prompt_en, r?.prompt_hi, `What is your ${labelEn}?`, `${labelHi} क्या है?`),
      meaning: bi(r?.meaning_en, r?.meaning_hi, `Please give your ${labelEn}.`, `कृपया अपना ${labelHi} बताएँ।`),
      retry: bi(r?.retry_en, r?.retry_hi, "I did not get that. Please try again.", "समझ नहीं आया। कृपया दोबारा बोलें।"),
    });
  });

  return { title, fields };
}
