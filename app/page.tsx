"use client";
import { useEffect, useRef, useState } from "react";
import { FIELDS as SAMPLE_FIELDS, FORM_TITLE as SAMPLE_TITLE, Field } from "@/lib/form-schema";
import { parseAnswer, confirmMsg } from "@/lib/parse-answer";

type Lang = "hi" | "en";
type Engine = "browser" | "whisper";
type Step = "idle" | "asking" | "ready" | "recording" | "processing" | "confirm";
type Recorder = { stop: (discard?: boolean) => Promise<string> };

function speak(text: string, lang: Lang): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return resolve();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === "hi" ? "hi-IN" : "en-IN";
    u.rate = 0.9;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    window.speechSynthesis.speak(u);
  });
}

function startBrowser(lang: Lang): Recorder {
  const w = window as any;
  const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SR) throw new Error("Browser speech is not supported here. Use Chrome, or switch to Whisper.");
  const r = new SR();
  r.lang = lang === "hi" ? "hi-IN" : "en-IN";
  r.continuous = true;
  r.interimResults = true;
  let finalText = "";
  let interim = "";
  let err = "";
  r.onresult = (e: any) => {
    let f = "", i = "";
    for (let k = 0; k < e.results.length; k++) {
      const res = e.results[k];
      if (res.isFinal) f += res[0].transcript + " "; else i += res[0].transcript;
    }
    finalText = f; interim = i;
  };
  r.onerror = (e: any) => { err = e.error; };
  const done = new Promise<string>((resolve, reject) => {
    r.onend = () => {
      if (err && err !== "no-speech" && err !== "aborted")
        reject(new Error(err === "not-allowed" ? "Mic blocked. Allow the microphone." : "Speech error: " + err));
      else resolve((finalText + " " + interim).trim());
    };
  });
  done.catch(() => {});
  r.start();
  return {
    stop: async (discard) => {
      if (discard) { r.abort(); return ""; }
      r.stop();
      return done;
    },
  };
}

async function startWhisper(lang: Lang): Promise<Recorder> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mr = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  let discarded = false;
  mr.ondataavailable = (e) => chunks.push(e.data);
  const done = new Promise<string>((resolve, reject) => {
    mr.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      if (discarded) return resolve("");
      const fd = new FormData();
      fd.append("audio", new Blob(chunks, { type: "audio/webm" }), "a.webm");
      fd.append("language", lang);
      try {
        const res = await fetch("/api/transcribe", { method: "POST", body: fd });
        const d = await res.json();
        if (!res.ok) reject(new Error(d.error || "Speech failed"));
        else resolve(d.text || "");
      } catch {
        reject(new Error("Could not reach the speech server"));
      }
    };
  });
  done.catch(() => {});
  mr.start();
  return {
    stop: (discard) => {
      discarded = !!discard;
      if (mr.state !== "inactive") mr.stop();
      return done;
    },
  };
}

export default function Home() {
  const [fields, setFields] = useState<Field[]>(SAMPLE_FIELDS);
  const [title, setTitle] = useState(SAMPLE_TITLE);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [lang, setLang] = useState<Lang>("hi");
  const [engine, setEngine] = useState<Engine>("browser");
  const [sel, setSel] = useState<number | null>(null);
  const [step, setStep] = useState<Step>("idle");
  const [values, setValues] = useState<Record<string, string>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState("");
  const [geminiSet, setGeminiSet] = useState<boolean | null>(null);

  const langRef = useRef(lang); langRef.current = lang;
  const engineRef = useRef(engine); engineRef.current = engine;
  const recRef = useRef<Recorder | null>(null);
  const runId = useRef(0);

  useEffect(() => {
    fetch("/api/status").then((r) => r.json()).then((d) => setGeminiSet(d.geminiKeySet)).catch(() => {});
  }, []);

  async function interrupt() {
    runId.current++;
    if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    const rec = recRef.current;
    recRef.current = null;
    if (rec) { try { await rec.stop(true); } catch {} }
  }

  // Tap a row: select it and ask its question aloud
  async function selectRow(i: number) {
    await interrupt();
    const id = runId.current;
    setSel(i); setPending(null); setHeard(""); setError("");
    setStep("asking");
    await speak(fields[i].prompt[langRef.current], langRef.current);
    if (id === runId.current) setStep("ready");
  }

  async function onRecord() {
    if (sel === null) return;
    await interrupt();
    setError(""); setHeard("");
    try {
      recRef.current = engineRef.current === "browser" ? startBrowser(langRef.current) : await startWhisper(langRef.current);
      setStep("recording");
    } catch (e: any) {
      setError(e.message || "Could not start the microphone");
      setStep("ready");
    }
  }

  async function onStop() {
    const i = sel;
    const rec = recRef.current;
    if (i === null || !rec) return;
    const id = runId.current;
    setStep("processing");
    let text = "";
    try {
      text = await rec.stop();
    } catch (e: any) {
      recRef.current = null;
      setError(e.message || "Speech failed");
      setStep("ready");
      return;
    }
    recRef.current = null;
    if (id !== runId.current) return;
    const f = fields[i];
    const l = langRef.current;
    setHeard(text);
    if (!text.trim()) {
      setError("Did not hear anything. Press record and try again.");
      setStep("ready");
      return;
    }
    const v = parseAnswer(f, text);
    if (v === null) {
      setError(f.retry[l]);
      setStep("ready");
      await speak(f.retry[l], l);
      return;
    }
    setPending(v);
    setStep("confirm");
    await speak(confirmMsg(f, v, l), l);
  }

  async function onTick() {
    if (sel === null || pending === null) return;
    const id = fields[sel].id;
    await interrupt();
    setValues((prev) => ({ ...prev, [id]: pending }));
    setPending(null); setSel(null); setStep("idle"); setHeard(""); setError("");
  }

  async function onCross() {
    await interrupt();
    const id = runId.current;
    setPending(null); setHeard(""); setError("");
    setStep("ready");
    const l = langRef.current;
    await speak(l === "hi" ? "ठीक है, दोबारा बोलिए।" : "Okay, please record again.", l);
    if (id !== runId.current) return;
  }

  function hearAgain() {
    if (sel === null || pending === null) return;
    speak(confirmMsg(fields[sel], pending, langRef.current), langRef.current);
  }


  async function shrink(file: File): Promise<Blob> {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale);
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Could not read image"))), "image/jpeg", 0.85));
  }

  async function onUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadMsg(""); setUploading(true);
    try {
      let blob: Blob;
      try { blob = await shrink(file); } catch { throw new Error("Could not open that image. Use a JPG or PNG photo."); }
      const fd = new FormData();
      fd.append("image", blob, "form.jpg");
      const res = await fetch("/api/extract-form", { method: "POST", body: fd });
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || "Could not read the form");
      await interrupt();
      setFields(d.fields); setTitle(d.title); setValues({}); setSel(null); setStep("idle");
      setUploadMsg(`Found ${d.fields.length} fields. Tap a row to start.`);
    } catch (err: any) {
      setUploadMsg(err.message || "Upload failed");
    }
    setUploading(false);
  }

  async function useSample() {
    await interrupt();
    setFields(SAMPLE_FIELDS); setTitle(SAMPLE_TITLE); setValues({}); setSel(null); setStep("idle");
    setUploadMsg("Back to the sample form.");
  }

  const filled = fields.filter((f) => values[f.id]).length;

  const pill = (on: boolean): React.CSSProperties => ({
    padding: "8px 14px", borderRadius: 20, border: "1px solid #1d6f42",
    background: on ? "#1d6f42" : "white", color: on ? "white" : "#1d6f42", fontSize: 14, cursor: "pointer",
  });
  const big = (bg: string): React.CSSProperties => ({
    minWidth: 120, height: 56, borderRadius: 28, border: "none", background: bg, color: "white",
    fontSize: 18, cursor: "pointer", padding: "0 20px",
  });
  const round = (bg: string): React.CSSProperties => ({
    width: 64, height: 64, borderRadius: "50%", border: "none", background: bg, color: "white",
    fontSize: 30, cursor: "pointer",
  });

  return (
    <main style={{ maxWidth: 520, margin: "0 auto", padding: 16 }}>
      <style>{`@media print { .noprint { display: none !important; } }`}</style>
      <h1 style={{ marginBottom: 4 }}>बोल के भरो</h1>
      <p style={{ marginTop: 0 }}>Bol Ke Bharo. Tap a row, speak, and it fills itself.</p>

      <div className="noprint" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <button style={pill(lang === "hi")} onClick={() => setLang("hi")}>हिंदी</button>
        <button style={pill(lang === "en")} onClick={() => setLang("en")}>English</button>
        <span style={{ width: 8 }} />
        <button style={pill(engine === "browser")} onClick={() => setEngine("browser")}>Browser voice</button>
        <button style={pill(engine === "whisper")} onClick={() => setEngine("whisper")}>Whisper (offline)</button>
      </div>

      <div className="noprint" style={{ marginBottom: 12 }}>
        <label
          style={{ ...pill(false), display: "inline-block" }}
          onClick={(e) => {
            if (geminiSet === false) {
              e.preventDefault();
              setUploadMsg("Gemini key not set. Add GEMINI_API_KEY in .env to read your own form photo. Using the sample form.");
            }
          }}
        >
          📷 {uploading ? "Reading your form..." : "Upload form photo"}
          <input type="file" accept="image/*" onChange={onUpload} disabled={uploading} style={{ display: "none" }} />
        </label>
        {fields !== SAMPLE_FIELDS && <button style={{ ...pill(false), marginLeft: 8 }} onClick={useSample}>Use sample form</button>}
        {uploadMsg && <p style={{ margin: "6px 0 0", fontSize: 13, color: "#555" }}>{uploadMsg}</p>}
      </div>

      <h2 style={{ fontSize: 18, marginBottom: 6 }}>{title}</h2>
      <p className="noprint" style={{ margin: "0 0 8px", color: "#555", fontSize: 14 }}>
        {filled} of {fields.length} filled. Tap any row to start.
      </p>

      <table style={{ width: "100%", borderCollapse: "collapse", background: "white" }}>
        <tbody>
          {fields.map((f, i) => {
            const active = sel === i;
            const v = values[f.id];
            return (
              <FragmentRows key={f.id}>
                <tr onClick={() => selectRow(i)} style={{ background: active ? "#e8f5ee" : undefined, cursor: "pointer" }}>
                  <td style={{ padding: 12, border: "1px solid #ddd", width: "42%" }}>{f.label[lang]}</td>
                  <td style={{ padding: 12, border: "1px solid #ddd" }}>
                    {v ? (<span><span style={{ color: "#1a73e8", marginRight: 6 }}>✔</span>{v}</span>) : (<span style={{ color: "#999" }}>🎤 tap to speak</span>)}
                  </td>
                </tr>
                {active && (
                  <tr className="noprint">
                    <td colSpan={2} style={{ padding: 14, border: "1px solid #ddd", background: "#f4faf7", textAlign: "center" }}>
                      <p style={{ margin: "0 0 10px", fontSize: 17 }}><b>{f.prompt[lang]}</b></p>

                      {step === "asking" && <p style={{ margin: 0 }}>🔊 Asking...</p>}

                      {step === "ready" && (
                        <div>
                          <button style={big("#1d6f42")} onClick={onRecord}>🎤 Record</button>
                          <div style={{ marginTop: 10, display: "flex", gap: 8, justifyContent: "center" }}>
                            <button style={pill(false)} onClick={() => selectRow(i)}>🔊 Ask again</button>
                            <button style={pill(false)} onClick={() => speak(f.meaning[lang], lang)}>ℹ️ {lang === "hi" ? "मतलब" : "Meaning"}</button>
                          </div>
                        </div>
                      )}

                      {step === "recording" && (
                        <div>
                          <button style={big("#c0392b")} onClick={onStop}>■ Stop</button>
                          <p style={{ margin: "8px 0 0" }}>Listening... speak now, then tap Stop.</p>
                        </div>
                      )}

                      {step === "processing" && <p style={{ margin: 0 }}>Understanding your voice...</p>}

                      {step === "confirm" && pending !== null && (
                        <div>
                          <p style={{ fontSize: 22, margin: "0 0 12px" }}>{pending}</p>
                          <div style={{ display: "flex", gap: 24, justifyContent: "center", alignItems: "center" }}>
                            <button style={round("#1a73e8")} onClick={onTick} aria-label="Correct">✔</button>
                            <button style={round("#c0392b")} onClick={onCross} aria-label="Record again">✕</button>
                          </div>
                          <button style={{ ...pill(false), marginTop: 12 }} onClick={hearAgain}>🔊 Hear again</button>
                        </div>
                      )}

                      {heard && step !== "asking" && <p style={{ margin: "10px 0 0", fontSize: 13, color: "#555" }}>You said: {heard}</p>}
                      {error && <p style={{ margin: "8px 0 0", color: "#c0392b" }}>{error}</p>}
                    </td>
                  </tr>
                )}
              </FragmentRows>
            );
          })}
        </tbody>
      </table>

      <div className="noprint" style={{ display: "flex", gap: 8, marginTop: 14 }}>
        {filled === fields.length && <button style={pill(true)} onClick={() => window.print()}>Print / Save PDF</button>}
        {filled > 0 && <button style={pill(false)} onClick={() => { setValues({}); setSel(null); setStep("idle"); }}>Clear form</button>}
      </div>

      <hr className="noprint" />
      <small className="noprint">
        Form upload: {geminiSet === null ? "checking..." : geminiSet ? "ready" : "Gemini key not set (using sample form)"}
      </small>
    </main>
  );
}

function FragmentRows({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
