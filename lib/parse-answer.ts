import { Field, Bi } from "./form-schema";

const DEV = "०१२३४५६७८९";
const normDigits = (s: string) => s.replace(/[०-९]/g, (d) => String(DEV.indexOf(d)));

const WORD_DIGITS: Record<string, string> = {
  zero: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9",
  shunya: "0", ek: "1", do: "2", teen: "3", char: "4", chaar: "4", paanch: "5", panch: "5",
  chhe: "6", chhah: "6", saat: "7", aath: "8", nau: "9",
  "शून्य": "0", "एक": "1", "दो": "2", "तीन": "3", "चार": "4", "पांच": "5", "पाँच": "5",
  "छह": "6", "छः": "6", "सात": "7", "आठ": "8", "नौ": "9",
};

function digitsFrom(text: string): string {
  const t = normDigits(text.toLowerCase());
  const out: string[] = [];
  for (const tok of t.split(/[\s,.\-]+/)) {
    if (/^\d+$/.test(tok)) out.push(tok);
    else if (WORD_DIGITS[tok] !== undefined) out.push(WORD_DIGITS[tok]);
  }
  return out.join("");
}

const FILLERS =
  /\b(mera|meri|mere|naam|nam|name|is|my|hai|hain|ka|ki|the|full|myself|main|mai|hoon|hun|papa|pitaji|father|fathers|father's|rehta|rahta|rehti|rahti|se|state|from|i|am|live|in)\b|मेरा|मेरी|मेरे|नाम|है|हैं|मैं|हूँ|हूं|का|की|पिता|पिताजी|पापा|राज्य|रहता|रहती|में|से/gi;

function titleCase(s: string): string {
  return s.replace(/[A-Za-z]+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
}

function parseText(text: string): string | null {
  const cleaned = text.replace(FILLERS, " ").replace(/[.,!?]/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length < 2) return null;
  return titleCase(cleaned);
}

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, far: 2, mar: 3, apr: 4, may: 5, mai: 5, jun: 6, jul: 7, aug: 8, ags: 8, agu: 8,
  sep: 9, sit: 9, oct: 10, akt: 10, nov: 11, nav: 11, dec: 12, dis: 12,
};
const HI_MONTHS: [string, number][] = [
  ["जनवरी", 1], ["फरवरी", 2], ["फ़रवरी", 2], ["मार्च", 3], ["अप्रैल", 4], ["मई", 5], ["जून", 6], ["जुलाई", 7],
  ["अगस्त", 8], ["सितंबर", 9], ["सितम्बर", 9], ["अक्टूबर", 10], ["अक्तूबर", 10], ["नवंबर", 11], ["नवम्बर", 11],
  ["दिसंबर", 12], ["दिसम्बर", 12],
];

function validDate(d: number, m: number, y: number): string | null {
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d)}/${p(m)}/${y}`;
}

function parseDate(text: string): string | null {
  const t = normDigits(text.toLowerCase());
  const num = t.match(/(\d{1,2})\s*[\/\-. ]\s*(\d{1,2})\s*[\/\-. ]\s*(\d{4})/);
  if (num) return validDate(+num[1], +num[2], +num[3]);
  let month = 0;
  for (const [w, n] of HI_MONTHS) if (t.includes(w)) month = n;
  if (!month) {
    for (const tok of t.split(/[^a-z]+/)) {
      if (tok.length >= 3 && MONTHS[tok.slice(0, 3)]) { month = MONTHS[tok.slice(0, 3)]; break; }
    }
  }
  const nums = (t.match(/\d+/g) || []).map(Number);
  const year = nums.find((n) => n >= 1900 && n <= 2100);
  const day = nums.find((n) => n >= 1 && n <= 31);
  if (!month || !year || !day) return null;
  return validDate(day, month, year);
}

function parseChoice(text: string, f: Field): string | null {
  const t = text.toLowerCase();
  if (f.choices && f.choices.length) {
    let best: { v: string; len: number } | null = null;
    for (const c of f.choices) {
      for (const a of [c.value, ...c.aliases]) {
        const al = a.toLowerCase().trim();
        if (!al) continue;
        const hit = /^[a-z0-9 ]+$/.test(al)
          ? new RegExp("\\b" + al.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b").test(t)
          : t.includes(al);
        if (hit && (!best || al.length > best.len)) best = { v: c.value, len: al.length };
      }
    }
    if (best) return best.v;
    if (f.id !== "category") return null;
  }
  if (/\bo\.?\s?b\.?\s?c\b|ओबीसी|other backward/.test(t)) return "OBC";
  if (/scheduled caste|\bs\.?\s?c\b|एससी/.test(t)) return "SC";
  if (/scheduled tribe|\bs\.?\s?t\b|एसटी/.test(t)) return "ST";
  if (/general|जनरल|open|unreserved/.test(t)) return "General";
  return null;
}

function parseNumber(text: string): string | null {
  const t = normDigits(text.toLowerCase()).replace(/,/g, "");
  let val: number | null = null;
  const m = t.match(/(\d+(?:\.\d+)?)/);
  if (m) val = parseFloat(m[1]);
  else {
    for (const tok of t.split(/\s+/)) if (WORD_DIGITS[tok] !== undefined) { val = +WORD_DIGITS[tok]; break; }
  }
  if (val === null) return null;
  if (/lakh|lac|लाख/.test(t)) val *= 100000;
  else if (/hazaar|hazar|thousand|हज़ार|हजार/.test(t)) val *= 1000;
  return String(Math.round(val));
}

function parseDigits(text: string, f: Field): string | null {
  let d = digitsFrom(text);
  if (f.id === "mobile" && d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length < (f.minLen ?? 1) || d.length > (f.maxLen ?? 99)) return null;
  return d;
}

export function parseAnswer(f: Field, text: string): string | null {
  switch (f.kind) {
    case "text": return parseText(text);
    case "date": return parseDate(text);
    case "choice": return parseChoice(text, f);
    case "number": return parseNumber(text);
    case "digits": return parseDigits(text, f);
  }
}

export const isNo = (t: string) =>
  /\b(no|nope|nahi|nahin|galat|wrong|incorrect)\b|नहीं|नही|गलत/i.test(t);
export const isYes = (t: string) =>
  /\b(yes|yeah|yep|correct|right|sahi|theek|thik|haan|han|ha|ok|okay)\b|हाँ|हां|हा|सही|ठीक/i.test(t);
export const wantsExplain = (t: string) =>
  /(matlab|meaning|\bmean\b|explain|kya hota|मतलब|क्या होता)/i.test(t);

// "naam galat hai", "change date of birth" -> index of the field to fix
const TRIGGER = /(galat|wrong|change|badlo|badal|sudhar|correct|nahi|गलत|बदल|सुधार|नहीं)/i;
const FIELD_WORDS: [string, RegExp][] = [
  ["fatherName", /(father|papa|pita|पिता|पापा)/i],
  ["dob", /(date|dob|birth|janm|janam|तारीख|जन्म)/i],
  ["category", /(category|caste|jati|श्रेणी|जाति|वर्ग)/i],
  ["income", /(income|aay|aamdani|आय|कमाई)/i],
  ["domicile", /(state|domicile|rajya|राज्य)/i],
  ["aadhaar", /(aadhaar|aadhar|आधार)/i],
  ["bank", /(bank|account|खाता|बैंक)/i],
  ["mobile", /(mobile|phone|मोबाइल|फोन)/i],
  ["name", /(naam|name|नाम)/i],
];
export function detectCorrection(text: string, ids: string[]): number | null {
  if (!TRIGGER.test(text)) return null;
  for (const [id, re] of FIELD_WORDS) if (re.test(text)) return ids.indexOf(id);
  return null;
}

// Slow, clear read-back of risky values
export function readBack(f: Field, value: string, lang: "hi" | "en"): string {
  let spoken = value;
  if (f.kind === "digits") spoken = value.split("").join(", ");
  if (f.kind === "date") {
    const [d, m, y] = value.split("/");
    spoken = `${+d}, ${["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][+m]}, ${y}`;
  }
  const msg: Bi = {
    hi: `आपने बोला: ${spoken}। क्या यह सही है? हाँ या नहीं बोलें।`,
    en: `You said: ${spoken}. Is this correct? Say yes or no.`,
  };
  return msg[lang];
}


export function spokenValue(f: Field, value: string): string {
  if (f.kind === "digits") return value.split("").join(", ");
  if (f.kind === "date") {
    const [d, m, y] = value.split("/");
    const names = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    return `${+d}, ${names[+m]}, ${y}`;
  }
  return value;
}

// Read-back for the tap-and-confirm flow (blue tick / cross buttons)
export function confirmMsg(f: Field, value: string, lang: "hi" | "en"): string {
  const sv = spokenValue(f, value);
  const msg: Bi = {
    hi: `आपने बोला: ${sv}। अगर सही है तो नीला टिक दबाएँ, नहीं तो क्रॉस दबाकर दोबारा बोलें।`,
    en: `You said: ${sv}. If it is correct, press the blue tick. Otherwise press the cross and record again.`,
  };
  return msg[lang];
}
