import {
  constantTimeEqual,
  verifyMetaSignature,
} from "./whatsapp.ts";

Deno.test("constantTimeEqual accepts identical strings", () => {
  if (!constantTimeEqual("same", "same")) throw new Error("Expected equality");
});

Deno.test("constantTimeEqual rejects different strings and lengths", () => {
  if (constantTimeEqual("same", "diff")) throw new Error("Expected inequality");
  if (constantTimeEqual("short", "longer")) throw new Error("Expected inequality");
});

Deno.test("verifyMetaSignature accepts a valid SHA-256 HMAC", async () => {
  const body = new TextEncoder().encode('{"object":"whatsapp_business_account"}');
  const secret = "test-app-secret";
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const digest = new Uint8Array(await crypto.subtle.sign("HMAC", key, body));
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  const valid = await verifyMetaSignature(body, `sha256=${hex}`, secret);
  if (!valid) throw new Error("Expected valid signature");
});

Deno.test("verifyMetaSignature rejects invalid and missing signatures", async () => {
  const body = new TextEncoder().encode("{}");
  if (await verifyMetaSignature(body, null, "secret")) {
    throw new Error("Missing signature must be rejected");
  }
  if (await verifyMetaSignature(body, `sha256=${"0".repeat(64)}`, "secret")) {
    throw new Error("Invalid signature must be rejected");
  }
});
