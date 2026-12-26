import {
  jsonResponse,
  verifyMetaSignature,
} from "../_shared/whatsapp.ts";

const encoder = new TextEncoder();

async function sha256Hex(value: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", value));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function persistWebhookEvent(payload: unknown, eventHash: string) {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const secretKey = Deno.env.get("SUPABASE_SECRET_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !secretKey) {
    throw new Error("SUPABASE_URL and SUPABASE_SECRET_KEY are required");
  }

  const headers: Record<string, string> = {
    apikey: secretKey,
    "Content-Type": "application/json",
    Prefer: "resolution=ignore-duplicates,return=minimal",
  };
  // Legacy service-role keys are JWTs and also need the Authorization header.
  if (secretKey.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${secretKey}`;
  }

  const response = await fetch(
    `${supabaseUrl.replace(/\/$/, "")}/rest/v1/whatsapp_webhook_events?on_conflict=event_hash`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        event_hash: eventHash,
        payload,
        received_at: new Date().toISOString(),
      }),
    },
  );

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Webhook event persistence failed (${response.status}): ${detail}`);
  }
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeadersForOptions() });
  }

  const url = new URL(request.url);

  if (request.method === "GET") {
    const mode = url.searchParams.get("hub.mode");
    const token = url.searchParams.get("hub.verify_token");
    const challenge = url.searchParams.get("hub.challenge");
    const expectedToken = Deno.env.get("META_VERIFY_TOKEN");

    if (!expectedToken) {
      return jsonResponse({ error: "META_VERIFY_TOKEN is not configured" }, 500);
    }

    if (mode === "subscribe" && token === expectedToken && challenge !== null) {
      return new Response(challenge, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      });
    }

    return jsonResponse({ error: "Webhook verification failed" }, 403);
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const appSecret = Deno.env.get("META_APP_SECRET");
  if (!appSecret) {
    return jsonResponse({ error: "META_APP_SECRET is not configured" }, 500);
  }

  const rawBody = new Uint8Array(await request.arrayBuffer());
  const signature = request.headers.get("x-hub-signature-256");
  const signatureIsValid = await verifyMetaSignature(rawBody, signature, appSecret);

  if (!signatureIsValid) {
    return jsonResponse({ error: "Invalid webhook signature" }, 401);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    return jsonResponse({ error: "Invalid JSON payload" }, 400);
  }

  if (
    !payload || typeof payload !== "object" ||
    !Array.isArray((payload as { entry?: unknown }).entry)
  ) {
    return jsonResponse({ error: "Invalid WhatsApp webhook payload" }, 400);
  }

  try {
    const eventHash = await sha256Hex(rawBody);
    await persistWebhookEvent(payload, eventHash);
    return jsonResponse({ success: true, received: true });
  } catch (error) {
    console.error("WhatsApp webhook persistence error:", error);
    // A non-2xx response lets Meta retry delivery instead of losing the event.
    return jsonResponse({ error: "Unable to persist webhook event" }, 500);
  }
});

function corsHeadersForOptions(): HeadersInit {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-api-key, x-hub-signature-256",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };
}
