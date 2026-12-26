import {
  constantTimeEqual,
  jsonResponse,
} from "../_shared/whatsapp.ts";

const ALLOWED_MESSAGE_TYPES = new Set([
  "text",
  "template",
  "image",
  "audio",
  "video",
  "document",
  "sticker",
  "location",
  "contacts",
  "interactive",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", {
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-api-key",
        "Access-Control-Allow-Methods": "POST, OPTIONS",
      },
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const expectedApiKey = Deno.env.get("WHATSAPP_SEND_API_KEY");
  const suppliedApiKey = request.headers.get("x-api-key");
  if (!expectedApiKey) {
    return jsonResponse({ error: "WHATSAPP_SEND_API_KEY is not configured" }, 503);
  }
  if (
    !suppliedApiKey ||
    !constantTimeEqual(suppliedApiKey, expectedApiKey)
  ) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const accessToken = Deno.env.get("META_ACCESS_TOKEN");
  const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const graphVersion = Deno.env.get("META_GRAPH_API_VERSION");

  if (!accessToken || !phoneNumberId || !graphVersion) {
    return jsonResponse({
      error: "META_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID and META_GRAPH_API_VERSION are required",
    }, 500);
  }
  if (!/^\d+$/.test(phoneNumberId) || !/^v\d+\.\d+$/.test(graphVersion)) {
    return jsonResponse({ error: "Invalid WhatsApp Phone Number ID or Graph API version configuration" }, 500);
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return jsonResponse({ error: "Request body must be valid JSON" }, 400);
  }

  if (!isRecord(input)) {
    return jsonResponse({ error: "Request body must be a JSON object" }, 400);
  }

  const to = typeof input.to === "string" ? input.to.trim() : "";
  const type = typeof input.type === "string" ? input.type : "";
  const payload = input.payload;

  if (!/^\+?[1-9]\d{6,14}$/.test(to)) {
    return jsonResponse({ error: "to must be a valid international phone number" }, 400);
  }
  if (!ALLOWED_MESSAGE_TYPES.has(type)) {
    return jsonResponse({
      error: "Unsupported message type",
      allowed_types: Array.from(ALLOWED_MESSAGE_TYPES),
    }, 400);
  }
  if (!isRecord(payload) || Object.keys(payload).length === 0) {
    return jsonResponse({ error: "payload must be a non-empty object for the selected type" }, 400);
  }
  if (type === "text" && (typeof payload.body !== "string" || !payload.body.trim())) {
    return jsonResponse({ error: "payload.body is required for text messages" }, 400);
  }

  const graphUrl = `https://graph.facebook.com/${graphVersion}/${phoneNumberId}/messages`;
  const graphPayload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type,
    [type]: payload,
  };

  try {
    const metaResponse = await fetch(graphUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(graphPayload),
    });

    const result = await metaResponse.json().catch(() => ({}));
    if (!metaResponse.ok) {
      console.error("Meta WhatsApp API rejected message:", metaResponse.status, result);
      return jsonResponse({
        error: "Meta WhatsApp API request failed",
        meta_status: metaResponse.status,
        details: result,
      }, metaResponse.status >= 400 && metaResponse.status < 500 ? 400 : 502);
    }

    return jsonResponse({ success: true, data: result });
  } catch (error) {
    console.error("Meta WhatsApp API network error:", error);
    return jsonResponse({ error: "Unable to reach Meta WhatsApp API" }, 502);
  }
});
