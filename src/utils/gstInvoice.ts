export interface GstInvoiceData {
  invoiceNumber?: string;
  orderId: string;
  paymentId?: string;
  plan?: string;
  status: string;
  method?: string;
  paidAt?: string;
  createdAt?: string;
  planStartedAt?: string;
  planValidTill?: string;
  amountPaise: number;
  baseAmountPaise?: number;
  gstRatePercent?: number;
  gstAmountPaise?: number;
  currency?: string;
  customerName: string;
  customerCompany?: string;
  customerEmail: string;
  customerGstin?: string;
  customerAddress?: string;
  sellerGstin?: string;
  sellerAddress?: string;
  sacCode?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatINR(paise: number): string {
  const value = (Number.isFinite(paise) ? paise : 0) / 100;
  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(iso?: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return `${formatDate(iso)}, ${d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  })}`;
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n];
  return `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`;
}

function integerToIndianWords(num: number): string {
  if (num === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(num / 10000000);
  if (crore) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
    num %= 10000000;
  }
  const lakh = Math.floor(num / 100000);
  if (lakh) {
    parts.push(`${twoDigits(lakh)} Lakh`);
    num %= 100000;
  }
  const thousand = Math.floor(num / 1000);
  if (thousand) {
    parts.push(`${twoDigits(thousand)} Thousand`);
    num %= 1000;
  }
  const hundred = Math.floor(num / 100);
  if (hundred) {
    parts.push(`${ONES[hundred]} Hundred`);
    num %= 100;
  }
  if (num) {
    parts.push(twoDigits(num));
  }
  return parts.join(" ");
}

export function amountPaiseToWords(paise: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(paise) ? paise : 0));
  const rupees = Math.floor(safe / 100);
  const remPaise = safe % 100;
  const rupeeText = `${integerToIndianWords(rupees)} Rupee${rupees === 1 ? "" : "s"}`;
  if (remPaise === 0) return `${rupeeText} Only`;
  return `${rupeeText} and ${twoDigits(remPaise)} Paise Only`;
}

export function resolveInvoiceMeta(data: GstInvoiceData) {
  const totalPaise = Math.max(0, Math.round(data.amountPaise || 0));
  const gstPaise = Math.max(0, Math.round(data.gstAmountPaise ?? 0));
  const basePaise =
    data.baseAmountPaise !== undefined && data.baseAmountPaise >= 0
      ? Math.round(data.baseAmountPaise)
      : Math.max(0, totalPaise - gstPaise);
  const hasGst = gstPaise > 0;
  const gstRate = hasGst ? data.gstRatePercent || 18 : 0;
  const cgstPaise = hasGst ? Math.floor(gstPaise / 2) : 0;
  const sgstPaise = hasGst ? gstPaise - cgstPaise : 0;

  const envGstin =
    (import.meta.env.VITE_COMPANY_GSTIN as string | undefined)?.trim() ||
    "07GYSPK6617R1Z8";
  const envAddress =
    (import.meta.env.VITE_COMPANY_ADDRESS as string | undefined)?.trim() ||
    "B-44, GD Colony, Mayur Vihar Phase 3, New Delhi - 110096";
  const envSac =
    (import.meta.env.VITE_INVOICE_SAC_CODE as string | undefined)?.trim() ||
    "998314";

  const cleanOrderSuffix = (data.orderId || "ORDER")
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(-8)
    .toUpperCase();
  const dateObj = new Date(data.paidAt || data.createdAt || Date.now());
  const ym = Number.isNaN(dateObj.getTime())
    ? "202612"
    : `${dateObj.getFullYear()}${String(dateObj.getMonth() + 1).padStart(2, "0")}`;

  const invoiceNumber = data.invoiceNumber?.trim() || `JM-${ym}-${cleanOrderSuffix}`;

  return {
    invoiceNumber,
    documentTitle: hasGst ? "TAX INVOICE" : "PAYMENT RECEIPT",
    invoiceDate: formatDate(data.paidAt || data.createdAt),
    paidOn: formatDateTime(data.paidAt || data.createdAt),
    validity:
      data.planStartedAt || data.planValidTill
        ? `${formatDate(data.planStartedAt)} – ${formatDate(data.planValidTill)}`
        : "30 Days Subscription Access",
    planLabel:
      !data.plan || data.plan === "pro_499"
        ? "JervixMail Pro Plan (pro_499)"
        : data.plan,
    sacCode: data.sacCode || envSac,
    hasGst,
    gstRate,
    basePaise,
    gstPaise,
    cgstPaise,
    sgstPaise,
    totalPaise,
    amountInWords: amountPaiseToWords(totalPaise),
    sellerGstin: data.sellerGstin || envGstin,
    sellerAddress: data.sellerAddress || envAddress,
  };
}

export function isInvoiceEligibleStatus(status?: string): boolean {
  const s = (status || "").toLowerCase();
  return s === "paid" || s === "captured" || s === "success" || s === "completed";
}

export function buildGstInvoiceHtml(
  data: GstInvoiceData,
  options?: { autoPrint?: boolean }
): string {
  const m = resolveInvoiceMeta(data);
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "https://mail.jervix.com";

  const printScript = options?.autoPrint
    ? `<script>window.addEventListener("load", function(){ setTimeout(function(){ window.print(); }, 250); });</script>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(m.documentTitle)} - ${escapeHtml(m.invoiceNumber)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 28px;
      background: #f1f5f9;
      color: #0f172a;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      font-size: 13px;
      line-height: 1.5;
    }
    .sheet {
      max-width: 780px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      padding: 36px 40px;
      box-shadow: 0 20px 44px -24px rgba(15, 23, 42, 0.28);
    }
    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      border-bottom: 2px solid #0d8a78;
      padding-bottom: 20px;
      margin-bottom: 24px;
    }
    .brand img { height: 34px; width: auto; display: block; margin-bottom: 8px; }
    .brand p { margin: 2px 0; color: #475569; font-size: 12px; }
    .inv-badge { text-align: right; }
    .inv-badge h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 800;
      letter-spacing: 0.04em;
      color: #0a2540;
    }
    .paid-pill {
      display: inline-block;
      margin-top: 6px;
      padding: 3px 10px;
      border-radius: 999px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #047857;
      font-size: 11px;
      font-weight: 800;
      letter-spacing: 0.06em;
      text-transform: uppercase;
    }
    .meta-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 20px;
      margin-bottom: 24px;
    }
    .box {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      padding: 14px 16px;
    }
    .box h2 {
      margin: 0 0 6px;
      font-size: 10.5px;
      font-weight: 800;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #0d8a78;
    }
    .box p { margin: 2px 0; color: #334155; font-size: 12.5px; }
    .box strong { color: #0f172a; }
    .info-strip {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin-bottom: 24px;
      padding: 12px 14px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
    }
    .info-strip small {
      display: block;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: #64748b;
    }
    .info-strip strong {
      display: block;
      margin-top: 2px;
      font-size: 12px;
      color: #0f172a;
      word-break: break-word;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 20px;
    }
    th {
      background: #0a2540;
      color: #ffffff;
      font-size: 10.5px;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      text-align: left;
      padding: 10px 12px;
    }
    th.r, td.r { text-align: right; }
    td {
      padding: 12px;
      border-bottom: 1px solid #e2e8f0;
      vertical-align: top;
      color: #334155;
    }
    td strong { color: #0f172a; display: block; }
    td small { color: #64748b; font-size: 11.5px; }
    .totals-wrap {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      margin-bottom: 24px;
    }
    .words { flex: 1; font-size: 12px; color: #475569; }
    .words strong { color: #0f172a; display: block; margin-top: 3px; }
    .totals {
      width: 280px;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
      overflow: hidden;
    }
    .totals div {
      display: flex;
      justify-content: space-between;
      padding: 8px 14px;
      border-bottom: 1px solid #f1f5f9;
      font-size: 12.5px;
    }
    .totals div:last-child {
      border-bottom: 0;
      background: #f0fdfa;
      color: #0a2540;
      font-size: 14.5px;
      font-weight: 800;
    }
    .foot {
      border-top: 1px solid #e2e8f0;
      padding-top: 14px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      font-size: 11.5px;
      color: #64748b;
    }
    .foot strong { color: #0f172a; }
    @media print {
      body { background: #ffffff; padding: 0; }
      .sheet { border: 0; border-radius: 0; box-shadow: none; padding: 18px 22px; max-width: 100%; }
    }
  </style>
  ${printScript}
</head>
<body>
  <div class="sheet">
    <div class="top">
      <div class="brand">
        <img src="${escapeHtml(origin)}/assets/jervixMail-logo.png" alt="JervixMail" />
        <p><strong>Jervix Technologies</strong></p>
        <p>info@jervix.com · www.jervix.com</p>
        ${m.sellerAddress ? `<p>${escapeHtml(m.sellerAddress)}</p>` : ""}
        ${m.sellerGstin ? `<p><strong>GSTIN:</strong> ${escapeHtml(m.sellerGstin)}</p>` : ""}
      </div>
      <div class="inv-badge">
        <h1>${escapeHtml(m.documentTitle)}</h1>
        <p style="margin:4px 0 0;color:#475569;font-size:12px;">#${escapeHtml(m.invoiceNumber)}</p>
        <span class="paid-pill">${escapeHtml(data.status || "PAID")}</span>
      </div>
    </div>

    <div class="info-strip">
      <div>
        <small>Invoice Date</small>
        <strong>${escapeHtml(m.invoiceDate)}</strong>
      </div>
      <div>
        <small>Order ID</small>
        <strong>${escapeHtml(data.orderId)}</strong>
      </div>
      <div>
        <small>Payment ID</small>
        <strong>${escapeHtml(data.paymentId || "—")}</strong>
      </div>
      <div>
        <small>Payment Method</small>
        <strong>${escapeHtml((data.method || "Razorpay").toUpperCase())}</strong>
      </div>
    </div>

    <div class="meta-grid">
      <div class="box">
        <h2>Billed To</h2>
        <p><strong>${escapeHtml(data.customerName)}</strong></p>
        ${data.customerCompany ? `<p>${escapeHtml(data.customerCompany)}</p>` : ""}
        <p>${escapeHtml(data.customerEmail)}</p>
        ${data.customerAddress ? `<p>${escapeHtml(data.customerAddress)}</p>` : ""}
        ${data.customerGstin ? `<p><strong>GSTIN:</strong> ${escapeHtml(data.customerGstin)}</p>` : ""}
      </div>
      <div class="box">
        <h2>Service Period</h2>
        <p><strong>${escapeHtml(m.planLabel)}</strong></p>
        <p>Validity: ${escapeHtml(m.validity)}</p>
        <p>Paid On: ${escapeHtml(m.paidOn)}</p>
        <p>Currency: ${escapeHtml(data.currency || "INR")}</p>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th style="width:44%;">Description</th>
          <th>SAC</th>
          <th class="r">Taxable Value</th>
          ${m.hasGst ? `<th class="r">GST (${m.gstRate}%)</th>` : ""}
          <th class="r">Total</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td>
            <strong>${escapeHtml(m.planLabel)}</strong>
            <small>Monthly SaaS Email Campaign Platform Subscription (${escapeHtml(m.validity)})</small>
          </td>
          <td>${escapeHtml(m.sacCode)}</td>
          <td class="r">${escapeHtml(formatINR(m.basePaise))}</td>
          ${m.hasGst ? `<td class="r">${escapeHtml(formatINR(m.gstPaise))}</td>` : ""}
          <td class="r"><strong>${escapeHtml(formatINR(m.totalPaise))}</strong></td>
        </tr>
      </tbody>
    </table>

    <div class="totals-wrap">
      <div class="words">
        <span>Amount in words</span>
        <strong>${escapeHtml(m.amountInWords)}</strong>
        ${
          m.hasGst
            ? `<p style="margin-top:8px;font-size:11.5px;color:#64748b;">GST Breakup: CGST (${Number.isInteger(m.gstRate / 2) ? m.gstRate / 2 : (m.gstRate / 2).toFixed(1)}%) ${escapeHtml(formatINR(m.cgstPaise))} + SGST (${Number.isInteger(m.gstRate / 2) ? m.gstRate / 2 : (m.gstRate / 2).toFixed(1)}%) ${escapeHtml(formatINR(m.sgstPaise))} (or IGST ${m.gstRate}% ${escapeHtml(formatINR(m.gstPaise))} for inter-state supply).</p>`
            : `<p style="margin-top:8px;font-size:11.5px;color:#64748b;">Pre-GST legacy order — no GST charged.</p>`
        }
      </div>

      <div class="totals">
        <div>
          <span>Taxable Amount</span>
          <strong>${escapeHtml(formatINR(m.basePaise))}</strong>
        </div>
        ${
          m.hasGst
            ? `<div>
                <span>GST (${m.gstRate}%)</span>
                <strong>${escapeHtml(formatINR(m.gstPaise))}</strong>
              </div>`
            : ""
        }
        <div>
          <span>Total Paid</span>
          <span>${escapeHtml(formatINR(m.totalPaise))}</span>
        </div>
      </div>
    </div>

    <div class="foot">
      <div>
        <strong>Note:</strong> This is a computer-generated ${m.hasGst ? "tax invoice" : "payment receipt"} issued for JervixMail subscription services. No signature required.
      </div>
      <div style="text-align:right;white-space:nowrap;">
        <strong>Jervix Technologies</strong><br />
        info@jervix.com
      </div>
    </div>
  </div>
</body>
</html>`;
}

export function printGstInvoice(data: GstInvoiceData): boolean {
  const win = window.open("", "_blank", "width=920,height=780");
  if (!win) return false;
  win.document.open();
  win.document.write(buildGstInvoiceHtml(data, { autoPrint: true }));
  win.document.close();
  return true;
}

export function downloadGstInvoiceHtml(data: GstInvoiceData) {
  const m = resolveInvoiceMeta(data);
  const html = buildGstInvoiceHtml(data, { autoPrint: false });
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${m.invoiceNumber}.html`;
  a.click();
  URL.revokeObjectURL(url);
}
