import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const url = process.env.WHISPER_URL || "http://whisper:8000";
  try {
    const form = await req.formData();
    const res = await fetch(`${url}/transcribe`, { method: "POST", body: form });
    if (!res.ok) return NextResponse.json({ error: "Speech service error" }, { status: 502 });
    return NextResponse.json(await res.json());
  } catch {
    return NextResponse.json({ error: "Speech service not reachable" }, { status: 503 });
  }
}
