# Jervix Campaign Studio — API Contract

All authenticated endpoints accept `Authorization: Bearer <token>` and/or HTTP-only cookies (`credentials: "include"`).

Base URL is configured via `VITE_API_BASE_URL` (default `https://mailapi.jervix.com`).
Campaign routes automatically try `/api/v1/campaigns/*` first and fall back to `/api/campaigns/*` on `404`/`405`.

---

## Authentication

### `POST /api/v1/auth/register`
Creates a new SaaS user account & workspace.
```json
{
  "name": "Rohan Verma",
  "companyName": "FinScale Labs",
  "email": "rohan@finscalelabs.in",
  "password": "securepassword123"
}
```
Response (`201`):
```json
{
  "token": "jwt-access-token",
  "user": {
    "id": "usr_123",
    "name": "Rohan Verma",
    "email": "rohan@finscalelabs.in",
    "companyName": "FinScale Labs",
    "role": "owner"
  }
}
```

### `POST /api/v1/auth/login`
```json
{ "email": "rohan@finscalelabs.in", "password": "securepassword123", "rememberMe": true }
```
When `rememberMe` is `true`, the client persists the session in `localStorage` until explicit logout; backends may issue a long-lived JWT/cookie when `true` and a session cookie when `false`.
Response (`200`): `{ "token": "...", "user": { ... } }`

### `GET /api/v1/auth/me`
Returns the currently authenticated user.

### `PUT /api/v1/auth/profile`
Optional profile & default sender settings update.
```json
{
  "name": "Rohan Verma",
  "companyName": "FinScale Labs",
  "defaultSenderName": "FinScale Team",
  "defaultSenderEmail": "hello@finscalelabs.in"
}
```

### `POST /api/v1/auth/logout`
Invalidates session/cookie.

---

## Contacts / Leads & Groups

- `GET /api/v1/campaigns/leads` — List contacts (`id`/`_id`, `name`, `email`, `businessName`, `source`, `groups: string[]`, `group?`, `website?`, `phone?`, `location?`, `category?`, `createdAt`, `unsubscribed`, `unsubscribedAt`)
- `POST /api/v1/campaigns/leads` — Create a contact (`{ name, email, businessName, source, groups, group, website?, phone?, location?, category? }`)
- `PUT /api/v1/campaigns/leads/:id` — Update contact details and/or group assignment (`{ name?, businessName?, source?, groups?, group?, website?, phone?, location?, category? }`)
- `DELETE /api/v1/campaigns/leads/:id` — Delete a contact

*(Optional business info fields `website`, `phone`, `location`, and `category` are stored on the lead record for your reference and are **not** required when sending emails via `/campaigns/send`.)*

### Contact Groups *(recommended for multi-device sync)*
- `GET /api/v1/campaigns/groups` — List groups (`id`/`_id`, `name`, `description`, `createdAt`)
- `POST /api/v1/campaigns/groups` — Create group (`{ name, description? }`)
- `DELETE /api/v1/campaigns/groups/:id` — Delete group (and remove from contacts)

*(Until `/groups` and `PUT /leads/:id` are added on the backend, the UI gracefully persists group definitions/mappings in `localStorage` and auto-syncs `groups` whenever new contacts are created.)*

---

## Email Templates

- `GET /api/v1/campaigns/templates` — List saved templates (`id`/`_id`, `name`, `subject`, `htmlContent`, `updatedAt`, `isDefault`)
- `GET /api/v1/campaigns/templates/:id` — Fetch single template
- `POST /api/v1/campaigns/templates` — Create template (`{ name, subject, htmlContent }`)
- `PUT /api/v1/campaigns/templates/:id` — Update template (`{ name, subject, htmlContent }`)
- `DELETE /api/v1/campaigns/templates/:id` — Delete template

---

## Email Dispatch & History

### `POST /api/v1/campaigns/test`
Sends a single test email.
```json
{
  "testEmail": "qa@company.com",
  "senderName": "FinScale Labs",
  "senderEmail": "hello@finscalelabs.in",
  "subject": "Preview subject",
  "htmlContent": "<html>...</html>"
}
```
Response: `{ "success": true, "message": "Test email sent successfully." }`

### `POST /api/v1/campaigns/unsubscribe` *(Public — no auth required)*
Marks an email address as unsubscribed when a recipient clicks the Unsubscribe button in an email.
```json
{
  "email": "rohan@finscalelabs.in",
  "token": "optional-signed-token",
  "campaignId": "optional-campaign-id",
  "reason": "Emails are no longer relevant to me"
}
```
Response (`200`):
```json
{
  "success": true,
  "message": "rohan@finscalelabs.in has been unsubscribed from future email campaigns."
}
```

### `POST /api/v1/campaigns/send`
Launches a bulk campaign and returns the created history record. Backends should:
1. Replace `{{unsubscribe_url}}` per recipient with `<FRONTEND_ORIGIN>/unsubscribe?email=<encoded>&token=<signedToken>&campaignId=<id>`.
2. Automatically skip any recipient whose email is marked `unsubscribed: true` and log their status/detail.
```json
{
  "campaignTitle": "Dec 2026 Promo",
  "senderName": "FinScale Labs",
  "senderEmail": "hello@finscalelabs.in",
  "subject": "Hi {{name}}",
  "htmlContent": "<html>...</html>",
  "recipients": [
    { "name": "Rohan Verma", "email": "rohan@finscalelabs.in", "businessName": "FinScale Labs" }
  ]
}
```

### `GET /api/v1/campaigns/history`
Lists campaign history records (`id`, `campaignTitle`, `senderName`, `senderEmail`, `subject`, `total`, `sent`, `failed`, `status`, `date`, `recipients`).

### `GET /api/v1/campaigns/history/:id`
Returns a single campaign record including recipient-level delivery logs (`name`, `email`, `businessName`, `status`: `"Sent" | "Failed" | "Queued"`, `detail`).
