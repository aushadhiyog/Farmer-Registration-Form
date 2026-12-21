import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const MAX_PDF_BYTES = 5 * 1024 * 1024;
const ALLOWED_ORIGINS = new Set([
  "https://aushadhiyog.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);

type FormSource = "farmer" | "collector";

function jsonResponse(body: Record<string, unknown>, status: number, origin: string | null): Response {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  });
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
    headers.set("Access-Control-Max-Age", "86400");
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function safeFilename(value: string): string {
  const cleaned = value.replace(/[^A-Za-z0-9._-]/g, "_").replace(/^\.+/, "").slice(0, 100);
  return cleaned.toLowerCase().endsWith(".pdf") ? cleaned : `${cleaned || "registration"}.pdf`;
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) {
      return jsonResponse({ ok: false, error: "Origin is not allowed." }, 403, null);
    }
    return jsonResponse({ ok: true }, 200, origin);
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse({ ok: false, error: "Origin is not allowed." }, 403, null);
  }
  if (req.method !== "POST") {
    return jsonResponse({ ok: false, error: "Use POST to submit a registration PDF." }, 405, origin);
  }

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_PDF_BYTES + 64 * 1024) {
    return jsonResponse({ ok: false, error: "PDF is too large; maximum size is 5 MB." }, 413, origin);
  }

  const botToken = Deno.env.get("TELEGRAM_BOT_TOKEN");
  const chatId = Deno.env.get("TELEGRAM_CHAT_ID");
  if (!botToken || !chatId) {
    console.error("[registration-pdf] Telegram secrets are missing from this Supabase project.");
    return jsonResponse({ ok: false, error: "Telegram delivery is not configured in the Aushadhi Yog Org project. Ask the administrator to set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in this project's Edge Function Secrets." }, 503, origin);
  }

  let source: FormSource;
  let file: File;
  let filename: string;
  let caption: string;
  try {
    const fields = await req.formData();
    const sourceValue = String(fields.get("source") || "");
    if (sourceValue !== "farmer" && sourceValue !== "collector") {
      return jsonResponse({ ok: false, error: "Unsupported registration form." }, 400, origin);
    }
    source = sourceValue;
    const uploaded = fields.get("document");
    if (!(uploaded instanceof File)) {
      return jsonResponse({ ok: false, error: "PDF attachment is missing." }, 400, origin);
    }
    file = uploaded;
    filename = safeFilename(String(fields.get("filename") || file.name || `${source}-registration.pdf`));
    caption = String(fields.get("caption") || `${source === "farmer" ? "Farmer" : "Collector"} registration`).slice(0, 900);
  } catch {
    return jsonResponse({ ok: false, error: "Request must contain a valid multipart PDF attachment." }, 400, origin);
  }

  if (file.size === 0 || file.size > MAX_PDF_BYTES) {
    return jsonResponse({ ok: false, error: "PDF is empty or larger than the 5 MB limit." }, 413, origin);
  }
  const pdfBytes = new Uint8Array(await file.arrayBuffer());
  const signature = new TextDecoder().decode(pdfBytes.subarray(0, 5));
  if (signature !== "%PDF-") {
    return jsonResponse({ ok: false, error: "The uploaded document is not a valid PDF." }, 415, origin);
  }

  const telegramForm = new FormData();
  telegramForm.set("chat_id", chatId);
  telegramForm.set("caption", caption);
  telegramForm.set("document", new File([pdfBytes], filename, { type: "application/pdf" }));

  let telegramResponse: Response;
  let telegramResult: Record<string, unknown>;
  try {
    telegramResponse = await fetch(`https://api.telegram.org/bot${botToken}/sendDocument`, {
      method: "POST",
      body: telegramForm,
      signal: AbortSignal.timeout(20_000),
    });
    const parsed = await telegramResponse.json().catch(() => null);
    telegramResult = parsed && typeof parsed === "object" ? parsed as Record<string, unknown> : {};
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    return jsonResponse({ ok: false, error: timedOut ? "Telegram did not respond in time. Please retry once." : "Could not reach Telegram. Please try again later." }, timedOut ? 504 : 502, origin);
  }

  if (!telegramResponse.ok || telegramResult.ok !== true) {
    const telegramCode = Number(telegramResult.error_code || telegramResponse.status);
    let message = "Telegram rejected the PDF. Check the bot and group settings, then retry.";
    if (telegramCode === 401) message = "Telegram rejected the bot token. The administrator must configure a valid TELEGRAM_BOT_TOKEN.";
    else if (telegramCode === 403) message = "The bot cannot post to this group. Add it to the group and allow it to send documents.";
    else if (telegramCode === 400) message = "Telegram rejected the chat ID or PDF. Verify TELEGRAM_CHAT_ID and the attachment.";
    return jsonResponse({ ok: false, error: message }, 502, origin);
  }

  const result = telegramResult.result as Record<string, unknown> | undefined;
  const messageId = result?.message_id;
  if (typeof messageId !== "number") {
    console.error("[registration-pdf] Telegram returned success without a message_id.", JSON.stringify({ source }));
    return jsonResponse({ ok: false, error: "Telegram did not return a message ID, so delivery cannot be confirmed. Please contact the administrator before retrying." }, 502, origin);
  }

  const chat = result?.chat as Record<string, unknown> | undefined;
  console.log("[registration-pdf] Telegram accepted PDF.", JSON.stringify({
    source,
    message_id: messageId,
    chat_id: chat?.id ?? null,
    chat_type: chat?.type ?? null,
  }));
  return jsonResponse({ ok: true, source, message_id: messageId, message: "Telegram API accepted the PDF in the configured chat." }, 200, origin);
});
