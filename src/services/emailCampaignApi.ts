import { apiRequest, USE_MOCK, waitMock } from "./httpClient";

const CANDIDATE_PREFIXES = ["/api/v1/campaigns", "/api/campaigns"];
let cachedPrefix: string | null = null;

export type CampaignStatus = "Draft" | "Sending" | "Completed";

export interface CampaignLeadRecipient {
  id: string;
  name: string;
  email: string;
  businessName: string;
  source: string;
  createdAt?: string;
  unsubscribed?: boolean;
  unsubscribedAt?: string;
}

export interface UnsubscribePayload {
  email: string;
  token?: string;
  campaignId?: string;
  reason?: string;
}

export interface CreateLeadPayload {
  name: string;
  email: string;
  businessName: string;
  source?: string;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  htmlContent: string;
  updatedAt: string;
  isDefault?: boolean;
}

export interface SaveTemplatePayload {
  name: string;
  subject: string;
  htmlContent: string;
}

export interface SendTestEmailPayload {
  testEmail: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  htmlContent: string;
}

export interface SendCampaignPayload {
  campaignTitle: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  htmlContent: string;
  recipients: Array<{
    name: string;
    email: string;
    businessName: string;
  }>;
}

export interface CampaignRecipientLog {
  name: string;
  email: string;
  businessName: string;
  status: "Sent" | "Failed" | "Queued";
  detail: string;
}

export interface CampaignHistoryRecord {
  id: string;
  campaignTitle: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  total: number;
  sent: number;
  failed: number;
  status: CampaignStatus;
  date: string;
  recipients: CampaignRecipientLog[];
}

const LEADS_STORAGE_KEY = "jervix_campaign_mock_leads_v1";
const TEMPLATES_STORAGE_KEY = "jervix_campaign_mock_templates_v1";
const HISTORY_STORAGE_KEY = "jervix_campaign_mock_history_v1";
const UNSUBSCRIBED_STORAGE_KEY = "jervix_campaign_mock_unsubscribed_v1";

const DEFAULT_LEADS: CampaignLeadRecipient[] = [
  {
    id: "lead-101",
    name: "Rohan Verma",
    email: "rohan@finscalelabs.in",
    businessName: "FinScale Labs",
    source: "/connect",
    createdAt: "2026-12-12T09:15:00.000Z",
  },
  {
    id: "lead-102",
    name: "Ananya Sharma",
    email: "ananya@medbridgecare.com",
    businessName: "MedBridge Care",
    source: "Visiting Card QR",
    createdAt: "2026-12-14T11:30:00.000Z",
  },
  {
    id: "lead-103",
    name: "Vikramaditya Nair",
    email: "vikram@nexalogistics.co.in",
    businessName: "Nexa Freight & Logistics",
    source: "/connect",
    createdAt: "2026-12-16T15:00:00.000Z",
  },
  {
    id: "lead-104",
    name: "Priya Deshmukh",
    email: "priya@eduspark.org",
    businessName: "EduSpark Academy",
    source: "Homepage Offer",
    createdAt: "2026-12-17T18:20:00.000Z",
  },
];

export const DEFAULT_PROMO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#f4f7fb;font-family:'Segoe UI',Arial,sans-serif;color:#0a2540;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f4f7fb;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 12px 30px rgba(10,37,64,0.08);">
          <tr>
            <td style="background:linear-gradient(135deg,#07192e 0%,#0a2540 60%,#144272 100%);padding:28px 32px;color:#ffffff;">
              <span style="display:inline-block;padding:5px 12px;border-radius:999px;background:rgba(223,194,125,0.18);border:1px solid rgba(223,194,125,0.45);color:#f3dfb0;font-size:11px;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;">
                Year-End Offer · Valid till 31st Dec 2026
              </span>
              <h1 style="margin:14px 0 8px;font-size:24px;line-height:1.25;font-weight:800;color:#ffffff;">
                Get a Free Single-Page Website for {{business_name}}
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.55;color:#cbd5e1;">
                Custom mobile-ready launch page crafted by Jervix Technologies — zero upfront design fee before 31st December 2026.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              <p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:#1e293b;">
                Hi <strong>{{name}}</strong>,
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#334155;">
                As we close out 2026, Jervix Technologies is helping ambitious businesses like <strong>{{business_name}}</strong> upgrade their digital presence with a complimentary, conversion-focused <strong>single-page business website</strong> delivered within 24 hours.
              </p>
              <p style="margin:22px 0;text-align:center;">
                <a href="https://www.jervix.com/connect?utm_source=email_campaign&utm_campaign=dec_2026_free_page"
                   style="display:inline-block;padding:13px 26px;background:linear-gradient(90deg,#0a2540,#2f80ed);color:#ffffff;text-decoration:none;border-radius:999px;font-size:14px;font-weight:700;">
                  Claim Free Homepage Slot →
                </a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:16px 32px;border-top:1px solid #e2e8f0;text-align:center;font-size:11.5px;line-height:1.55;color:#64748b;">
              <div style="margin-bottom:10px;">
                <strong style="color:#0a2540;">Jervix Technologies</strong> · info@jervix.com · www.jervix.com
              </div>
              <a href="{{unsubscribe_url}}"
                 style="display:inline-block;padding:7px 16px;border:1px solid #cbd5e1;border-radius:999px;background-color:#ffffff;color:#475569;text-decoration:none;font-size:11.5px;font-weight:700;">
                Unsubscribe
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

export const STARTER_STUDIO_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
</head>
<body style="margin:0;padding:0;background-color:#f6f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#0a2540;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f6f7f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
          <tr>
            <td style="height:4px;background-color:#0a2540;font-size:0;line-height:0;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:22px 30px 16px;">
              <img src="https://www.jervix.com/assets/logo.png" alt="Jervix Technologies" height="24" style="display:block;height:24px;width:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 30px 20px;">
              <img src="https://www.jervix.com/assets/jervix-homepage-edition.jpg" alt="Single-page homepage presentation" width="540" style="display:block;width:100%;max-width:540px;height:auto;border-radius:10px;border:1px solid #e2e8f0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 30px 28px;font-size:15px;line-height:1.68;color:#334155;">
              <h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;font-weight:700;color:#0a2540;">
                A tailored single-page homepage draft for {{business_name}}
              </h1>
              <p style="margin:0 0 14px;">Hi {{name}},</p>
              <p style="margin:0 0 18px;">
                Our studio team has reserved year-end slots through <strong>December 31, 2026</strong> to design a complete single-page business website homepage for <strong>{{business_name}}</strong> with zero upfront design fee.
              </p>
              <p style="margin:20px 0;">
                <a href="https://www.jervix.com/connect"
                   style="display:inline-block;padding:12px 22px;background:#0a2540;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
                  Share Your Brief for {{business_name}} &rarr;
                </a>
              </p>
              <p style="margin:0;font-size:13px;color:#64748b;">
                Warm regards,<br/>
                <strong>Jervix Technologies</strong> · info@jervix.com
              </p>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:16px 30px;border-top:1px solid #e5e7eb;text-align:center;font-size:11.5px;line-height:1.55;color:#64748b;">
              <div style="margin-bottom:10px;">
                Don&rsquo;t want future updates for {{business_name}}?
              </div>
              <a href="{{unsubscribe_url}}"
                 style="display:inline-block;padding:7px 16px;border:1px solid #cbd5e1;border-radius:999px;background-color:#ffffff;color:#475569;text-decoration:none;font-size:11.5px;font-weight:700;">
                Unsubscribe
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

export const STUDIO_PASS_HTML = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Homepage Studio Pass for {{business_name}} | Jervix Technologies</title>
</head>
<body style="margin:0;padding:0;background-color:#eef2f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0a2540;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#eef2f7;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:22px;overflow:hidden;border:1px solid #dbe3ef;box-shadow:0 18px 44px rgba(10,37,64,0.12);">
          <tr>
            <td style="background-color:#081c36;background-image:linear-gradient(145deg,#071629 0%,#0c2c52 55%,#18549b 100%);padding:26px 28px 28px;color:#ffffff;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:20px;">
                <tr>
                  <td align="left" valign="middle">
                    <img src="https://www.jervix.com/assets/logo-white.png" alt="Jervix Technologies" height="26" style="display:block;height:26px;width:auto;border:0;" />
                  </td>
                  <td align="right" valign="middle">
                    <span style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:rgba(223,194,125,0.18);border:1px solid rgba(223,194,125,0.5);color:#f3dfb0;font-size:10.5px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;white-space:nowrap;">
                      Studio Edition · Dec 31
                    </span>
                  </td>
                </tr>
              </table>
              <h1 style="margin:0 0 10px;font-size:28px;line-height:1.18;font-weight:800;letter-spacing:-0.02em;color:#ffffff;">
                A Custom Homepage for<br />
                <span style="color:#f3dfb0;">{{business_name}}</span>, Built in 24 Hrs.
              </h1>
              <p style="margin:0 0 22px;font-size:14px;line-height:1.6;color:#cbd5e1;max-width:480px;">
                Hi {{name}}, we have opened year-end studio slots to craft a complete, mobile-ready single-page website for your business with zero upfront design fee.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#ffffff;border-radius:16px;overflow:hidden;border:2px solid rgba(223,194,125,0.45);">
                <tr>
                  <td style="padding:0;line-height:0;">
                    <img src="https://www.jervix.com/assets/jervix-homepage-edition.jpg" alt="Bespoke single-page website architecture" width="540" style="display:block;width:100%;max-width:540px;height:auto;border:0;" />
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:26px 28px 18px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#faf6ec;border:1.5px solid #e7d7ad;border-radius:16px;overflow:hidden;">
                <tr>
                  <td style="padding:16px 20px;">
                    <span style="display:inline-block;font-size:11px;font-weight:800;letter-spacing:0.08em;text-transform:uppercase;color:#9a7526;">STUDIO BUILD PASS · 2026</span>
                    <div style="margin-top:3px;font-size:17px;font-weight:800;color:#0a2540;">Reserved for {{business_name}}</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:6px 28px 26px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0a2540;border-radius:16px;text-align:center;">
                <tr>
                  <td align="center" style="padding:22px 20px;">
                    <div style="font-size:17px;font-weight:800;color:#ffffff;line-height:1.35;">
                      Ready to see {{business_name}}'s new homepage?
                    </div>
                    <p style="margin:6px 0 18px;font-size:13px;line-height:1.55;color:#cbd5e1;">
                      Slots remain open through December 31, 2026.
                    </p>
                    <a href="https://www.jervix.com/connect" style="display:inline-block;padding:13px 28px;font-size:14px;font-weight:700;color:#ffffff;background:#2f80ed;text-decoration:none;border-radius:999px;">
                      Reserve Studio Slot &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="background-color:#f8fafc;padding:18px 28px;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
              <div style="margin-bottom:10px;">
                <strong style="color:#0a2540;">Jervix Technologies</strong> · info@jervix.com · www.jervix.com
              </div>
              <a href="{{unsubscribe_url}}"
                 style="display:inline-block;padding:7px 16px;border:1px solid #cbd5e1;border-radius:999px;background-color:#ffffff;color:#475569;text-decoration:none;font-size:11.5px;font-weight:700;">
                Unsubscribe
              </a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

const DEFAULT_TEMPLATES: EmailTemplate[] = [
  {
    id: "tpl-free-single-page-dec2026",
    name: "Free Single-Page Website – Valid till 31st Dec 2026",
    subject:
      "{{name}}, claim a Free Single-Page Website for {{business_name}} (Valid till 31st Dec 2026)",
    htmlContent: DEFAULT_PROMO_HTML,
    updatedAt: "2026-12-18T10:30:00.000Z",
    isDefault: true,
  },
  {
    id: "tpl-studio-pass-2026",
    name: "Homepage Studio Pass Edition",
    subject: "{{business_name}} — Your 2026 Studio Pass (24-Hr Build)",
    htmlContent: STUDIO_PASS_HTML,
    updatedAt: "2026-12-19T14:15:00.000Z",
    isDefault: true,
  },
];

function readLocal<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed as T;
  } catch {
    return fallback;
  }
}

function writeLocal<T>(key: string, value: T) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in mock mode
  }
}

const LOCAL_PREVIEW_ASSETS: Record<string, string> = {
  "https://www.jervix.com/assets/jervix-customer-spotlight-hero.jpg":
    "/assets/jervix-customer-spotlight-hero.jpg",
  "https://www.jervix.com/assets/jervix-homepage-edition.jpg":
    "/assets/jervix-homepage-edition.jpg",
  "https://www.jervix.com/assets/logo-white.png": "/assets/logo-white.png",
  "https://www.jervix.com/assets/logo.png": "/assets/logo.png",
};

export function applyPreviewMergeTags(
  raw: string,
  sample: { name: string; businessName: string; email?: string }
): string {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://mail.jervix.com";
  const previewEmail = encodeURIComponent(sample.email || "rohan@finscalelabs.in");

  let rendered = raw
    .replace(/\{\{\s*name\s*\}\}/gi, sample.name || "Rohan Verma")
    .replace(/\{\{\s*business_name\s*\}\}/gi, sample.businessName || "FinScale Labs")
    .replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, `${origin}/unsubscribe?email=${previewEmail}`);

  // Resolve bundled assets to the current app origin inside iframe srcDoc previews
  // while keeping production https:// URLs untouched for real email delivery.
  if (typeof window !== "undefined" && window.location?.origin) {
    for (const [remoteUrl, localPath] of Object.entries(LOCAL_PREVIEW_ASSETS)) {
      rendered = rendered.split(remoteUrl).join(`${origin}${localPath}`);
    }
    rendered = rendered.replace(
      /src=(["'])\/assets\//gi,
      `src=$1${origin}/assets/`
    );
  }

  return rendered;
}

function pickString(obj: Record<string, unknown>, keys: string[], fallback = ""): string {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return fallback;
}

function extractArray(payload: Record<string, unknown>, keys: string[]): unknown[] {
  for (const key of keys) {
    if (Array.isArray(payload[key])) {
      return payload[key] as unknown[];
    }
  }
  if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
    const nested = payload.data as Record<string, unknown>;
    for (const key of keys) {
      if (Array.isArray(nested[key])) {
        return nested[key] as unknown[];
      }
    }
  }
  return [];
}

function extractObject(payload: Record<string, unknown>): Record<string, unknown> {
  if (payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)) {
    return payload.data as Record<string, unknown>;
  }
  if (payload.template && typeof payload.template === "object" && !Array.isArray(payload.template)) {
    return payload.template as Record<string, unknown>;
  }
  if (payload.campaign && typeof payload.campaign === "object" && !Array.isArray(payload.campaign)) {
    return payload.campaign as Record<string, unknown>;
  }
  if (payload.lead && typeof payload.lead === "object" && !Array.isArray(payload.lead)) {
    return payload.lead as Record<string, unknown>;
  }
  return payload;
}

function normalizeLead(raw: unknown, idx: number): CampaignLeadRecipient | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const email = pickString(obj, ["email"]).toLowerCase();
  if (!email) return null;

  const rawStatus = pickString(obj, ["status"], "").toLowerCase();
  const isUnsubscribed =
    Boolean(obj.unsubscribed) ||
    Boolean(obj.isUnsubscribed) ||
    rawStatus === "unsubscribed";

  return {
    id: pickString(obj, ["_id", "id"], `lead-${idx}-${email}`),
    name: pickString(
      obj,
      ["name", "yourName", "founderName", "contactName"],
      email.split("@")[0]
    ),
    email,
    businessName: pickString(
      obj,
      [
        "businessName",
        "business_name",
        "organizationName",
        "organisationName",
        "companyName",
        "productName",
      ],
      "—"
    ),
    source: pickString(obj, ["source", "leadType", "utmSource"], "Direct Contact"),
    createdAt: pickString(obj, ["createdAt", "updatedAt"], ""),
    unsubscribed: isUnsubscribed,
    unsubscribedAt: pickString(obj, ["unsubscribedAt"], "") || undefined,
  };
}

function normalizeTemplate(raw: unknown, idx: number): EmailTemplate | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = pickString(obj, ["name"]);
  if (!name) return null;

  return {
    id: pickString(obj, ["_id", "id"], `tpl-${idx}`),
    name,
    subject: pickString(obj, ["subject"]),
    htmlContent: typeof obj.htmlContent === "string" ? obj.htmlContent : "",
    updatedAt: pickString(obj, ["updatedAt", "createdAt"], new Date().toISOString()),
    isDefault: Boolean(obj.isDefault),
  };
}

function normalizeRecipientLog(raw: unknown): CampaignRecipientLog | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const email = pickString(obj, ["email"]);
  if (!email) return null;

  const rawStatus = pickString(obj, ["status"], "Sent");
  const status: CampaignRecipientLog["status"] =
    rawStatus === "Failed" || rawStatus === "Queued" ? rawStatus : "Sent";

  return {
    name: pickString(obj, ["name"], "Recipient"),
    email,
    businessName: pickString(obj, ["businessName", "business_name"], "—"),
    status,
    detail: pickString(
      obj,
      ["detail", "error", "message"],
      status === "Sent" ? "Delivered" : status
    ),
  };
}

function normalizeHistoryRecord(raw: unknown, idx: number): CampaignHistoryRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const campaignTitle = pickString(obj, ["campaignTitle", "title"]);
  if (!campaignTitle) return null;

  const rawStatus = pickString(obj, ["status"], "Completed");
  const status: CampaignStatus =
    rawStatus === "Draft" || rawStatus === "Sending" ? rawStatus : "Completed";

  const recipients = Array.isArray(obj.recipients)
    ? obj.recipients
        .map(normalizeRecipientLog)
        .filter((item): item is CampaignRecipientLog => item !== null)
    : [];

  return {
    id: pickString(obj, ["_id", "id"], `cmp-${idx}`),
    campaignTitle,
    senderName: pickString(obj, ["senderName"], "Jervix Campaign Studio"),
    senderEmail: pickString(obj, ["senderEmail"], "info@jervix.com"),
    subject: pickString(obj, ["subject"]),
    total: Number(obj.total ?? recipients.length ?? 0),
    sent: Number(obj.sent ?? 0),
    failed: Number(obj.failed ?? 0),
    status,
    date: pickString(
      obj,
      ["date", "sentAt", "createdAt", "updatedAt"],
      new Date().toISOString()
    ),
    recipients,
  };
}

async function requestWithPrefixFallback(
  suffix: string,
  init: RequestInit = {},
  options: { auth?: boolean } = {}
): Promise<Record<string, unknown>> {
  const orderedPrefixes = cachedPrefix
    ? [cachedPrefix, ...CANDIDATE_PREFIXES.filter((p) => p !== cachedPrefix)]
    : CANDIDATE_PREFIXES;

  let lastError = "Unable to reach campaign service.";

  for (const prefix of orderedPrefixes) {
    const res = await apiRequest(`${prefix}${suffix}`, init, options);
    if (res.ok) {
      cachedPrefix = prefix;
      return res.data;
    }

    if (res.status === 404 || res.status === 405) {
      lastError = res.errorMessage || `Endpoint ${prefix}${suffix} returned ${res.status}.`;
      continue;
    }

    throw new Error(res.errorMessage || "Campaign request failed.");
  }

  throw new Error(lastError);
}

/* ---------- Leads / Contacts API ---------- */

export async function getLeads(): Promise<CampaignLeadRecipient[]> {
  if (USE_MOCK) {
    await waitMock(200);
    const stored = readLocal<CampaignLeadRecipient[] | null>(LEADS_STORAGE_KEY, null);
    const base = stored || DEFAULT_LEADS;
    if (!stored) {
      writeLocal(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    }
    const unsubscribedMap = readLocal<Record<string, string>>(UNSUBSCRIBED_STORAGE_KEY, {});
    return base.map((lead) => {
      const unsubAt = unsubscribedMap[lead.email.toLowerCase()];
      return unsubAt
        ? { ...lead, unsubscribed: true, unsubscribedAt: unsubAt }
        : lead;
    });
  }

  const data = await requestWithPrefixFallback("/leads", { method: "GET" });
  const list = extractArray(data, ["data", "leads", "items", "recipients"]);
  return list
    .map(normalizeLead)
    .filter((item): item is CampaignLeadRecipient => item !== null);
}

export async function unsubscribeEmail(
  payload: UnsubscribePayload
): Promise<{ success: boolean; message: string }> {
  const email = payload.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Please enter a valid email address.");
  }

  if (USE_MOCK) {
    await waitMock(320);
    const unsubscribedMap = readLocal<Record<string, string>>(UNSUBSCRIBED_STORAGE_KEY, {});
    const timestamp = new Date().toISOString();
    unsubscribedMap[email] = timestamp;
    writeLocal(UNSUBSCRIBED_STORAGE_KEY, unsubscribedMap);

    const leads = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    writeLocal(
      LEADS_STORAGE_KEY,
      leads.map((lead) =>
        lead.email.toLowerCase() === email
          ? { ...lead, unsubscribed: true, unsubscribedAt: timestamp }
          : lead
      )
    );
    return {
      success: true,
      message: `${email} has been unsubscribed from future email campaigns.`,
    };
  }

  const data = await requestWithPrefixFallback(
    "/unsubscribe",
    {
      method: "POST",
      body: JSON.stringify({
        email,
        token: payload.token || undefined,
        campaignId: payload.campaignId || undefined,
        reason: payload.reason || undefined,
      }),
    },
    { auth: false }
  );

  return {
    success: data.success !== false,
    message:
      (typeof data.message === "string" && data.message.trim()) ||
      `${email} has been unsubscribed from future email campaigns.`,
  };
}

export async function createLead(
  payload: CreateLeadPayload
): Promise<CampaignLeadRecipient> {
  const cleaned = {
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    businessName: payload.businessName.trim() || "—",
    source: payload.source?.trim() || "Manual Entry",
  };

  if (USE_MOCK) {
    await waitMock(220);
    const existing = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    if (existing.some((l) => l.email === cleaned.email)) {
      throw new Error(`A contact with email "${cleaned.email}" already exists.`);
    }
    const created: CampaignLeadRecipient = {
      id: `lead-${Date.now()}`,
      ...cleaned,
      createdAt: new Date().toISOString(),
    };
    writeLocal(LEADS_STORAGE_KEY, [created, ...existing]);
    return created;
  }

  const data = await requestWithPrefixFallback("/leads", {
    method: "POST",
    body: JSON.stringify(cleaned),
  });
  const normalized = normalizeLead(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Server returned an unexpected contact format.");
  }
  return normalized;
}

export async function deleteLead(id: string): Promise<void> {
  if (USE_MOCK) {
    await waitMock(180);
    const existing = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    writeLocal(
      LEADS_STORAGE_KEY,
      existing.filter((item) => item.id !== id)
    );
    return;
  }

  await requestWithPrefixFallback(`/leads/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/* ---------- Templates API ---------- */

export async function getTemplates(): Promise<EmailTemplate[]> {
  if (USE_MOCK) {
    await waitMock(180);
    const stored = readLocal<EmailTemplate[] | null>(TEMPLATES_STORAGE_KEY, null);
    if (!stored || stored.length === 0) {
      writeLocal(TEMPLATES_STORAGE_KEY, DEFAULT_TEMPLATES);
      return [...DEFAULT_TEMPLATES];
    }
    return stored;
  }

  const data = await requestWithPrefixFallback("/templates", { method: "GET" });
  const list = extractArray(data, ["data", "templates", "items"]);
  return list
    .map(normalizeTemplate)
    .filter((item): item is EmailTemplate => item !== null);
}

export async function getTemplateById(id: string): Promise<EmailTemplate> {
  if (USE_MOCK) {
    await waitMock(160);
    const existing = readLocal<EmailTemplate[]>(TEMPLATES_STORAGE_KEY, DEFAULT_TEMPLATES);
    const found = existing.find((item) => item.id === id);
    if (!found) throw new Error("Template not found.");
    return found;
  }

  const data = await requestWithPrefixFallback(`/templates/${encodeURIComponent(id)}`, {
    method: "GET",
  });
  const normalized = normalizeTemplate(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Template not found.");
  }
  return normalized;
}

export async function saveTemplate(payload: SaveTemplatePayload): Promise<EmailTemplate> {
  if (USE_MOCK) {
    await waitMock(260);
    const existing = readLocal<EmailTemplate[]>(TEMPLATES_STORAGE_KEY, DEFAULT_TEMPLATES);
    const newTemplate: EmailTemplate = {
      id: `tpl-${Date.now()}`,
      name: payload.name.trim(),
      subject: payload.subject.trim(),
      htmlContent: payload.htmlContent,
      updatedAt: new Date().toISOString(),
    };
    writeLocal(TEMPLATES_STORAGE_KEY, [newTemplate, ...existing]);
    return newTemplate;
  }

  const data = await requestWithPrefixFallback("/templates", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const normalized = normalizeTemplate(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Server returned an unexpected template format.");
  }
  return normalized;
}

export async function updateTemplate(
  id: string,
  payload: SaveTemplatePayload
): Promise<EmailTemplate> {
  if (USE_MOCK) {
    await waitMock(260);
    const existing = readLocal<EmailTemplate[]>(TEMPLATES_STORAGE_KEY, DEFAULT_TEMPLATES);
    let updated: EmailTemplate | null = null;
    const nextList = existing.map((tpl) => {
      if (tpl.id === id) {
        updated = {
          ...tpl,
          name: payload.name.trim(),
          subject: payload.subject.trim(),
          htmlContent: payload.htmlContent,
          updatedAt: new Date().toISOString(),
        };
        return updated;
      }
      return tpl;
    });
    if (!updated) throw new Error("Template not found.");
    writeLocal(TEMPLATES_STORAGE_KEY, nextList);
    return updated;
  }

  const data = await requestWithPrefixFallback(`/templates/${encodeURIComponent(id)}`, {
    method: "PUT",
    body: JSON.stringify(payload),
  });
  const normalized = normalizeTemplate(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Server returned an unexpected template format.");
  }
  return normalized;
}

export async function deleteTemplate(id: string): Promise<void> {
  if (USE_MOCK) {
    await waitMock(180);
    const existing = readLocal<EmailTemplate[]>(TEMPLATES_STORAGE_KEY, DEFAULT_TEMPLATES);
    writeLocal(
      TEMPLATES_STORAGE_KEY,
      existing.filter((item) => item.id !== id)
    );
    return;
  }

  await requestWithPrefixFallback(`/templates/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
}

/* ---------- Email Dispatch & History API ---------- */

export async function sendTestEmail(
  payload: SendTestEmailPayload
): Promise<{ success: boolean; message: string }> {
  if (USE_MOCK) {
    await waitMock(420);
    return {
      success: true,
      message: `Test email dispatched cleanly to ${payload.testEmail} (mock mode).`,
    };
  }

  const data = await requestWithPrefixFallback("/test", {
    method: "POST",
    body: JSON.stringify(payload),
  });

  return {
    success: data.success !== false,
    message:
      (typeof data.message === "string" && data.message.trim()) ||
      `Test email sent successfully to ${payload.testEmail}.`,
  };
}

export async function sendCampaign(
  payload: SendCampaignPayload
): Promise<CampaignHistoryRecord> {
  if (USE_MOCK) {
    await waitMock(500);
    const recipientLogs: CampaignRecipientLog[] = payload.recipients.map((recipient) => ({
      name: recipient.name || "Recipient",
      email: recipient.email,
      businessName: recipient.businessName || "Your Business",
      status: "Sent",
      detail: "Accepted by campaign queue (mock)",
    }));

    const record: CampaignHistoryRecord = {
      id: `cmp-${Date.now()}`,
      campaignTitle: payload.campaignTitle.trim(),
      senderName: payload.senderName.trim(),
      senderEmail: payload.senderEmail.trim(),
      subject: payload.subject.trim(),
      total: recipientLogs.length,
      sent: recipientLogs.length,
      failed: 0,
      status: "Completed",
      date: new Date().toISOString(),
      recipients: recipientLogs,
    };

    const existing = readLocal<CampaignHistoryRecord[]>(HISTORY_STORAGE_KEY, []);
    writeLocal(HISTORY_STORAGE_KEY, [record, ...existing]);
    return record;
  }

  const data = await requestWithPrefixFallback("/send", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const normalized = normalizeHistoryRecord(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Server returned an unexpected campaign response.");
  }
  return normalized;
}

export async function getCampaignHistory(): Promise<CampaignHistoryRecord[]> {
  if (USE_MOCK) {
    await waitMock(200);
    return readLocal<CampaignHistoryRecord[]>(HISTORY_STORAGE_KEY, []);
  }

  const data = await requestWithPrefixFallback("/history", { method: "GET" });
  const list = extractArray(data, ["data", "history", "campaigns", "items"]);
  return list
    .map(normalizeHistoryRecord)
    .filter((item): item is CampaignHistoryRecord => item !== null);
}

export async function getCampaignHistoryById(id: string): Promise<CampaignHistoryRecord> {
  if (USE_MOCK) {
    const existing = readLocal<CampaignHistoryRecord[]>(HISTORY_STORAGE_KEY, []);
    const found = existing.find((item) => item.id === id);
    if (!found) throw new Error("Campaign record not found.");
    return found;
  }

  const data = await requestWithPrefixFallback(`/history/${encodeURIComponent(id)}`, {
    method: "GET",
  });
  const normalized = normalizeHistoryRecord(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Campaign record not found.");
  }
  return normalized;
}
