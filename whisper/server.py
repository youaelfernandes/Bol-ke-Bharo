import os
import tempfile
from fastapi import FastAPI, File, Form, UploadFile
from faster_whisper import WhisperModel

app = FastAPI()
model = WhisperModel(os.getenv("WHISPER_MODEL", "small"), device="cpu", compute_type="int8")

# Nudges Whisper toward words this app hears a lot
HINT = "मेरा नाम राहुल शर्मा है। OBC, SC, ST, General, income, Aadhaar, scholarship, date of birth, domicile, lakh, हजार."


@app.get("/health")
def health():
    return {"ok": True}


@app.post("/transcribe")
def transcribe(audio: UploadFile = File(...), language: str = Form("")):
    with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as f:
        f.write(audio.file.read())
        path = f.name
    try:
        segments, info = model.transcribe(
            path, language=language or None, beam_size=5, vad_filter=True, initial_prompt=HINT
        )
        text = " ".join(s.text.strip() for s in segments).strip()
    finally:
        os.remove(path)
    return {"text": text, "language": info.language}
