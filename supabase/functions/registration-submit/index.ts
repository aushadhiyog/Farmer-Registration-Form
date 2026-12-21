import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED_ORIGINS = new Set([
  "https://aushadhiyog.github.io",
  "http://localhost:5500",
  "http://127.0.0.1:5500",
  "http://localhost:8000",
  "http://127.0.0.1:8000",
]);
const MAX_BODY_BYTES = 8 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
  }
  return new Response(JSON.stringify(body), { status, headers });
}

const validText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

function registrationNameCode(name: string): string {
  const segments = new Intl.Segmenter("en", { granularity: "grapheme" }).segment(name.normalize("NFC"));
  return Array.from(segments, ({ segment }) => segment)
    .filter((segment) => /\p{L}/u.test(segment))
    .slice(0, 5)
    .join("")
    .toUpperCase();
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") {
    if (origin && !ALLOWED_ORIGINS.has(origin)) return jsonResponse({ error: "Origin is not allowed." }, 403, null);
    return jsonResponse({ ok: true }, 200, origin);
  }
  if (origin && !ALLOWED_ORIGINS.has(origin)) return jsonResponse({ error: "Origin is not allowed." }, 403, null);
  if (req.method !== "POST") return jsonResponse({ error: "Use POST to register a submission." }, 405, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return jsonResponse({ error: "Registration service is not configured." }, 500, origin);

  const contentLength = Number(req.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) return jsonResponse({ error: "Submission is too large." }, 413, origin);

  let body: Record<string, unknown>;
  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return jsonResponse({ error: "Submission is too large." }, 413, origin);
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Invalid body");
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Request must contain valid JSON." }, 400, origin);
  }

  const requestKey = body.requestKey;
  const source = body.source;
  const payload = body.payload;
  if (typeof requestKey !== "string" || !UUID_RE.test(requestKey)) return jsonResponse({ error: "Invalid submission key." }, 400, origin);
  if (source !== "farmer" && source !== "collector") return jsonResponse({ error: "Unsupported registration form." }, 400, origin);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return jsonResponse({ error: "Registration details are missing." }, 400, origin);
  if (JSON.stringify(payload).length > 7_000_000) return jsonResponse({ error: "Registration details are too large." }, 413, origin);

  const record = payload as Record<string, unknown>;
  if (!validText(record.fullName, 160) || !validText(record.phone, 40) || !validText(record.block, 120)) {
    return jsonResponse({ error: "Please complete the required name, phone, and block fields." }, 400, origin);
  }
  const nameCode = registrationNameCode(record.fullName);
  if (!nameCode) return jsonResponse({ error: "The applicant name must contain at least one letter." }, 400, origin);
  const databasePayload = { ...record, __registration_name_code: nameCode };

  try {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/register_agri_registration`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ p_request_key: requestKey, p_source: source, p_payload: databasePayload }),
      signal: AbortSignal.timeout(20_000),
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || !Array.isArray(result) || !result[0]) {
      console.error("Registration RPC failed", { status: response.status });
      const message = response.status === 404
        ? "Registration database is not set up. Apply the Farmer/Collector migration and retry."
        : "Could not save the registration. Please retry or contact the administrator.";
      return jsonResponse({ error: message }, 500, origin);
    }
    const saved = result[0] as { registration_id?: unknown; payload?: unknown; already_registered?: unknown };
    if (typeof saved.registration_id !== "string" || !saved.payload || typeof saved.payload !== "object") {
      return jsonResponse({ error: "Registration service returned an invalid response." }, 502, origin);
    }
    return jsonResponse({
      registered: true,
      registrationId: saved.registration_id,
      payload: saved.payload,
      duplicate: saved.already_registered === true,
    }, 200, origin);
  } catch (error) {
    console.error("Registration request failed", error instanceof Error ? error.name : "unknown error");
    return jsonResponse({ error: "Registration service is temporarily unavailable. Please retry shortly." }, 503, origin);
  }
});
