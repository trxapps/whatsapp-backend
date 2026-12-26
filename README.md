# WhatsApp Backend

Supabase Edge Functions for Meta WhatsApp Cloud API.

## Functions

### `whatsapp-webhook`

URL: `/functions/v1/whatsapp-webhook`

- `GET`: verifies Meta webhook subscription using `META_VERIFY_TOKEN` and returns `hub.challenge`.
- `POST`: validates `X-Hub-Signature-256` against the raw request body using `META_APP_SECRET`, then stores the event in `public.whatsapp_webhook_events`.
- Meta webhook retries are supported: persistence failures return HTTP 500.
- Supabase JWT verification is disabled for this function because Meta does not send Supabase JWTs. The Meta signature is validated inside the handler.

### `whatsapp-send-messages`

URL: `/functions/v1/whatsapp-send-messages`

Requires `x-api-key: <WHATSAPP_SEND_API_KEY>`. This endpoint intentionally fails closed if the secret is not configured. Do not expose this key in browser code; call this function from a trusted server/operator backend.

Request body:

```json
{
  "to": "60123456789",
  "type": "text",
  "payload": {
    "body": "Hello from WhatsApp Cloud API"
  }
}
```

The `type` and `payload` are passed to the Meta messages endpoint after basic validation. Supported types: text, template, image, audio, video, document, sticker, location, contacts, interactive.

## Required Supabase secrets

| Secret | Used by |
| --- | --- |
| `META_VERIFY_TOKEN` | Webhook GET verification |
| `META_APP_SECRET` | Webhook POST signature verification |
| `META_ACCESS_TOKEN` | Sending messages |
| `WHATSAPP_PHONE_NUMBER_ID` | Meta messages endpoint |
| `META_GRAPH_API_VERSION` | Versioned Graph API URL, e.g. the version enabled for your Meta app |
| `WHATSAPP_SEND_API_KEY` | Protects the send-messages endpoint |

Supabase provides `SUPABASE_URL` and the project secret-key map `SUPABASE_SECRET_KEYS` in the Edge Function runtime. The webhook reads the `default` key from that map. For older projects, `SUPABASE_SERVICE_ROLE_KEY` is also supported. Do not commit real tokens or secrets.

## Database

Apply the migration in `supabase/migrations` before enabling webhook delivery. The event table has RLS enabled and no public policies.

## Local development and tests

```sh
supabase start
supabase db reset
deno test --allow-env supabase/functions/_shared/whatsapp_test.ts
supabase functions serve whatsapp-webhook --no-verify-jwt
supabase functions serve whatsapp-send-messages --no-verify-jwt
```

## Deploy

Deploy only after configuring the secrets and applying the migration:

```sh
supabase secrets set --env-file .env.production
supabase functions deploy whatsapp-webhook
supabase functions deploy whatsapp-send-messages
```

Production deployment is intentionally not performed by this repository change.
