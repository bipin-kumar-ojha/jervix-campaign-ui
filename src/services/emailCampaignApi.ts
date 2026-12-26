import {
  apiRequest,
  isSubscriptionRequiredError,
  USE_MOCK,
  waitMock,
} from "./httpClient";

const CANDIDATE_PREFIXES = ["/api/v1/campaigns", "/api/campaigns"];
let cachedPrefix: string | null = null;

export const DEFAULT_DAILY_EMAIL_LIMIT = 300;

export interface CampaignQuota {
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
  source: "brevo" | "history" | "warmup" | "workspace" | "local";
  planType?: string;
  isWarmup?: boolean;
  warmupDays?: number;
  warmupEndsAt?: string | null;
  resetsAt?: string;
  updatedAt: string;
}

export type BrevoQuota = CampaignQuota;

export type CampaignStatus = "Draft" | "Sending" | "Completed";

export interface ContactGroup {
  id: string;
  name: string;
  description?: string;
  createdAt?: string;
}

export interface CampaignLeadRecipient {
  id: string;
  name: string;
  email: string;
  businessName: string;
  source: string;
  groups: string[];
  website?: string;
  phone?: string;
  location?: string;
  category?: string;
  createdAt?: string;
  unsubscribed?: boolean;
  unsubscribedAt?: string;
  unsubscribeReason?: string;
  unsubscribeSource?: string;
  unsubscribeCampaignId?: string;
  bounced?: boolean;
  bouncedAt?: string;
  bounceReason?: string;
  bounceStatus?: string;
  isRoleAddress?: boolean;
}

export type LeadRejectionReason =
  | "invalid_syntax"
  | "duplicate_in_file"
  | "disposable_domain"
  | "already_exists"
  | "no_mx_record";

export interface RejectedLeadEntry {
  email: string;
  reason: LeadRejectionReason | string;
  dnsCode?: string;
  detail: string;
}

export interface ImportLeadsResponse {
  success: boolean;
  totalReceived: number;
  importedCount: number;
  rejectedCount: number;
  rejectedPreview: RejectedLeadEntry[];
  rejectedTruncated: boolean;
  data: CampaignLeadRecipient[];
}

export interface ValidateEmailsResponse {
  success: boolean;
  summary: {
    total: number;
    valid: number;
    invalidSyntax: number;
    noMx: number;
  };
  disposableCount: number;
  roleAddresses: string[];
  valid: string[];
  invalid: Array<{
    email: string;
    code: "invalid_syntax" | "disposable_domain" | "no_mx" | string;
    reason: string;
    reasonCode?: string;
    dnsCode?: string;
    isRoleAddress?: boolean;
  }>;
}

export function isLeadSendable(lead: CampaignLeadRecipient): boolean {
  return !lead.unsubscribed && !lead.bounced;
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
  groups?: string[];
  website?: string;
  phone?: string;
  location?: string;
  category?: string;
}

export interface UpdateLeadPayload {
  name?: string;
  businessName?: string;
  source?: string;
  groups?: string[];
  website?: string;
  phone?: string;
  location?: string;
  category?: string;
}

export interface AssignedTemplateUser {
  id: string;
  name?: string;
  email?: string;
  companyName?: string;
}

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  htmlContent: string;
  updatedAt: string;
  isDefault?: boolean;
  assignedTo?: string[];
  assignedUsers?: AssignedTemplateUser[];
  assignToAll?: boolean;
  createdBy?: string;
}

export interface SaveTemplatePayload {
  name: string;
  subject: string;
  htmlContent: string;
  assignedTo?: string[];
  assignToAll?: boolean;
}

export interface AssignTemplatePayload {
  assignedTo: string[];
  assignToAll?: boolean;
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

export type CampaignRecipientStatus =
  | "Queued"
  | "Skipped"
  | "Sent"
  | "Deferred"
  | "Delivered"
  | "Opened"
  | "Clicked"
  | "Bounced"
  | "Blocked"
  | "Failed"
  | "Spam"
  | "Unsubscribed";

export interface CampaignRecipientLog {
  name: string;
  email: string;
  businessName: string;
  status: CampaignRecipientStatus;
  detail: string;
  messageId?: string;
  brevoEvent?: string;
  lastEventAt?: string;
  deliveredAt?: string;
  openedAt?: string;
  clickedAt?: string;
  bouncedAt?: string;
  unsubscribeReason?: string;
}

export interface UnsubscribedUserEntry {
  email: string;
  name: string;
  businessName: string;
  groups: string[];
  reason: string;
  hasExplicitReason: boolean;
  detailNote?: string;
  sourceLabel: string;
  campaignId?: string;
  campaignTitle?: string;
  unsubscribedAt?: string;
}

const GENERIC_UNSUB_DETAILS = new Set([
  "unsubscribed",
  "unsubscribed by user",
  "opted out",
  "accepted by brevo (awaiting delivery status)",
]);

function isMeaningfulUnsubDetail(detail?: string): boolean {
  if (!detail) return false;
  const cleaned = detail.trim().toLowerCase();
  if (!cleaned) return false;
  return !GENERIC_UNSUB_DETAILS.has(cleaned);
}

export function buildUnsubscribedEntries(
  leads: CampaignLeadRecipient[],
  history: CampaignHistoryRecord[]
): UnsubscribedUserEntry[] {
  const byEmail = new Map<string, UnsubscribedUserEntry>();
  const campaignById = new Map<string, CampaignHistoryRecord>();
  for (const rec of history) {
    campaignById.set(rec.id, rec);
  }

  // First index unsubscribe events from campaign delivery history
  const historyEventByEmail = new Map<
    string,
    {
      name: string;
      businessName: string;
      detail: string;
      reason?: string;
      brevoEvent?: string;
      campaignId: string;
      campaignTitle: string;
      eventAt?: string;
    }
  >();

  for (const cmp of history) {
    for (const r of cmp.recipients || []) {
      const emailKey = r.email.trim().toLowerCase();
      if (!emailKey) continue;
      const isUnsubEvent =
        r.status === "Unsubscribed" ||
        (r.brevoEvent || "").toLowerCase().includes("unsub");
      if (!isUnsubEvent) continue;

      const eventAt = r.lastEventAt || cmp.date;
      const existing = historyEventByEmail.get(emailKey);
      if (!existing || (eventAt && (!existing.eventAt || eventAt > existing.eventAt))) {
        historyEventByEmail.set(emailKey, {
          name: r.name,
          businessName: r.businessName,
          detail: r.detail,
          reason: r.unsubscribeReason,
          brevoEvent: r.brevoEvent,
          campaignId: cmp.id,
          campaignTitle: cmp.campaignTitle,
          eventAt,
        });
      }
    }
  }

  // Merge all unsubscribed leads
  for (const lead of leads) {
    if (!lead.unsubscribed) continue;
    const emailKey = lead.email.trim().toLowerCase();
    const evt = historyEventByEmail.get(emailKey);
    const linkedCampaign =
      (lead.unsubscribeCampaignId && campaignById.get(lead.unsubscribeCampaignId)) ||
      (evt ? campaignById.get(evt.campaignId) : undefined);

    const leadReason = lead.unsubscribeReason?.trim();
    const evtReason = evt?.reason?.trim();
    const evtDetail = evt?.detail?.trim();

    let reason = "No reason provided";
    let hasExplicitReason = false;
    let detailNote: string | undefined;

    if (leadReason) {
      reason = leadReason;
      hasExplicitReason = true;
      if (evtDetail && isMeaningfulUnsubDetail(evtDetail) && evtDetail.toLowerCase() !== leadReason.toLowerCase()) {
        detailNote = evtDetail;
      }
    } else if (evtReason) {
      reason = evtReason;
      hasExplicitReason = true;
      if (evtDetail && isMeaningfulUnsubDetail(evtDetail) && evtDetail.toLowerCase() !== evtReason.toLowerCase()) {
        detailNote = evtDetail;
      }
    } else if (evtDetail && isMeaningfulUnsubDetail(evtDetail)) {
      reason = evtDetail;
      hasExplicitReason = true;
    } else if (evt?.brevoEvent) {
      reason = "Unsubscribed via email client / Brevo";
      hasExplicitReason = false;
      detailNote = `Event: ${evt.brevoEvent}`;
    }

    const sourceLabel = lead.unsubscribeSource
      ? lead.unsubscribeSource
      : leadReason || evtReason
        ? "Unsubscribe Form"
        : evt?.brevoEvent
          ? "Brevo Event"
          : "Unsubscribed";

    byEmail.set(emailKey, {
      email: emailKey,
      name: lead.name || evt?.name || emailKey.split("@")[0],
      businessName:
        lead.businessName && lead.businessName !== "—"
          ? lead.businessName
          : evt?.businessName || "—",
      groups: lead.groups || [],
      reason,
      hasExplicitReason,
      detailNote,
      sourceLabel,
      campaignId: lead.unsubscribeCampaignId || evt?.campaignId,
      campaignTitle: linkedCampaign?.campaignTitle || evt?.campaignTitle,
      unsubscribedAt: lead.unsubscribedAt || evt?.eventAt,
    });
  }

  // Include recipients flagged unsubscribed in campaign history even if removed from contacts
  for (const [emailKey, evt] of historyEventByEmail.entries()) {
    if (byEmail.has(emailKey)) continue;
    const evtReason = evt.reason?.trim();
    const evtDetail = evt.detail?.trim();
    let reason = "No reason provided";
    let hasExplicitReason = false;
    let detailNote: string | undefined;

    if (evtReason) {
      reason = evtReason;
      hasExplicitReason = true;
      if (evtDetail && isMeaningfulUnsubDetail(evtDetail) && evtDetail.toLowerCase() !== evtReason.toLowerCase()) {
        detailNote = evtDetail;
      }
    } else if (evtDetail && isMeaningfulUnsubDetail(evtDetail)) {
      reason = evtDetail;
      hasExplicitReason = true;
    } else if (evt.brevoEvent) {
      reason = "Unsubscribed via email client / Brevo";
      detailNote = `Event: ${evt.brevoEvent}`;
    }

    byEmail.set(emailKey, {
      email: emailKey,
      name: evt.name || emailKey.split("@")[0],
      businessName: evt.businessName || "—",
      groups: [],
      reason,
      hasExplicitReason,
      detailNote,
      sourceLabel: evtReason ? "Unsubscribe Form" : evt.brevoEvent ? "Brevo Event" : "Campaign Event",
      campaignId: evt.campaignId,
      campaignTitle: evt.campaignTitle,
      unsubscribedAt: evt.eventAt,
    });
  }

  return Array.from(byEmail.values()).sort((a, b) => {
    const ta = a.unsubscribedAt ? new Date(a.unsubscribedAt).getTime() : 0;
    const tb = b.unsubscribedAt ? new Date(b.unsubscribedAt).getTime() : 0;
    return tb - ta;
  });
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
  skipped: number;
  delivered: number;
  opened: number;
  clicked: number;
  bounced: number;
  blocked: number;
  deferred: number;
  spam: number;
  unsubscribed: number;
  lastSyncedAt?: string;
  status: CampaignStatus;
  date: string;
  recipients: CampaignRecipientLog[];
}

const LEADS_STORAGE_KEY = "jervix_campaign_mock_leads_v1";
const GROUPS_STORAGE_KEY = "jervix_campaign_mock_groups_v1";
const TEMPLATES_STORAGE_KEY = "jervix_campaign_mock_templates_v1";
const HISTORY_STORAGE_KEY = "jervix_campaign_mock_history_v1";
const UNSUBSCRIBED_STORAGE_KEY = "jervix_campaign_mock_unsubscribed_v1";

export const SUGGESTED_GROUP_NAMES = [
  "Restaurant",
  "Institute",
  "College",
  "Healthcare",
  "Real Estate",
  "Retail",
  "Startup",
  "Hotel & Banquet",
] as const;

const DEFAULT_GROUPS: ContactGroup[] = [
  { id: "grp-restaurant", name: "Restaurant", description: "Restaurants, cafes & cloud kitchens" },
  { id: "grp-institute", name: "Institute", description: "Coaching & training institutes" },
  { id: "grp-college", name: "College", description: "Colleges & universities" },
  { id: "grp-healthcare", name: "Healthcare", description: "Clinics, hospitals & labs" },
];

const DEFAULT_LEADS: CampaignLeadRecipient[] = [
  {
    id: "lead-101",
    name: "Rohan Verma",
    email: "rohan@spicecourtbistro.in",
    businessName: "Spice Court Bistro",
    source: "/connect",
    groups: ["Restaurant"],
    website: "https://spicecourtbistro.in",
    phone: "+91-9811012345",
    location: "New Delhi",
    category: "Fine Dining",
    createdAt: "2026-12-12T09:15:00.000Z",
  },
  {
    id: "lead-102",
    name: "Ananya Sharma",
    email: "ananya@medbridgecare.com",
    businessName: "MedBridge Care",
    source: "Visiting Card QR",
    groups: ["Healthcare"],
    website: "https://medbridgecare.com",
    phone: "+91-9822098765",
    location: "Mumbai",
    category: "Clinic & Diagnostics",
    createdAt: "2026-12-14T11:30:00.000Z",
  },
  {
    id: "lead-103",
    name: "Vikramaditya Nair",
    email: "vikram@apexcoaching.in",
    businessName: "Apex Career Institute",
    source: "/connect",
    groups: ["Institute"],
    website: "https://apexcoaching.in",
    phone: "+91-9833045678",
    location: "Patna",
    category: "Coaching Institute",
    createdAt: "2026-12-16T15:00:00.000Z",
  },
  {
    id: "lead-104",
    name: "Priya Deshmukh",
    email: "priya@eduspark.org",
    businessName: "EduSpark College",
    source: "Homepage Offer",
    groups: ["College", "Institute"],
    website: "https://eduspark.org",
    phone: "+91-9844056789",
    location: "Pune",
    category: "Higher Education",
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
              <img src="https://mail.jervix.com/assets/logo.png" alt="Jervix Technologies" height="24" style="display:block;height:24px;width:auto;border:0;" />
            </td>
          </tr>
          <tr>
            <td style="padding:0 30px 20px;">
              <img src="https://mail.jervix.com/assets/jervix-homepage-edition.jpg" alt="Single-page homepage presentation" width="540" style="display:block;width:100%;max-width:540px;height:auto;border-radius:10px;border:1px solid #e2e8f0;" />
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
                    <img src="https://mail.jervix.com/assets/logo-white.png" alt="Jervix Technologies" height="26" style="display:block;height:26px;width:auto;border:0;" />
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
                    <img src="https://mail.jervix.com/assets/jervix-homepage-edition.jpg" alt="Bespoke single-page website architecture" width="540" style="display:block;width:100%;max-width:540px;height:auto;border:0;" />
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
  "https://mail.jervix.com/assets/vimal-official-logo.png":
    "/assets/vimal-official-logo.png",
  "https://mail.jervix.com/assets/vimal-divider-blue.png":
    "/assets/vimal-divider-blue.png",
  "https://mail.jervix.com/assets/vimal-hero-mobility.jpg":
    "/assets/vimal-hero-mobility.jpg",
  "https://mail.jervix.com/assets/vimal-prod-sidewheel.jpg":
    "/assets/vimal-prod-sidewheel.jpg",
  "https://mail.jervix.com/assets/vimal-prod-scooter-kit.jpg":
    "/assets/vimal-prod-scooter-kit.jpg",
  "https://mail.jervix.com/assets/vimal-prod-cruiser-kit.jpg":
    "/assets/vimal-prod-cruiser-kit.jpg",
  "https://mail.jervix.com/assets/vimal-icon-bike.png":
    "/assets/vimal-icon-bike.png",
  "https://mail.jervix.com/assets/vimal-trust-verified.png":
    "/assets/vimal-trust-verified.png",
  "https://mail.jervix.com/assets/vimal-trust-custom.png":
    "/assets/vimal-trust-custom.png",
  "https://mail.jervix.com/assets/vimal-trust-delivery.png":
    "/assets/vimal-trust-delivery.png",
  "https://mail.jervix.com/assets/vimal-trust-empower.png":
    "/assets/vimal-trust-empower.png",
  "https://mail.jervix.com/assets/vimal-icon-pin.png":
    "/assets/vimal-icon-pin.png",
  "https://mail.jervix.com/assets/bamboo-prod-poles.png":
    "/assets/bamboo-prod-poles.png",
  "https://mail.jervix.com/assets/bamboo-prod-plants.png":
    "/assets/bamboo-prod-plants.png",
  "https://mail.jervix.com/assets/bamboo-hero-eco.png":
    "/assets/bamboo-hero-eco.png",
  "https://mail.jervix.com/assets/bamboo-prod-bottle.png":
    "/assets/bamboo-prod-bottle.png",
  "https://mail.jervix.com/assets/bamboo-prod-tableware.png":
    "/assets/bamboo-prod-tableware.png",
  "https://mail.jervix.com/assets/bamboo-prod-toothbrush.png":
    "/assets/bamboo-prod-toothbrush.png",
  "https://mail.jervix.com/assets/bamboo-prod-desk.png":
    "/assets/bamboo-prod-desk.png",
  "https://mail.jervix.com/assets/bamboo-banner-grove.png":
    "/assets/bamboo-banner-grove.png",
  "https://mail.jervix.com/assets/bamboo-crest.png":
    "/assets/bamboo-crest.png",
  "https://mail.jervix.com/assets/bamboo-divider.png":
    "/assets/bamboo-divider.png",
  "https://mail.jervix.com/assets/bamboo-icon-eco.png":
    "/assets/bamboo-icon-eco.png",
  "https://mail.jervix.com/assets/bamboo-icon-plasticfree.png":
    "/assets/bamboo-icon-plasticfree.png",
  "https://mail.jervix.com/assets/bamboo-icon-bulk.png":
    "/assets/bamboo-icon-bulk.png",
  "https://mail.jervix.com/assets/bamboo-icon-india.png":
    "/assets/bamboo-icon-india.png",
  "https://mail.jervix.com/assets/bamboo-motif-stalk-left.png":
    "/assets/bamboo-motif-stalk-left.png",
  "https://mail.jervix.com/assets/bamboo-motif-leaf-right.png":
    "/assets/bamboo-motif-leaf-right.png",
  "https://mail.jervix.com/assets/bamboo-motif-sprout.png":
    "/assets/bamboo-motif-sprout.png",
  "https://mail.jervix.com/assets/bamboo-motif-weave.png":
    "/assets/bamboo-motif-weave.png",
  "https://mail.jervix.com/assets/bamboo-motif-drop.png":
    "/assets/bamboo-motif-drop.png",
  "https://mail.jervix.com/assets/bamboo-motif-sprig.png":
    "/assets/bamboo-motif-sprig.png",
  "https://mail.jervix.com/assets/bamboo-motif-sprig-light.png":
    "/assets/bamboo-motif-sprig-light.png",
  "https://mail.jervix.com/assets/bamboo-badge-raw.png":
    "/assets/bamboo-badge-raw.png",
  "https://mail.jervix.com/assets/bamboo-badge-products.png":
    "/assets/bamboo-badge-products.png",
  "https://mail.jervix.com/assets/bamboo-icon-leaf-sm.png":
    "/assets/bamboo-icon-leaf-sm.png",
  "https://mail.jervix.com/assets/bamboo-scatter-bg.png":
    "/assets/bamboo-scatter-bg.png",
  "https://mail.jervix.com/assets/cafe-hero-banner.jpg":
    "/assets/cafe-hero-banner.jpg",
  "https://mail.jervix.com/assets/cafe-prod-beans.jpg":
    "/assets/cafe-prod-beans.jpg",
  "https://mail.jervix.com/assets/cafe-prod-tea.jpg":
    "/assets/cafe-prod-tea.jpg",
  "https://mail.jervix.com/assets/cafe-prod-coldbrew.jpg":
    "/assets/cafe-prod-coldbrew.jpg",
  "https://mail.jervix.com/assets/cafe-prod-chai.jpg":
    "/assets/cafe-prod-chai.jpg",
  "https://mail.jervix.com/assets/cafe-prod-cocoa.jpg":
    "/assets/cafe-prod-cocoa.jpg",
  "https://mail.jervix.com/assets/cafe-prod-refresher.jpg":
    "/assets/cafe-prod-refresher.jpg",
  "https://mail.jervix.com/assets/cafe-crest.png":
    "/assets/cafe-crest.png",
  "https://mail.jervix.com/assets/cafe-divider.png":
    "/assets/cafe-divider.png",
  "https://mail.jervix.com/assets/cafe-sprig-light.png":
    "/assets/cafe-sprig-light.png",
  "https://mail.jervix.com/assets/cafe-motif-beans.png":
    "/assets/cafe-motif-beans.png",
  "https://mail.jervix.com/assets/cafe-motif-cup.png":
    "/assets/cafe-motif-cup.png",
  "https://mail.jervix.com/assets/cafe-motif-tea.png":
    "/assets/cafe-motif-tea.png",
  "https://mail.jervix.com/assets/cafe-motif-iced.png":
    "/assets/cafe-motif-iced.png",
  "https://mail.jervix.com/assets/cafe-motif-spice.png":
    "/assets/cafe-motif-spice.png",
  "https://mail.jervix.com/assets/cafe-icon-bean-sm.png":
    "/assets/cafe-icon-bean-sm.png",
  "https://mail.jervix.com/assets/cafe-badge-raw.png":
    "/assets/cafe-badge-raw.png",
  "https://mail.jervix.com/assets/cafe-badge-ready.png":
    "/assets/cafe-badge-ready.png",
  "https://mail.jervix.com/assets/cafe-trust-fresh.png":
    "/assets/cafe-trust-fresh.png",
  "https://mail.jervix.com/assets/cafe-trust-cup.png":
    "/assets/cafe-trust-cup.png",
  "https://mail.jervix.com/assets/cafe-trust-bulk.png":
    "/assets/cafe-trust-bulk.png",
  "https://mail.jervix.com/assets/cafe-trust-india.png":
    "/assets/cafe-trust-india.png",
  "https://mail.jervix.com/assets/cafe-scatter-bg.png":
    "/assets/cafe-scatter-bg.png",
  "https://mail.jervix.com/assets/bag-hero-atelier.png":
    "/assets/bag-hero-atelier.png",
  "https://mail.jervix.com/assets/bag-prod-tote.png":
    "/assets/bag-prod-tote.png",
  "https://mail.jervix.com/assets/bag-prod-crossbody.png":
    "/assets/bag-prod-crossbody.png",
  "https://mail.jervix.com/assets/bag-prod-backpack.png":
    "/assets/bag-prod-backpack.png",
  "https://mail.jervix.com/assets/bag-prod-wallet.png":
    "/assets/bag-prod-wallet.png",
  "https://mail.jervix.com/assets/bag-banner-craft.png":
    "/assets/bag-banner-craft.png",
  "https://mail.jervix.com/assets/bag-heading-crest.png":
    "/assets/bag-heading-crest.png",
  "https://mail.jervix.com/assets/bag-divider.png":
    "/assets/bag-divider.png",
  "https://mail.jervix.com/assets/bag-icon-craft.png":
    "/assets/bag-icon-craft.png",
  "https://mail.jervix.com/assets/bag-icon-leather.png":
    "/assets/bag-icon-leather.png",
  "https://mail.jervix.com/assets/bag-icon-gift.png":
    "/assets/bag-icon-gift.png",
  "https://mail.jervix.com/assets/bag-icon-warranty.png":
    "/assets/bag-icon-warranty.png",
  "https://mail.jervix.com/assets/ayur-hero-botanical.png":
    "/assets/ayur-hero-botanical.png",
  "https://mail.jervix.com/assets/ayur-prod-kumkumadi.png":
    "/assets/ayur-prod-kumkumadi.png",
  "https://mail.jervix.com/assets/ayur-prod-ashwagandha.png":
    "/assets/ayur-prod-ashwagandha.png",
  "https://mail.jervix.com/assets/ayur-prod-bhringraj.png":
    "/assets/ayur-prod-bhringraj.png",
  "https://mail.jervix.com/assets/ayur-prod-rose-mist.png":
    "/assets/ayur-prod-rose-mist.png",
  "https://mail.jervix.com/assets/ayur-banner-ritual.png":
    "/assets/ayur-banner-ritual.png",
  "https://mail.jervix.com/assets/ayur-heading-lotus.png":
    "/assets/ayur-heading-lotus.png",
  "https://mail.jervix.com/assets/ayur-divider.png":
    "/assets/ayur-divider.png",
  "https://mail.jervix.com/assets/ayur-icon-leaf.png":
    "/assets/ayur-icon-leaf.png",
  "https://mail.jervix.com/assets/ayur-icon-mortar.png":
    "/assets/ayur-icon-mortar.png",
  "https://mail.jervix.com/assets/ayur-icon-lotus.png":
    "/assets/ayur-icon-lotus.png",
  "https://mail.jervix.com/assets/ayur-icon-drop.png":
    "/assets/ayur-icon-drop.png",
  "https://mail.jervix.com/assets/fashion-hero-modern.jpg":
    "/assets/fashion-hero-modern.jpg",
  "https://mail.jervix.com/assets/fashion-prod-dress.jpg":
    "/assets/fashion-prod-dress.jpg",
  "https://mail.jervix.com/assets/fashion-prod-jacket.jpg":
    "/assets/fashion-prod-jacket.jpg",
  "https://mail.jervix.com/assets/fashion-prod-ethnic.jpg":
    "/assets/fashion-prod-ethnic.jpg",
  "https://mail.jervix.com/assets/fashion-prod-street.jpg":
    "/assets/fashion-prod-street.jpg",
  "https://mail.jervix.com/assets/fashion-banner-drop.jpg":
    "/assets/fashion-banner-drop.jpg",
  "https://mail.jervix.com/assets/fashion-icon-ship.png":
    "/assets/fashion-icon-ship.png",
  "https://mail.jervix.com/assets/fashion-icon-return.png":
    "/assets/fashion-icon-return.png",
  "https://mail.jervix.com/assets/fashion-icon-quality.png":
    "/assets/fashion-icon-quality.png",
  "https://mail.jervix.com/assets/fashion-icon-pay.png":
    "/assets/fashion-icon-pay.png",
  "https://mail.jervix.com/assets/apparel-hero-edit.jpg":
    "/assets/apparel-hero-edit.jpg",
  "https://mail.jervix.com/assets/apparel-card-kurta.jpg":
    "/assets/apparel-card-kurta.jpg",
  "https://mail.jervix.com/assets/apparel-card-shirt.jpg":
    "/assets/apparel-card-shirt.jpg",
  "https://mail.jervix.com/assets/apparel-card-coord.jpg":
    "/assets/apparel-card-coord.jpg",
  "https://mail.jervix.com/assets/apparel-card-festive.jpg":
    "/assets/apparel-card-festive.jpg",
  "https://mail.jervix.com/assets/apparel-fabric-banner.jpg":
    "/assets/apparel-fabric-banner.jpg",
  "https://mail.jervix.com/assets/apparel-icon-shipping.png":
    "/assets/apparel-icon-shipping.png",
  "https://mail.jervix.com/assets/apparel-icon-returns.png":
    "/assets/apparel-icon-returns.png",
  "https://mail.jervix.com/assets/apparel-icon-craft.png":
    "/assets/apparel-icon-craft.png",
  "https://mail.jervix.com/assets/apparel-icon-secure.png":
    "/assets/apparel-icon-secure.png",
  "https://mail.jervix.com/assets/apparel-divider.png":
    "/assets/apparel-divider.png",
  "https://mail.jervix.com/assets/jm-sample-fashion.jpg":
    "/assets/jm-sample-fashion.jpg",
  "https://mail.jervix.com/assets/jm-sample-grocery.jpg":
    "/assets/jm-sample-grocery.jpg",
  "https://mail.jervix.com/assets/jm-sample-cafe.jpg":
    "/assets/jm-sample-cafe.jpg",
  "https://mail.jervix.com/assets/jervixmail-promo-hero.jpg":
    "/assets/jervixmail-promo-hero.jpg",
  "https://mail.jervix.com/assets/jervixMail-logo.png":
    "/assets/jervixMail-logo.png",
  "https://mail.jervix.com/assets/coach-sample-teaching.jpg":
    "/assets/coach-sample-teaching.jpg",
  "https://mail.jervix.com/assets/coach-sample-test-series.jpg":
    "/assets/coach-sample-test-series.jpg",
  "https://mail.jervix.com/assets/edu-motif-left.png":
    "/assets/edu-motif-left.png",
  "https://mail.jervix.com/assets/edu-motif-right.png":
    "/assets/edu-motif-right.png",
  "https://mail.jervix.com/assets/edu-divider.png":
    "/assets/edu-divider.png",
  "https://mail.jervix.com/assets/edu-icon-book.png":
    "/assets/edu-icon-book.png",
  "https://mail.jervix.com/assets/edu-icon-cap.png":
    "/assets/edu-icon-cap.png",
  "https://mail.jervix.com/assets/edu-icon-quiz.png":
    "/assets/edu-icon-quiz.png",
  "https://mail.jervix.com/assets/edu-icon-bulb.png":
    "/assets/edu-icon-bulb.png",
  "https://mail.jervix.com/assets/coach-icon-admission.png":
    "/assets/coach-icon-admission.png",
  "https://mail.jervix.com/assets/coach-icon-test.png":
    "/assets/coach-icon-test.png",
  "https://mail.jervix.com/assets/coach-icon-batch.png":
    "/assets/coach-icon-batch.png",
  "https://mail.jervix.com/assets/coach-icon-inbox.png":
    "/assets/coach-icon-inbox.png",
  "https://mail.jervix.com/assets/coach-divider.png":
    "/assets/coach-divider.png",
  "https://mail.jervix.com/assets/jervix-legal-advisory-hero.jpg":
    "/assets/jervix-legal-advisory-hero.jpg",
  "https://mail.jervix.com/assets/legal-icon-scales.png":
    "/assets/legal-icon-scales.png",
  "https://mail.jervix.com/assets/legal-icon-scales-light.png":
    "/assets/legal-icon-scales-light.png",
  "https://mail.jervix.com/assets/legal-icon-gavel.png":
    "/assets/legal-icon-gavel.png",
  "https://mail.jervix.com/assets/legal-icon-pillar.png":
    "/assets/legal-icon-pillar.png",
  "https://mail.jervix.com/assets/legal-icon-ledger.png":
    "/assets/legal-icon-ledger.png",
  "https://mail.jervix.com/assets/legal-icon-shield.png":
    "/assets/legal-icon-shield.png",
  "https://mail.jervix.com/assets/legal-icon-crm.png":
    "/assets/legal-icon-crm.png",
  "https://mail.jervix.com/assets/legal-motif-left.png":
    "/assets/legal-motif-left.png",
  "https://mail.jervix.com/assets/legal-motif-right.png":
    "/assets/legal-motif-right.png",
  "https://mail.jervix.com/assets/legal-divider.png":
    "/assets/legal-divider.png",
  "https://mail.jervix.com/assets/jervix-salon-global-hero.jpg":
    "/assets/jervix-salon-global-hero.jpg",
  "https://mail.jervix.com/assets/salon2-icon-moustache.png":
    "/assets/salon2-icon-moustache.png",
  "https://mail.jervix.com/assets/salon2-icon-blossom.png":
    "/assets/salon2-icon-blossom.png",
  "https://mail.jervix.com/assets/salon2-icon-petal.png":
    "/assets/salon2-icon-petal.png",
  "https://mail.jervix.com/assets/salon2-motif-left.png":
    "/assets/salon2-motif-left.png",
  "https://mail.jervix.com/assets/salon2-motif-right.png":
    "/assets/salon2-motif-right.png",
  "https://mail.jervix.com/assets/salon2-divider.png":
    "/assets/salon2-divider.png",
  "https://mail.jervix.com/assets/salon2-watermark-bg.jpg":
    "/assets/salon2-watermark-bg.jpg",
  "https://mail.jervix.com/assets/jervix-bihar-salon-hero.jpg":
    "/assets/jervix-bihar-salon-hero.jpg",
  "https://mail.jervix.com/assets/salon-icon-moustache.png":
    "/assets/salon-icon-moustache.png",
  "https://mail.jervix.com/assets/salon-icon-rose.png":
    "/assets/salon-icon-rose.png",
  "https://mail.jervix.com/assets/salon-icon-petal.png":
    "/assets/salon-icon-petal.png",
  "https://mail.jervix.com/assets/salon-motif-left.png":
    "/assets/salon-motif-left.png",
  "https://mail.jervix.com/assets/salon-motif-right.png":
    "/assets/salon-motif-right.png",
  "https://mail.jervix.com/assets/salon-divider.png":
    "/assets/salon-divider.png",
  "https://mail.jervix.com/assets/salon-watermark-bg.jpg":
    "/assets/salon-watermark-bg.jpg",
  "https://mail.jervix.com/assets/jervix-bihar-clinic-hero.jpg":
    "/assets/jervix-bihar-clinic-hero.jpg",
  "https://mail.jervix.com/assets/jervix-ai-blockchain-hero.jpg":
    "/assets/jervix-ai-blockchain-hero.jpg",
  "https://mail.jervix.com/assets/jervix-real-estate-hero.jpg":
    "/assets/jervix-real-estate-hero.jpg",
  "https://mail.jervix.com/assets/jervix-patna-coaching-hero.jpg":
    "/assets/jervix-patna-coaching-hero.jpg",
  "https://mail.jervix.com/assets/jervix-customer-spotlight-hero.jpg":
    "/assets/jervix-customer-spotlight-hero.jpg",
  "https://mail.jervix.com/assets/jervix-homepage-edition.jpg":
    "/assets/jervix-homepage-edition.jpg",
  "https://mail.jervix.com/assets/logo-white.png": "/assets/logo-white.png",
  "https://mail.jervix.com/assets/logo.png": "/assets/logo.png",
  "https://www.jervix.com/assets/jervix-bihar-clinic-hero.jpg":
    "/assets/jervix-bihar-clinic-hero.jpg",
  "https://www.jervix.com/assets/jervix-ai-blockchain-hero.jpg":
    "/assets/jervix-ai-blockchain-hero.jpg",
  "https://www.jervix.com/assets/jervix-real-estate-hero.jpg":
    "/assets/jervix-real-estate-hero.jpg",
  "https://www.jervix.com/assets/jervix-patna-coaching-hero.jpg":
    "/assets/jervix-patna-coaching-hero.jpg",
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
  const unsubscribeOrigin = "https://mail.jervix.com";
  const previewEmail = encodeURIComponent(sample.email || "rohan@finscalelabs.in");

  let rendered = raw
    .replace(/\{\{\s*name\s*\}\}/gi, sample.name || "Rohan Verma")
    .replace(/\{\{\s*business_name\s*\}\}/gi, sample.businessName || "FinScale Labs")
    .replace(/\{\{\s*unsubscribe_url\s*\}\}/gi, `${unsubscribeOrigin}/unsubscribe?email=${previewEmail}`);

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

function normalizeGroupNames(raw: unknown): string[] {
  const result: string[] = [];
  const pushClean = (val: unknown) => {
    if (typeof val !== "string") return;
    val
      .split(/[,;|]/)
      .map((part) => part.trim())
      .filter(Boolean)
      .forEach((name) => {
        if (!result.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
          result.push(name);
        }
      });
  };

  if (Array.isArray(raw)) {
    raw.forEach((item) => {
      if (typeof item === "string") {
        pushClean(item);
      } else if (item && typeof item === "object" && "name" in item) {
        pushClean((item as Record<string, unknown>).name);
      }
    });
  } else if (typeof raw === "string") {
    pushClean(raw);
  }

  return result;
}

function readLocalLeadGroupsMap(): Record<string, string[]> {
  return readLocal<Record<string, string[]>>("jervix_campaign_lead_groups_map_v1", {});
}

function writeLocalLeadGroupsMap(map: Record<string, string[]>) {
  writeLocal("jervix_campaign_lead_groups_map_v1", map);
}

interface LeadMetaFields {
  website?: string;
  phone?: string;
  location?: string;
  category?: string;
}

function readLocalLeadMetaMap(): Record<string, LeadMetaFields> {
  return readLocal<Record<string, LeadMetaFields>>("jervix_campaign_lead_meta_map_v1", {});
}

function writeLocalLeadMetaMap(map: Record<string, LeadMetaFields>) {
  writeLocal("jervix_campaign_lead_meta_map_v1", map);
}

function normalizeLead(raw: unknown, idx: number): CampaignLeadRecipient | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const email = pickString(obj, ["email"]).toLowerCase();
  if (!email) return null;

  const rawStatus = pickString(obj, ["status"], "").toLowerCase();
  const rawEmailStatus = pickString(obj, ["emailStatus", "deliveryStatus"], "").toLowerCase();
  const isUnsubscribed =
    Boolean(obj.unsubscribed) ||
    Boolean(obj.isUnsubscribed) ||
    rawStatus === "unsubscribed";
  const isBounced =
    Boolean(obj.bounced) ||
    Boolean(obj.isBounced) ||
    rawStatus === "bounced" ||
    rawStatus === "blocked" ||
    rawStatus === "invalid" ||
    rawEmailStatus === "bounced" ||
    rawEmailStatus === "blocked" ||
    rawEmailStatus === "failed" ||
    rawEmailStatus === "invalid";

  const apiGroups = normalizeGroupNames(
    obj.groups ?? obj.group ?? obj.groupName ?? obj.tags
  );
  const localGroups = readLocalLeadGroupsMap()[email] || [];
  const mergedGroups = normalizeGroupNames([...apiGroups, ...localGroups]);

  const localMeta = readLocalLeadMetaMap()[email] || {};
  const website = pickString(obj, ["website", "websiteUrl", "url"], localMeta.website || "") || undefined;
  const phone = pickString(obj, ["phone", "mobile", "phoneNumber", "whatsapp"], localMeta.phone || "") || undefined;
  const location = pickString(obj, ["location", "city", "address"], localMeta.location || "") || undefined;
  const category = pickString(obj, ["category", "businessCategory", "industry"], localMeta.category || "") || undefined;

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
    groups: mergedGroups,
    website,
    phone,
    location,
    category,
    createdAt: pickString(obj, ["createdAt", "updatedAt"], ""),
    unsubscribed: isUnsubscribed,
    unsubscribedAt:
      pickString(obj, ["unsubscribedAt", "optOutAt", "leftAt"], "") || undefined,
    unsubscribeReason: isUnsubscribed
      ? pickString(
          obj,
          [
            "unsubscribeReason",
            "unsubscribedReason",
            "leaveReason",
            "optOutReason",
            "reason",
          ],
          ""
        ) || undefined
      : undefined,
    unsubscribeSource: isUnsubscribed
      ? pickString(
          obj,
          ["unsubscribeSource", "unsubscribedVia", "optOutSource"],
          ""
        ) || undefined
      : undefined,
    unsubscribeCampaignId: isUnsubscribed
      ? pickString(
          obj,
          ["unsubscribeCampaignId", "unsubscribedCampaignId", "lastCampaignId"],
          ""
        ) || undefined
      : undefined,
    bounced: isBounced || undefined,
    bouncedAt: pickString(obj, ["bouncedAt"], "") || undefined,
    bounceReason: pickString(obj, ["bounceReason", "lastBounceReason"], "") || undefined,
    bounceStatus: isBounced ? pickString(obj, ["bounceStatus"], "Bounced") : undefined,
    isRoleAddress: Boolean(obj.isRoleAddress),
  };
}

function normalizeGroup(raw: unknown, idx: number): ContactGroup | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = pickString(obj, ["name", "title", "label"]);
  if (!name) return null;

  return {
    id: pickString(obj, ["_id", "id"], `grp-${idx}-${name.toLowerCase().replace(/\s+/g, "-")}`),
    name,
    description: pickString(obj, ["description"], "") || undefined,
    createdAt: pickString(obj, ["createdAt", "updatedAt"], "") || undefined,
  };
}

function normalizeAssignedUsers(raw: unknown): {
  assignedTo: string[];
  assignedUsers: AssignedTemplateUser[];
} {
  const assignedTo: string[] = [];
  const assignedUsers: AssignedTemplateUser[] = [];
  const seen = new Set<string>();

  if (!Array.isArray(raw)) {
    return { assignedTo, assignedUsers };
  }

  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      const id = item.trim();
      if (!seen.has(id)) {
        seen.add(id);
        assignedTo.push(id);
      }
      continue;
    }
    if (item && typeof item === "object" && !Array.isArray(item)) {
      const u = item as Record<string, unknown>;
      const id = pickString(u, ["_id", "id"]);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      assignedTo.push(id);
      assignedUsers.push({
        id,
        name: pickString(u, ["name"]) || undefined,
        email: pickString(u, ["email"]) || undefined,
        companyName: pickString(u, ["companyName", "company"]) || undefined,
      });
    }
  }

  return { assignedTo, assignedUsers };
}

function normalizeTemplate(raw: unknown, idx: number): EmailTemplate | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = pickString(obj, ["name"]);
  if (!name) return null;

  const fromAssignedTo = normalizeAssignedUsers(obj.assignedTo);
  const fromAssignedUsers = normalizeAssignedUsers(obj.assignedUsers);
  const assignedTo =
    fromAssignedTo.assignedTo.length > 0
      ? fromAssignedTo.assignedTo
      : fromAssignedUsers.assignedTo;
  const assignedUsers =
    fromAssignedUsers.assignedUsers.length > 0
      ? fromAssignedUsers.assignedUsers
      : fromAssignedTo.assignedUsers;

  const createdByRaw = obj.createdBy;
  const createdBy =
    typeof createdByRaw === "string"
      ? createdByRaw
      : createdByRaw && typeof createdByRaw === "object" && !Array.isArray(createdByRaw)
        ? pickString(createdByRaw as Record<string, unknown>, ["_id", "id"]) || undefined
        : undefined;

  return {
    id: pickString(obj, ["_id", "id"], `tpl-${idx}`),
    name,
    subject: pickString(obj, ["subject"]),
    htmlContent: typeof obj.htmlContent === "string" ? obj.htmlContent : "",
    updatedAt: pickString(obj, ["updatedAt", "createdAt"], new Date().toISOString()),
    isDefault: Boolean(obj.isDefault),
    assignedTo,
    assignedUsers,
    assignToAll: Boolean(obj.assignToAll),
    createdBy,
  };
}

const VALID_RECIPIENT_STATUSES = new Set<CampaignRecipientStatus>([
  "Queued",
  "Skipped",
  "Sent",
  "Deferred",
  "Delivered",
  "Opened",
  "Clicked",
  "Bounced",
  "Blocked",
  "Failed",
  "Spam",
  "Unsubscribed",
]);

function normalizeRecipientLog(raw: unknown): CampaignRecipientLog | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const email = pickString(obj, ["email"]);
  if (!email) return null;

  const rawStatus = pickString(obj, ["status"], "Sent") as CampaignRecipientStatus;
  const status: CampaignRecipientStatus = VALID_RECIPIENT_STATUSES.has(rawStatus)
    ? rawStatus
    : "Sent";

  return {
    name: pickString(obj, ["name"], "Recipient"),
    email,
    businessName: pickString(obj, ["businessName", "business_name"], "—"),
    status,
    detail: pickString(
      obj,
      ["detail", "error", "message"],
      status === "Sent" ? "Accepted by relay" : status
    ),
    messageId: pickString(obj, ["messageId"], "") || undefined,
    brevoEvent: pickString(obj, ["brevoEvent"], "") || undefined,
    lastEventAt: pickString(obj, ["lastEventAt"], "") || undefined,
    deliveredAt: pickString(obj, ["deliveredAt"], "") || undefined,
    openedAt: pickString(obj, ["openedAt"], "") || undefined,
    clickedAt: pickString(obj, ["clickedAt"], "") || undefined,
    bouncedAt: pickString(obj, ["bouncedAt"], "") || undefined,
    unsubscribeReason:
      pickString(
        obj,
        ["unsubscribeReason", "unsubscribedReason", "leaveReason", "reason"],
        ""
      ) || undefined,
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
    skipped: Number(obj.skipped ?? 0),
    delivered: Number(obj.delivered ?? 0),
    opened: Number(obj.opened ?? 0),
    clicked: Number(obj.clicked ?? 0),
    bounced: Number(obj.bounced ?? 0),
    blocked: Number(obj.blocked ?? 0),
    deferred: Number(obj.deferred ?? 0),
    spam: Number(obj.spam ?? 0),
    unsubscribed: Number(obj.unsubscribed ?? 0),
    lastSyncedAt: pickString(obj, ["lastSyncedAt"], "") || undefined,
    status,
    date: pickString(
      obj,
      ["date", "sentAt", "createdAt", "updatedAt"],
      new Date().toISOString()
    ),
    recipients,
  };
}

class CampaignApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "CampaignApiError";
    this.status = status;
    this.code = code;
  }
}

export function isDailyLimitExceededError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { status?: unknown; code?: unknown };
  return rec.status === 429 || rec.code === "DAILY_LIMIT_EXCEEDED";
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
  let lastStatus = 404;

  for (const prefix of orderedPrefixes) {
    try {
      const res = await apiRequest(`${prefix}${suffix}`, init, options);
      if (res.ok) {
        cachedPrefix = prefix;
        return res.data;
      }

      if (res.status === 404 || res.status === 405) {
        lastError = res.errorMessage || `Endpoint ${prefix}${suffix} returned ${res.status}.`;
        lastStatus = res.status;
        continue;
      }

      const errCode =
        typeof res.data.code === "string" ? res.data.code : undefined;
      throw new CampaignApiError(
        res.errorMessage || "Campaign request failed.",
        res.status,
        errCode
      );
    } catch (err) {
      if (isSubscriptionRequiredError(err)) {
        throw err;
      }
      throw err;
    }
  }

  throw new CampaignApiError(lastError, lastStatus);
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
    const unsubscribedMap = readLocal<
      Record<string, string | { at: string; reason?: string; campaignId?: string }>
    >(UNSUBSCRIBED_STORAGE_KEY, {});
    return base.map((lead) => {
      const entry = unsubscribedMap[lead.email.toLowerCase()];
      if (!entry) return lead;
      if (typeof entry === "string") {
        return { ...lead, unsubscribed: true, unsubscribedAt: entry };
      }
      return {
        ...lead,
        unsubscribed: true,
        unsubscribedAt: entry.at,
        unsubscribeReason: entry.reason || lead.unsubscribeReason,
        unsubscribeCampaignId: entry.campaignId || lead.unsubscribeCampaignId,
        unsubscribeSource: entry.reason ? "Unsubscribe Form" : lead.unsubscribeSource,
      };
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
    const unsubscribedMap = readLocal<
      Record<string, string | { at: string; reason?: string; campaignId?: string }>
    >(UNSUBSCRIBED_STORAGE_KEY, {});
    const timestamp = new Date().toISOString();
    unsubscribedMap[email] = {
      at: timestamp,
      reason: payload.reason?.trim() || undefined,
      campaignId: payload.campaignId || undefined,
    };
    writeLocal(UNSUBSCRIBED_STORAGE_KEY, unsubscribedMap);

    const leads = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    writeLocal(
      LEADS_STORAGE_KEY,
      leads.map((lead) =>
        lead.email.toLowerCase() === email
          ? {
              ...lead,
              unsubscribed: true,
              unsubscribedAt: timestamp,
              unsubscribeReason: payload.reason?.trim() || undefined,
              unsubscribeCampaignId: payload.campaignId || undefined,
              unsubscribeSource: payload.reason?.trim() ? "Unsubscribe Form" : "Unsubscribed",
            }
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

/* ---------- Contact Groups API ---------- */

export async function getGroups(): Promise<ContactGroup[]> {
  if (USE_MOCK) {
    await waitMock(140);
    const stored = readLocal<ContactGroup[] | null>(GROUPS_STORAGE_KEY, null);
    if (!stored) {
      writeLocal(GROUPS_STORAGE_KEY, DEFAULT_GROUPS);
      return [...DEFAULT_GROUPS];
    }
    return stored;
  }

  try {
    const data = await requestWithPrefixFallback("/groups", { method: "GET" });
    const list = extractArray(data, ["data", "groups", "items"]);
    const normalized = list
      .map(normalizeGroup)
      .filter((item): item is ContactGroup => item !== null);
    writeLocal(GROUPS_STORAGE_KEY, normalized);
    return normalized;
  } catch {
    // Fallback cleanly when backend hasn't added /groups route yet
    return readLocal<ContactGroup[]>(GROUPS_STORAGE_KEY, []);
  }
}

export async function createGroup(payload: {
  name: string;
  description?: string;
}): Promise<ContactGroup> {
  const name = payload.name.trim();
  if (!name) {
    throw new Error("Group name is required.");
  }

  const localList = readLocal<ContactGroup[]>(GROUPS_STORAGE_KEY, USE_MOCK ? DEFAULT_GROUPS : []);
  if (localList.some((g) => g.name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`Group "${name}" already exists.`);
  }

  if (USE_MOCK) {
    await waitMock(160);
    const created: ContactGroup = {
      id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      description: payload.description?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    writeLocal(GROUPS_STORAGE_KEY, [...localList, created]);
    return created;
  }

  try {
    const data = await requestWithPrefixFallback("/groups", {
      method: "POST",
      body: JSON.stringify({
        name,
        description: payload.description?.trim() || undefined,
      }),
    });
    const normalized = normalizeGroup(extractObject(data), 0);
    const saved = normalized || {
      id: `grp-${Date.now()}`,
      name,
      description: payload.description?.trim() || undefined,
      createdAt: new Date().toISOString(),
    };
    writeLocal(GROUPS_STORAGE_KEY, [...localList, saved]);
    return saved;
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.includes("404") || message.includes("405")) {
      const localCreated: ContactGroup = {
        id: `grp-local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        description: payload.description?.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      writeLocal(GROUPS_STORAGE_KEY, [...localList, localCreated]);
      return localCreated;
    }
    throw err;
  }
}

export async function deleteGroup(group: ContactGroup): Promise<void> {
  const localList = readLocal<ContactGroup[]>(GROUPS_STORAGE_KEY, []);
  const nextList = localList.filter((item) => item.id !== group.id);

  if (USE_MOCK) {
    await waitMock(140);
    writeLocal(GROUPS_STORAGE_KEY, nextList);
    const leads = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    writeLocal(
      LEADS_STORAGE_KEY,
      leads.map((l) => ({
        ...l,
        groups: (l.groups || []).filter(
          (g) => g.toLowerCase() !== group.name.toLowerCase()
        ),
      }))
    );
    return;
  }

  if (!group.id.startsWith("grp-local-")) {
    await requestWithPrefixFallback(`/groups/${encodeURIComponent(group.id)}`, {
      method: "DELETE",
    }).catch(() => null);
  }
  writeLocal(GROUPS_STORAGE_KEY, nextList);
  const map = readLocalLeadGroupsMap();
  const nextMap: Record<string, string[]> = {};
  for (const [email, names] of Object.entries(map)) {
    nextMap[email] = names.filter((n) => n.toLowerCase() !== group.name.toLowerCase());
  }
  writeLocalLeadGroupsMap(nextMap);
}

export async function updateLeadGroups(
  lead: CampaignLeadRecipient,
  groups: string[]
): Promise<CampaignLeadRecipient> {
  const cleanGroups = normalizeGroupNames(groups);

  if (USE_MOCK) {
    await waitMock(160);
    const existing = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    const updatedLead: CampaignLeadRecipient = { ...lead, groups: cleanGroups };
    writeLocal(
      LEADS_STORAGE_KEY,
      existing.map((item) => (item.id === lead.id ? updatedLead : item))
    );
    return updatedLead;
  }

  const map = readLocalLeadGroupsMap();
  map[lead.email.toLowerCase()] = cleanGroups;
  writeLocalLeadGroupsMap(map);

  try {
    const data = await requestWithPrefixFallback(`/leads/${encodeURIComponent(lead.id)}`, {
      method: "PUT",
      body: JSON.stringify({
        groups: cleanGroups,
        group: cleanGroups[0] || "",
      }),
    });
    const normalized = normalizeLead(extractObject(data), 0);
    if (normalized) {
      return { ...normalized, groups: cleanGroups };
    }
  } catch {
    // Keep local mapping when backend doesn't yet expose PUT /leads/:id
  }

  return { ...lead, groups: cleanGroups };
}

export async function updateLead(
  lead: CampaignLeadRecipient,
  updates: UpdateLeadPayload
): Promise<CampaignLeadRecipient> {
  const cleanGroups =
    updates.groups !== undefined ? normalizeGroupNames(updates.groups) : lead.groups || [];
  const nextLead: CampaignLeadRecipient = {
    ...lead,
    name: updates.name !== undefined ? updates.name.trim() || lead.name : lead.name,
    businessName:
      updates.businessName !== undefined
        ? updates.businessName.trim() || "—"
        : lead.businessName,
    source: updates.source !== undefined ? updates.source.trim() || lead.source : lead.source,
    groups: cleanGroups,
    website:
      updates.website !== undefined ? updates.website.trim() || undefined : lead.website,
    phone: updates.phone !== undefined ? updates.phone.trim() || undefined : lead.phone,
    location:
      updates.location !== undefined ? updates.location.trim() || undefined : lead.location,
    category:
      updates.category !== undefined ? updates.category.trim() || undefined : lead.category,
  };

  if (USE_MOCK) {
    await waitMock(160);
    const existing = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    writeLocal(
      LEADS_STORAGE_KEY,
      existing.map((item) => (item.id === lead.id ? nextLead : item))
    );
    return nextLead;
  }

  const groupMap = readLocalLeadGroupsMap();
  groupMap[lead.email.toLowerCase()] = cleanGroups;
  writeLocalLeadGroupsMap(groupMap);

  const metaMap = readLocalLeadMetaMap();
  metaMap[lead.email.toLowerCase()] = {
    website: nextLead.website,
    phone: nextLead.phone,
    location: nextLead.location,
    category: nextLead.category,
  };
  writeLocalLeadMetaMap(metaMap);

  try {
    const data = await requestWithPrefixFallback(`/leads/${encodeURIComponent(lead.id)}`, {
      method: "PUT",
      body: JSON.stringify({
        name: nextLead.name,
        businessName: nextLead.businessName,
        source: nextLead.source,
        groups: cleanGroups,
        group: cleanGroups[0] || "",
        website: nextLead.website || "",
        phone: nextLead.phone || "",
        location: nextLead.location || "",
        category: nextLead.category || "",
      }),
    });
    const normalized = normalizeLead(extractObject(data), 0);
    if (normalized) {
      return {
        ...normalized,
        groups: cleanGroups,
        website: normalized.website ?? nextLead.website,
        phone: normalized.phone ?? nextLead.phone,
        location: normalized.location ?? nextLead.location,
        category: normalized.category ?? nextLead.category,
      };
    }
  } catch {
    // Keep local metadata mapping if backend hasn't exposed PUT /leads/:id yet
  }

  return nextLead;
}

export async function createLead(
  payload: CreateLeadPayload
): Promise<CampaignLeadRecipient> {
  const cleanGroups = normalizeGroupNames(payload.groups || []);
  const website = payload.website?.trim() || undefined;
  const phone = payload.phone?.trim() || undefined;
  const location = payload.location?.trim() || undefined;
  const category = payload.category?.trim() || undefined;

  const cleaned = {
    name: payload.name.trim(),
    email: payload.email.trim().toLowerCase(),
    businessName: payload.businessName.trim() || "—",
    source: payload.source?.trim() || "Manual Entry",
    groups: cleanGroups,
    group: cleanGroups[0] || "",
    website: website || "",
    phone: phone || "",
    location: location || "",
    category: category || "",
  };

  if (USE_MOCK) {
    await waitMock(220);
    const existing = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    if (existing.some((l) => l.email === cleaned.email)) {
      throw new Error(`A contact with email "${cleaned.email}" already exists.`);
    }
    const created: CampaignLeadRecipient = {
      id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleaned.name,
      email: cleaned.email,
      businessName: cleaned.businessName,
      source: cleaned.source,
      groups: cleanGroups,
      website,
      phone,
      location,
      category,
      createdAt: new Date().toISOString(),
    };
    writeLocal(LEADS_STORAGE_KEY, [created, ...existing]);
    return created;
  }

  const data = await requestWithPrefixFallback("/leads", {
    method: "POST",
    body: JSON.stringify(cleaned),
  });
  if (cleanGroups.length > 0) {
    const map = readLocalLeadGroupsMap();
    map[cleaned.email] = cleanGroups;
    writeLocalLeadGroupsMap(map);
  }
  if (website || phone || location || category) {
    const metaMap = readLocalLeadMetaMap();
    metaMap[cleaned.email] = { website, phone, location, category };
    writeLocalLeadMetaMap(metaMap);
  }
  const normalized = normalizeLead(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Server returned an unexpected contact format.");
  }
  return {
    ...normalized,
    groups: normalizeGroupNames([...(normalized.groups || []), ...cleanGroups]),
    website: normalized.website ?? website,
    phone: normalized.phone ?? phone,
    location: normalized.location ?? location,
    category: normalized.category ?? category,
  };
}

const ROLE_LOCAL_PREFIXES = new Set([
  "info", "sales", "care", "support", "admin", "administrator", "contact",
  "hello", "hi", "team", "help", "helpdesk", "billing", "accounts", "hr",
  "careers", "jobs", "marketing", "press", "media", "noreply", "no-reply",
  "donotreply", "office", "enquiries", "enquiry", "inquiries", "inquiry",
  "customercare", "customerservice", "feedback", "orders", "service", "services",
]);

function isLocalRoleEmail(email: string): boolean {
  const local = email.split("@")[0]?.toLowerCase() || "";
  return ROLE_LOCAL_PREFIXES.has(local);
}

export async function importLeads(
  leads: CreateLeadPayload[]
): Promise<ImportLeadsResponse> {
  const trimmedLeads = leads.slice(0, 2000).map((item) => {
    const cleanGroups = normalizeGroupNames(item.groups || []);
    return {
      name: item.name.trim(),
      email: item.email.trim().toLowerCase(),
      businessName: item.businessName?.trim() || "—",
      source: item.source?.trim() || "CSV Import",
      groups: cleanGroups,
      group: cleanGroups[0] || "",
      website: item.website?.trim() || "",
      phone: item.phone?.trim() || "",
      location: item.location?.trim() || "",
      category: item.category?.trim() || "",
    };
  });

  if (USE_MOCK) {
    await waitMock(350);
    const existing = readLocal<CampaignLeadRecipient[]>(LEADS_STORAGE_KEY, DEFAULT_LEADS);
    const existingEmails = new Set(existing.map((l) => l.email.toLowerCase()));
    const seen = new Set<string>();
    const imported: CampaignLeadRecipient[] = [];
    const rejected: RejectedLeadEntry[] = [];

    for (const row of trimmedLeads) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(row.email)) {
        rejected.push({ email: row.email, reason: "invalid_syntax", detail: "Invalid email format" });
        continue;
      }
      if (seen.has(row.email)) {
        rejected.push({ email: row.email, reason: "duplicate_in_file", detail: "Duplicate email in upload" });
        continue;
      }
      seen.add(row.email);
      if (existingEmails.has(row.email)) {
        rejected.push({ email: row.email, reason: "already_exists", detail: "Email already exists in contacts" });
        continue;
      }
      existingEmails.add(row.email);
      imported.push({
        id: `lead-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        name: row.name,
        email: row.email,
        businessName: row.businessName,
        source: row.source,
        groups: row.groups,
        website: row.website || undefined,
        phone: row.phone || undefined,
        location: row.location || undefined,
        category: row.category || undefined,
        isRoleAddress: isLocalRoleEmail(row.email),
        createdAt: new Date().toISOString(),
      });
    }

    if (imported.length > 0) {
      writeLocal(LEADS_STORAGE_KEY, [...imported, ...existing]);
    }

    return {
      success: true,
      totalReceived: trimmedLeads.length,
      importedCount: imported.length,
      rejectedCount: rejected.length,
      rejectedPreview: rejected.slice(0, 200),
      rejectedTruncated: rejected.length > 200,
      data: imported,
    };
  }

  try {
    const res = await requestWithPrefixFallback("/leads/import", {
      method: "POST",
      body: JSON.stringify({ leads: trimmedLeads }),
    });

    const rawData = extractArray(res, ["data", "leads", "imported"]);
    const normalized = rawData
      .map(normalizeLead)
      .filter((item): item is CampaignLeadRecipient => item !== null);

    // Sync local group & meta maps for imported leads
    const groupMap = readLocalLeadGroupsMap();
    const metaMap = readLocalLeadMetaMap();
    let touchedGroups = false;
    let touchedMeta = false;
    const payloadByEmail = new Map(trimmedLeads.map((l) => [l.email, l]));
    for (const lead of normalized) {
      const orig = payloadByEmail.get(lead.email);
      if (orig?.groups && orig.groups.length > 0) {
        groupMap[lead.email] = normalizeGroupNames([...(lead.groups || []), ...orig.groups]);
        touchedGroups = true;
      }
      if (orig && (orig.website || orig.phone || orig.location || orig.category)) {
        metaMap[lead.email] = {
          website: orig.website || undefined,
          phone: orig.phone || undefined,
          location: orig.location || undefined,
          category: orig.category || undefined,
        };
        touchedMeta = true;
      }
    }
    if (touchedGroups) writeLocalLeadGroupsMap(groupMap);
    if (touchedMeta) writeLocalLeadMetaMap(metaMap);

    const rawRejected = Array.isArray(res.rejectedPreview) ? res.rejectedPreview : [];
    const rejectedPreview: RejectedLeadEntry[] = rawRejected
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
      .map((item) => ({
        email: pickString(item, ["email"], "—"),
        reason: pickString(item, ["reason"], "invalid_syntax"),
        dnsCode: pickString(item, ["dnsCode"], "") || undefined,
        detail: pickString(item, ["detail"], "Skipped during validation"),
      }));

    return {
      success: Boolean(res.success ?? true),
      totalReceived:
        typeof res.totalReceived === "number" ? res.totalReceived : trimmedLeads.length,
      importedCount:
        typeof res.importedCount === "number" ? res.importedCount : normalized.length,
      rejectedCount:
        typeof res.rejectedCount === "number" ? res.rejectedCount : rejectedPreview.length,
      rejectedPreview,
      rejectedTruncated: Boolean(res.rejectedTruncated),
      data: normalized,
    };
  } catch (err) {
    // Graceful fallback to sequential createLead only for old backends lacking /leads/import
    if (err instanceof CampaignApiError && (err.status === 404 || err.status === 405)) {
      const imported: CampaignLeadRecipient[] = [];
      const rejected: RejectedLeadEntry[] = [];
      for (const row of trimmedLeads) {
        try {
          const created = await createLead(row);
          imported.push(created);
        } catch (rowErr) {
          const msg = rowErr instanceof Error ? rowErr.message : "Could not import contact";
          const lower = msg.toLowerCase();
          const reason: LeadRejectionReason = lower.includes("already") || lower.includes("duplicate")
            ? "already_exists"
            : lower.includes("disposable")
              ? "disposable_domain"
              : lower.includes("mx")
                ? "no_mx_record"
                : "invalid_syntax";
          rejected.push({ email: row.email, reason, detail: msg });
        }
      }
      return {
        success: true,
        totalReceived: trimmedLeads.length,
        importedCount: imported.length,
        rejectedCount: rejected.length,
        rejectedPreview: rejected.slice(0, 200),
        rejectedTruncated: rejected.length > 200,
        data: imported,
      };
    }
    throw err;
  }
}

export async function validateEmails(
  emails: string[]
): Promise<ValidateEmailsResponse> {
  const uniqueEmails = Array.from(
    new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean))
  ).slice(0, 1000);

  if (USE_MOCK) {
    await waitMock(280);
    const valid: string[] = [];
    const invalid: ValidateEmailsResponse["invalid"] = [];
    const roleAddresses: string[] = [];
    for (const email of uniqueEmails) {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        invalid.push({ email, code: "invalid_syntax", reason: "Invalid email syntax" });
      } else {
        valid.push(email);
        if (isLocalRoleEmail(email)) roleAddresses.push(email);
      }
    }
    return {
      success: true,
      summary: {
        total: uniqueEmails.length,
        valid: valid.length,
        invalidSyntax: invalid.length,
        noMx: 0,
      },
      disposableCount: 0,
      roleAddresses,
      valid,
      invalid,
    };
  }

  const res = await requestWithPrefixFallback("/validate-emails", {
    method: "POST",
    body: JSON.stringify({ emails: uniqueEmails }),
  });

  const rawSummary =
    res.summary && typeof res.summary === "object"
      ? (res.summary as Record<string, unknown>)
      : {};
  const valid = Array.isArray(res.valid)
    ? res.valid.filter((x): x is string => typeof x === "string")
    : [];
  const roleAddresses = Array.isArray(res.roleAddresses)
    ? res.roleAddresses.filter((x): x is string => typeof x === "string")
    : [];
  const rawInvalid = Array.isArray(res.invalid) ? res.invalid : [];
  const invalid: ValidateEmailsResponse["invalid"] = rawInvalid
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === "object"))
    .map((item) => ({
      email: pickString(item, ["email"], ""),
      code: pickString(item, ["code"], "invalid_syntax"),
      reason: pickString(item, ["reason"], "Invalid email"),
      reasonCode: pickString(item, ["reasonCode"], "") || undefined,
      dnsCode: pickString(item, ["dnsCode"], "") || undefined,
      isRoleAddress: Boolean(item.isRoleAddress),
    }));

  return {
    success: Boolean(res.success ?? true),
    summary: {
      total: typeof rawSummary.total === "number" ? rawSummary.total : uniqueEmails.length,
      valid: typeof rawSummary.valid === "number" ? rawSummary.valid : valid.length,
      invalidSyntax: typeof rawSummary.invalidSyntax === "number" ? rawSummary.invalidSyntax : 0,
      noMx: typeof rawSummary.noMx === "number" ? rawSummary.noMx : 0,
    },
    disposableCount: typeof res.disposableCount === "number" ? res.disposableCount : 0,
    roleAddresses,
    valid,
    invalid,
  };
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
      assignedTo: payload.assignToAll ? [] : payload.assignedTo || [],
      assignToAll: Boolean(payload.assignToAll),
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
          assignedTo:
            payload.assignToAll === true
              ? []
              : payload.assignedTo !== undefined
                ? payload.assignedTo
                : tpl.assignedTo || [],
          assignToAll:
            payload.assignToAll !== undefined ? payload.assignToAll : Boolean(tpl.assignToAll),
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

export async function assignTemplateUsers(
  id: string,
  payload: AssignTemplatePayload
): Promise<EmailTemplate> {
  const cleanAssigned = Array.from(
    new Set((payload.assignedTo || []).map((v) => v.trim()).filter(Boolean))
  );
  const body = {
    assignedTo: payload.assignToAll ? [] : cleanAssigned,
    assignToAll: Boolean(payload.assignToAll),
  };

  if (USE_MOCK) {
    await waitMock(220);
    const existing = readLocal<EmailTemplate[]>(TEMPLATES_STORAGE_KEY, DEFAULT_TEMPLATES);
    let updated: EmailTemplate | null = null;
    const nextList = existing.map((tpl) => {
      if (tpl.id === id) {
        updated = {
          ...tpl,
          assignedTo: body.assignedTo,
          assignToAll: body.assignToAll,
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

  try {
    const data = await requestWithPrefixFallback(
      `/templates/${encodeURIComponent(id)}/assign`,
      {
        method: "PUT",
        body: JSON.stringify(body),
      }
    );
    const normalized = normalizeTemplate(extractObject(data), 0);
    if (normalized) return normalized;
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status !== 404 && status !== 405) {
      throw err;
    }
    const fallbackData = await requestWithPrefixFallback(
      `/templates/${encodeURIComponent(id)}`,
      {
        method: "PUT",
        body: JSON.stringify(body),
      }
    );
    const normalized = normalizeTemplate(extractObject(fallbackData), 0);
    if (normalized) return normalized;
  }

  throw new Error("Could not update template assignment.");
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
      skipped: 0,
      delivered: 0,
      opened: 0,
      clicked: 0,
      bounced: 0,
      blocked: 0,
      deferred: 0,
      spam: 0,
      unsubscribed: 0,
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

export async function syncCampaignStatus(id: string): Promise<{
  record: CampaignHistoryRecord;
  message: string;
  updatedEventsCount: number;
}> {
  if (USE_MOCK) {
    await waitMock(250);
    const existing = await getCampaignHistoryById(id);
    return {
      record: existing,
      message: "Mock mode active — live Brevo sync skipped.",
      updatedEventsCount: 0,
    };
  }

  const data = await requestWithPrefixFallback(`/history/${encodeURIComponent(id)}/sync`, {
    method: "POST",
  });
  const normalized = normalizeHistoryRecord(extractObject(data), 0);
  if (!normalized) {
    throw new Error("Server returned an unexpected sync response.");
  }
  return {
    record: normalized,
    message: pickString(data, ["message"], "Status synced from Brevo."),
    updatedEventsCount: Number(data.updatedEventsCount ?? 0),
  };
}

export async function syncAllCampaignStatuses(): Promise<{
  records: CampaignHistoryRecord[];
  message: string;
  totalUpdatedEvents: number;
}> {
  if (USE_MOCK) {
    await waitMock(280);
    const existing = await getCampaignHistory();
    return {
      records: existing,
      message: "Mock mode active — live Brevo sync skipped.",
      totalUpdatedEvents: 0,
    };
  }

  const data = await requestWithPrefixFallback("/history/sync", {
    method: "POST",
  });
  const list = extractArray(data, ["data", "history", "campaigns", "items"]);
  return {
    records: list
      .map(normalizeHistoryRecord)
      .filter((item): item is CampaignHistoryRecord => item !== null),
    message: pickString(data, ["message"], "Statuses synced from Brevo."),
    totalUpdatedEvents: Number(data.totalUpdatedEvents ?? 0),
  };
}

const BOUNCE_OVERRIDE_KEY = "jervix_campaign_bounced_override_v1";

interface BounceOverrideEntry {
  bounced: boolean;
  status?: string;
  reason?: string;
  updatedAt: string;
}

function readBounceOverrides(): Record<string, BounceOverrideEntry> {
  return readLocal<Record<string, BounceOverrideEntry>>(BOUNCE_OVERRIDE_KEY, {});
}

function writeBounceOverrides(map: Record<string, BounceOverrideEntry>) {
  writeLocal(BOUNCE_OVERRIDE_KEY, map);
}

const BOUNCE_HISTORY_STATUSES = new Set(["bounced", "blocked", "failed", "spam"]);

export interface BouncedEmailInfo {
  status: string;
  reason: string;
  date?: string;
}

export function collectBouncedEmailsFromHistory(
  history: CampaignHistoryRecord[]
): Map<string, BouncedEmailInfo> {
  const map = new Map<string, BouncedEmailInfo>();
  // Walk newest-first so the most recent bounce reason wins
  const sorted = [...history].sort((a, b) =>
    (b.date || "").localeCompare(a.date || "")
  );
  sorted.forEach((cmp) => {
    (cmp.recipients || []).forEach((rec) => {
      const email = (rec.email || "").trim().toLowerCase();
      if (!email) return;
      const st = (rec.status || "").trim().toLowerCase();
      if (!BOUNCE_HISTORY_STATUSES.has(st)) return;
      if (map.has(email)) return;
      map.set(email, {
        status: rec.status || "Bounced",
        reason: rec.brevoEvent || rec.detail || "Delivery failed",
        date: rec.lastEventAt || rec.bouncedAt || cmp.date,
      });
    });
  });
  return map;
}

export function applyBounceSuppression(
  leads: CampaignLeadRecipient[],
  history: CampaignHistoryRecord[]
): CampaignLeadRecipient[] {
  const fromHistory = collectBouncedEmailsFromHistory(history);
  const overrides = readBounceOverrides();

  return leads.map((lead) => {
    const email = lead.email.trim().toLowerCase();
    const override = overrides[email];
    if (override) {
      if (!override.bounced) {
        return {
          ...lead,
          bounced: false,
          bounceReason: undefined,
          bounceStatus: undefined,
        };
      }
      return {
        ...lead,
        bounced: true,
        bouncedAt: override.updatedAt,
        bounceStatus: override.status || "Bounced",
        bounceReason: override.reason || "Marked invalid / bounced",
      };
    }

    if (lead.bounced) {
      return lead;
    }

    const hit = fromHistory.get(email);
    if (hit) {
      return {
        ...lead,
        bounced: true,
        bouncedAt: hit.date,
        bounceStatus: hit.status,
        bounceReason: hit.reason,
      };
    }

    return lead;
  });
}

export async function setLeadBounceStatus(
  lead: CampaignLeadRecipient,
  bounced: boolean,
  reason?: string
): Promise<CampaignLeadRecipient> {
  const email = lead.email.trim().toLowerCase();
  const overrides = readBounceOverrides();
  const now = new Date().toISOString();
  overrides[email] = {
    bounced,
    status: bounced ? "Bounced" : undefined,
    reason: bounced ? reason || "Marked invalid / bounced" : undefined,
    updatedAt: now,
  };
  writeBounceOverrides(overrides);

  if (!USE_MOCK) {
    try {
      await requestWithPrefixFallback(`/leads/${encodeURIComponent(lead.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          bounced,
          emailStatus: bounced ? "bounced" : "active",
          bounceReason: bounced ? reason || "Marked invalid / bounced" : "",
          bouncedAt: bounced ? now : null,
        }),
      });
    } catch {
      // Backend field optional — local suppression override already applied
    }
  }

  return {
    ...lead,
    bounced,
    bouncedAt: bounced ? now : undefined,
    bounceStatus: bounced ? "Bounced" : undefined,
    bounceReason: bounced ? reason || "Marked invalid / bounced" : undefined,
  };
}

export function exportBouncedContactsCsv(leads: CampaignLeadRecipient[]) {
  const header = ["Name", "Email", "Business Name", "Status", "Reason", "Date", "Groups"];
  const esc = (val?: string) => `"${String(val || "").replace(/"/g, '""')}"`;
  const rows = leads.map((l) =>
    [
      esc(l.name),
      esc(l.email),
      esc(l.businessName),
      esc(l.bounceStatus || "Bounced"),
      esc(l.bounceReason || "Delivery failed"),
      esc(l.bouncedAt || ""),
      esc((l.groups || []).join("; ")),
    ].join(",")
  );
  const csv = [header.join(","), ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `bounced-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function getLocalDayStamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function pickFiniteNumber(
  obj: Record<string, unknown>,
  keys: string[]
): number | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (typeof val === "number" && Number.isFinite(val)) return val;
    if (typeof val === "string" && val.trim() !== "") {
      const parsed = Number(val);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

export function computeQuotaFromHistory(
  history: CampaignHistoryRecord[],
  dailyLimit = DEFAULT_DAILY_EMAIL_LIMIT,
  options?: { isSuperAdmin?: boolean }
): CampaignQuota {
  const todayStamp = getLocalDayStamp(new Date().toISOString());
  const usedToday = history.reduce((sum, item) => {
    if (getLocalDayStamp(item.date) !== todayStamp) return sum;
    return sum + Math.max(0, item.sent || 0);
  }, 0);
  return {
    dailyLimit,
    usedToday,
    remainingToday: Math.max(0, dailyLimit - usedToday),
    source: USE_MOCK ? "local" : options?.isSuperAdmin ? "history" : "workspace",
    isWarmup: false,
    warmupEndsAt: null,
    updatedAt: new Date().toISOString(),
  };
}

export async function getCampaignQuota(
  historyFallback: CampaignHistoryRecord[] = [],
  dailyLimitFallback = DEFAULT_DAILY_EMAIL_LIMIT,
  options?: { isSuperAdmin?: boolean }
): Promise<CampaignQuota> {
  if (USE_MOCK) {
    return computeQuotaFromHistory(historyFallback, dailyLimitFallback, options);
  }

  try {
    const data = await requestWithPrefixFallback("/quota", {
      method: "GET",
    });
    const obj = extractObject(data);
    const limit =
      pickFiniteNumber(obj, [
        "dailyLimit",
        "limit",
        "totalCredits",
        "planCredits",
        "dailyQuota",
      ]) ?? dailyLimitFallback;
    const rawUsed = pickFiniteNumber(obj, [
      "usedToday",
      "sentToday",
      "used",
      "consumed",
    ]);
    const rawRemaining = pickFiniteNumber(obj, [
      "remainingToday",
      "remaining",
      "left",
      "credits",
      "available",
    ]);

    const usedToday =
      rawUsed !== undefined
        ? Math.max(0, rawUsed)
        : rawRemaining !== undefined
          ? Math.max(0, limit - rawRemaining)
          : computeQuotaFromHistory(historyFallback, limit, options).usedToday;

    const remainingToday =
      rawRemaining !== undefined
        ? Math.max(0, rawRemaining)
        : Math.max(0, limit - usedToday);

    const sourceRaw = pickString(obj, ["source"], "").toLowerCase();
    const isWarmup =
      typeof obj.isWarmup === "boolean"
        ? obj.isWarmup
        : sourceRaw === "warmup";
    const source: CampaignQuota["source"] =
      sourceRaw === "brevo" ||
      sourceRaw === "history" ||
      sourceRaw === "warmup" ||
      sourceRaw === "workspace" ||
      sourceRaw === "local"
        ? sourceRaw
        : isWarmup
          ? "warmup"
          : options?.isSuperAdmin
            ? "brevo"
            : "workspace";

    const warmupEndsAt =
      typeof obj.warmupEndsAt === "string" && obj.warmupEndsAt.trim()
        ? obj.warmupEndsAt.trim()
        : null;

    return {
      dailyLimit: Math.max(1, limit),
      usedToday,
      remainingToday,
      source,
      planType: options?.isSuperAdmin
        ? pickString(obj, ["planType", "plan"], "") || undefined
        : pickString(obj, ["planType"], "") || undefined,
      isWarmup,
      warmupDays: pickFiniteNumber(obj, ["warmupDays"]) ?? (isWarmup ? 2 : undefined),
      warmupEndsAt,
      resetsAt: pickString(obj, ["resetsAt", "resetAt"], "") || undefined,
      updatedAt: pickString(obj, ["updatedAt"], new Date().toISOString()),
    };
  } catch {
    // Backend /quota endpoint not deployed yet — fall back to today's sent count
    return computeQuotaFromHistory(historyFallback, dailyLimitFallback, options);
  }
}

export const getBrevoQuota = getCampaignQuota;
