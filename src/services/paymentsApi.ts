import { apiRequest, USE_MOCK, waitMock } from "./httpClient";
import type { RazorpaySuccessResponse } from "../utils/loadRazorpay";
import { normalizeBillingAddress, type BillingAddress } from "./authApi";

export const PRO_BASE_AMOUNT_PAISE = 49900;
export const PRO_GST_RATE_PERCENT = 18;
export const PRO_GST_AMOUNT_PAISE = 8982;
export const PRO_TOTAL_AMOUNT_PAISE = 58882;

export interface PaymentPricingBreakdown {
  baseAmount: number;
  baseAmountINR: number;
  gstRatePercent: number;
  gstAmount: number;
  gstAmountINR: number;
  totalAmount: number;
  totalAmountINR: number;
}

export const DEFAULT_PRO_PRICING: PaymentPricingBreakdown = {
  baseAmount: PRO_BASE_AMOUNT_PAISE,
  baseAmountINR: 499,
  gstRatePercent: PRO_GST_RATE_PERCENT,
  gstAmount: PRO_GST_AMOUNT_PAISE,
  gstAmountINR: 89.82,
  totalAmount: PRO_TOTAL_AMOUNT_PAISE,
  totalAmountINR: 588.82,
};

export interface CreateOrderResponse {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  plan?: string;
  baseAmount?: number;
  gstRatePercent?: number;
  gstAmount?: number;
  pricing?: PaymentPricingBreakdown;
}

export interface VerifyPaymentResponse {
  success: boolean;
  message: string;
  plan?: string;
  subscriptionStatus?: string;
  planStartedAt?: string;
  planValidTill?: string;
  hasActiveSubscription?: boolean;
}

export type PaymentRecordStatus =
  | "paid"
  | "captured"
  | "created"
  | "pending"
  | "failed"
  | "refunded"
  | string;

export interface PaymentHistoryRecord {
  id: string;
  orderId: string;
  paymentId?: string;
  plan: string;
  amountPaise: number;
  baseAmount?: number;
  gstRatePercent?: number;
  gstAmount?: number;
  pricing?: PaymentPricingBreakdown;
  currency: string;
  status: PaymentRecordStatus;
  method?: string;
  createdAt: string;
  paidAt?: string;
  planStartedAt?: string;
  planValidTill?: string;
  failureReason?: string;
  invoiceNumber?: string;
  invoiceDownloaded?: boolean;
  invoiceDownloadCount?: number;
  invoiceLastDownloadedAt?: string;
}

export interface PaymentHistoryResult {
  payments: PaymentHistoryRecord[];
  storageMode: "api" | "local" | "unavailable";
}

const MOCK_PAYMENTS_KEY = "jervix_campaign_mock_payments_v1";

function readMockPayments(): PaymentHistoryRecord[] {
  try {
    const raw = window.localStorage.getItem(MOCK_PAYMENTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMockPayments(records: PaymentHistoryRecord[]) {
  try {
    window.localStorage.setItem(MOCK_PAYMENTS_KEY, JSON.stringify(records));
  } catch {
    // Ignore storage quota errors
  }
}

function unwrapPayload(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)) {
    return raw.data as Record<string, unknown>;
  }
  return raw;
}

function extractPaymentArray(data: Record<string, unknown>): Record<string, unknown>[] {
  const nested =
    data.data && typeof data.data === "object" && !Array.isArray(data.data)
      ? (data.data as Record<string, unknown>)
      : null;

  const list =
    (Array.isArray(data.payments) && data.payments) ||
    (Array.isArray(data.orders) && data.orders) ||
    (Array.isArray(data.history) && data.history) ||
    (Array.isArray(data.transactions) && data.transactions) ||
    (Array.isArray(data.data) && data.data) ||
    (nested && Array.isArray(nested.payments) && nested.payments) ||
    (nested && Array.isArray(nested.orders) && nested.orders) ||
    (nested && Array.isArray(nested.history) && nested.history) ||
    (nested && Array.isArray(nested.transactions) && nested.transactions) ||
    (nested && Array.isArray(nested.items) && nested.items) ||
    [];

  return list.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item)
  );
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizePaymentRecord(
  raw: Record<string, unknown>,
  idx: number
): PaymentHistoryRecord {
  const orderId =
    (typeof raw.orderId === "string" && raw.orderId) ||
    (typeof raw.razorpayOrderId === "string" && raw.razorpayOrderId) ||
    (typeof raw.razorpay_order_id === "string" && raw.razorpay_order_id) ||
    `order-${idx}`;
  const paymentId =
    (typeof raw.paymentId === "string" && raw.paymentId) ||
    (typeof raw.razorpayPaymentId === "string" && raw.razorpayPaymentId) ||
    (typeof raw.razorpay_payment_id === "string" && raw.razorpay_payment_id) ||
    undefined;

  const parsedRupees = parseOptionalNumber(raw.amountInRupees ?? raw.amountRupees);
  const parsedAmount = parseOptionalNumber(raw.amount);
  let amountPaise = 0;
  if (parsedRupees !== null && parsedRupees >= 0) {
    amountPaise = Math.round(parsedRupees * 100);
  } else if (parsedAmount !== null && parsedAmount >= 0) {
    // Backend `amount` is always in paise (e.g., 118 for ₹1.18, 58882 for ₹588.82)
    amountPaise = Math.round(parsedAmount);
  }

  const rawPricing =
    raw.pricing && typeof raw.pricing === "object" && !Array.isArray(raw.pricing)
      ? (raw.pricing as Record<string, unknown>)
      : null;

  const parsedBase = parseOptionalNumber(raw.baseAmount ?? rawPricing?.baseAmount);
  const parsedGst = parseOptionalNumber(raw.gstAmount ?? rawPricing?.gstAmount);
  const parsedGstRate = parseOptionalNumber(
    raw.gstRatePercent ?? rawPricing?.gstRatePercent
  );

  const gstAmount =
    parsedGst !== null
      ? Math.max(0, Math.round(parsedGst))
      : amountPaise === PRO_TOTAL_AMOUNT_PAISE
        ? PRO_GST_AMOUNT_PAISE
        : 0;
  const gstRatePercent =
    parsedGstRate !== null
      ? Math.max(0, parsedGstRate)
      : gstAmount > 0
        ? PRO_GST_RATE_PERCENT
        : 0;
  const baseAmount =
    parsedBase !== null && parsedBase >= 0
      ? Math.round(parsedBase)
      : Math.max(0, amountPaise - gstAmount);

  const pricing: PaymentPricingBreakdown = {
    baseAmount,
    baseAmountINR: parseOptionalNumber(rawPricing?.baseAmountINR) ?? baseAmount / 100,
    gstRatePercent,
    gstAmount,
    gstAmountINR: parseOptionalNumber(rawPricing?.gstAmountINR) ?? gstAmount / 100,
    totalAmount: parseOptionalNumber(rawPricing?.totalAmount) ?? amountPaise,
    totalAmountINR: parseOptionalNumber(rawPricing?.totalAmountINR) ?? amountPaise / 100,
  };

  return {
    id:
      (typeof raw._id === "string" && raw._id) ||
      (typeof raw.id === "string" && raw.id) ||
      orderId,
    orderId,
    paymentId,
    plan:
      (typeof raw.plan === "string" && raw.plan.trim()) ||
      (typeof raw.planCode === "string" && raw.planCode.trim()) ||
      "pro_499",
    amountPaise,
    baseAmount,
    gstRatePercent,
    gstAmount,
    pricing,
    currency:
      (typeof raw.currency === "string" && raw.currency.trim().toUpperCase()) ||
      "INR",
    status:
      (typeof raw.status === "string" && raw.status.trim().toLowerCase()) ||
      (paymentId ? "paid" : "created"),
    method:
      (typeof raw.method === "string" && raw.method.trim()) ||
      (typeof raw.paymentMethod === "string" && raw.paymentMethod.trim()) ||
      undefined,
    createdAt:
      (typeof raw.createdAt === "string" && raw.createdAt) ||
      (typeof raw.date === "string" && raw.date) ||
      new Date().toISOString(),
    paidAt:
      (typeof raw.paidAt === "string" && raw.paidAt) ||
      (typeof raw.verifiedAt === "string" && raw.verifiedAt) ||
      undefined,
    planStartedAt:
      (typeof raw.planStartedAt === "string" && raw.planStartedAt) ||
      (typeof raw.periodStart === "string" && raw.periodStart) ||
      undefined,
    planValidTill:
      (typeof raw.planValidTill === "string" && raw.planValidTill) ||
      (typeof raw.periodEnd === "string" && raw.periodEnd) ||
      (typeof raw.validTill === "string" && raw.validTill) ||
      undefined,
    failureReason:
      (typeof raw.failureReason === "string" && raw.failureReason) ||
      (typeof raw.errorDescription === "string" && raw.errorDescription) ||
      (typeof raw.reason === "string" && raw.reason) ||
      undefined,
    invoiceNumber:
      typeof raw.invoiceNumber === "string" && raw.invoiceNumber.trim()
        ? raw.invoiceNumber.trim()
        : undefined,
    invoiceDownloaded:
      typeof raw.invoiceDownloaded === "boolean" ? raw.invoiceDownloaded : undefined,
    invoiceDownloadCount:
      typeof raw.invoiceDownloadCount === "number" &&
      Number.isFinite(raw.invoiceDownloadCount)
        ? raw.invoiceDownloadCount
        : undefined,
    invoiceLastDownloadedAt:
      typeof raw.invoiceLastDownloadedAt === "string" &&
      raw.invoiceLastDownloadedAt.trim()
        ? raw.invoiceLastDownloadedAt.trim()
        : undefined,
  };
}

export function formatPaymentAmount(amountPaise: number, currency = "INR"): string {
  const value = (Number.isFinite(amountPaise) ? amountPaise : 0) / 100;
  if (currency.toUpperCase() === "INR") {
    return `₹${value.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  return `${currency.toUpperCase()} ${value.toFixed(2)}`;
}

export function formatPlanName(plan?: string): string {
  if (!plan || plan === "pro_499") return "JervixMail Pro";
  if (plan === "super_admin") return "Super Admin";
  return plan.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export async function createSubscriptionOrder(): Promise<CreateOrderResponse> {
  if (USE_MOCK) {
    await waitMock(350);
    return {
      orderId: `order_mock_${Date.now()}`,
      amount: PRO_TOTAL_AMOUNT_PAISE,
      baseAmount: PRO_BASE_AMOUNT_PAISE,
      gstRatePercent: PRO_GST_RATE_PERCENT,
      gstAmount: PRO_GST_AMOUNT_PAISE,
      pricing: DEFAULT_PRO_PRICING,
      currency: "INR",
      keyId: "rzp_test_mock",
      plan: "pro_499",
    };
  }

  const res = await apiRequest("/api/v1/payments/create-order", {
    method: "POST",
    body: JSON.stringify({ plan: "pro_499" }),
  });

  if (!res.ok) {
    throw new Error(res.errorMessage || "Unable to create payment order. Please try again.");
  }

  const body = unwrapPayload(res.data);
  const orderId =
    (typeof body.orderId === "string" && body.orderId) ||
    (typeof body.order_id === "string" && body.order_id) ||
    (typeof res.data.orderId === "string" && res.data.orderId) ||
    "";
  const keyId =
    (typeof body.keyId === "string" && body.keyId) ||
    (typeof body.key_id === "string" && body.key_id) ||
    (typeof body.key === "string" && body.key) ||
    (typeof res.data.keyId === "string" && res.data.keyId) ||
    "";
  const rawPricing =
    (body.pricing && typeof body.pricing === "object" && !Array.isArray(body.pricing)
      ? (body.pricing as Record<string, unknown>)
      : null) ||
    (res.data.pricing && typeof res.data.pricing === "object" && !Array.isArray(res.data.pricing)
      ? (res.data.pricing as Record<string, unknown>)
      : null);

  const parsedAmt = parseOptionalNumber(
    body.amount ?? res.data.amount ?? rawPricing?.totalAmount
  );
  const amount =
    parsedAmt !== null && parsedAmt > 0 ? Math.round(parsedAmt) : PRO_TOTAL_AMOUNT_PAISE;
  const currency =
    (typeof body.currency === "string" && body.currency) ||
    (typeof res.data.currency === "string" && res.data.currency) ||
    "INR";

  const parsedGst = parseOptionalNumber(
    body.gstAmount ?? res.data.gstAmount ?? rawPricing?.gstAmount
  );
  const parsedGstRate = parseOptionalNumber(
    body.gstRatePercent ?? res.data.gstRatePercent ?? rawPricing?.gstRatePercent
  );
  const parsedBase = parseOptionalNumber(
    body.baseAmount ?? res.data.baseAmount ?? rawPricing?.baseAmount
  );

  const gstAmount =
    parsedGst !== null
      ? Math.max(0, Math.round(parsedGst))
      : amount === PRO_TOTAL_AMOUNT_PAISE
        ? PRO_GST_AMOUNT_PAISE
        : 0;
  const gstRatePercent =
    parsedGstRate !== null
      ? Math.max(0, parsedGstRate)
      : gstAmount > 0
        ? PRO_GST_RATE_PERCENT
        : 0;
  const baseAmount =
    parsedBase !== null && parsedBase >= 0
      ? Math.round(parsedBase)
      : Math.max(0, amount - gstAmount);

  if (!orderId || !keyId) {
    throw new Error("Payment order response is missing Razorpay orderId or keyId.");
  }

  return {
    orderId,
    amount,
    baseAmount,
    gstRatePercent,
    gstAmount,
    pricing: {
      baseAmount,
      baseAmountINR: parseOptionalNumber(rawPricing?.baseAmountINR) ?? baseAmount / 100,
      gstRatePercent,
      gstAmount,
      gstAmountINR: parseOptionalNumber(rawPricing?.gstAmountINR) ?? gstAmount / 100,
      totalAmount: parseOptionalNumber(rawPricing?.totalAmount) ?? amount,
      totalAmountINR: parseOptionalNumber(rawPricing?.totalAmountINR) ?? amount / 100,
    },
    currency,
    keyId,
    plan: typeof body.plan === "string" ? body.plan : "pro_499",
  };
}

export async function verifySubscriptionPayment(
  payload: RazorpaySuccessResponse
): Promise<VerifyPaymentResponse> {
  if (USE_MOCK) {
    await waitMock(400);
    const now = new Date();
    const validTill = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const record: PaymentHistoryRecord = {
      id: `pay_rec_${Date.now()}`,
      orderId: payload.razorpay_order_id,
      paymentId: payload.razorpay_payment_id,
      plan: "pro_499",
      amountPaise: PRO_TOTAL_AMOUNT_PAISE,
      baseAmount: PRO_BASE_AMOUNT_PAISE,
      gstRatePercent: PRO_GST_RATE_PERCENT,
      gstAmount: PRO_GST_AMOUNT_PAISE,
      pricing: DEFAULT_PRO_PRICING,
      currency: "INR",
      status: "paid",
      method: "UPI",
      createdAt: now.toISOString(),
      paidAt: now.toISOString(),
      planStartedAt: now.toISOString(),
      planValidTill: validTill.toISOString(),
    };
    writeMockPayments([record, ...readMockPayments()]);
    return {
      success: true,
      message: "Payment verified! JervixMail Pro is now active.",
      plan: "pro_499",
      subscriptionStatus: "active",
      planStartedAt: now.toISOString(),
      planValidTill: validTill.toISOString(),
      hasActiveSubscription: true,
    };
  }

  const res = await apiRequest("/api/v1/payments/verify", {
    method: "POST",
    body: JSON.stringify({
      razorpay_order_id: payload.razorpay_order_id,
      razorpay_payment_id: payload.razorpay_payment_id,
      razorpay_signature: payload.razorpay_signature,
    }),
  });

  if (!res.ok) {
    throw new Error(
      res.errorMessage ||
        "Payment verification failed. If money was deducted, click Refresh Payment Status."
    );
  }

  const body = unwrapPayload(res.data);
  const sub =
    res.data.subscription && typeof res.data.subscription === "object"
      ? (res.data.subscription as Record<string, unknown>)
      : {};
  const pay =
    res.data.payment && typeof res.data.payment === "object"
      ? (res.data.payment as Record<string, unknown>)
      : {};
  const pickStr = (key: string): string | undefined => {
    const val = res.data[key] ?? sub[key] ?? body[key] ?? pay[key];
    return typeof val === "string" && val.trim() ? val.trim() : undefined;
  };
  const rawHasActive =
    res.data.hasActiveSubscription ??
    sub.hasActiveSubscription ??
    body.hasActiveSubscription;

  return {
    success: res.data.success !== false,
    message:
      (typeof res.data.message === "string" && res.data.message.trim()) ||
      (typeof body.message === "string" && body.message.trim()) ||
      "Payment verified! JervixMail Pro is now active.",
    plan: pickStr("plan"),
    subscriptionStatus: pickStr("subscriptionStatus"),
    planStartedAt: pickStr("planStartedAt"),
    planValidTill: pickStr("planValidTill"),
    hasActiveSubscription:
      typeof rawHasActive === "boolean" ? rawHasActive : undefined,
  };
}

export async function getPaymentHistory(): Promise<PaymentHistoryResult> {
  if (USE_MOCK) {
    await waitMock(220);
    return {
      payments: readMockPayments().sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      storageMode: "local",
    };
  }

  const endpoints = [
    "/api/v1/payments/history",
    "/api/v1/payments/me",
    "/api/v1/payments/orders",
    "/api/v1/payments",
  ];

  let lastError: string | null = null;
  for (const endpoint of endpoints) {
    const res = await apiRequest(endpoint, { method: "GET" });
    if (res.ok) {
      const rows = extractPaymentArray(res.data).map(normalizePaymentRecord);
      rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return { payments: rows, storageMode: "api" };
    }
    if (res.status === 404 || res.status === 405) {
      continue;
    }
    lastError = res.errorMessage || `Unable to load payment history (${res.status}).`;
    break;
  }

  if (lastError) {
    throw new Error(lastError);
  }

  return { payments: [], storageMode: "unavailable" };
}

/* ---------- Customer Payment Reconciliation ---------- */

export interface ReconcilePaymentResponse {
  success: boolean;
  outcome: "captured" | "authorized" | "failed" | "refunded" | "pending" | string;
  message: string;
  orderId?: string;
  paymentId?: string;
  status?: string;
  hasActiveSubscription?: boolean;
}

export async function reconcileOwnPayment(
  orderId?: string
): Promise<ReconcilePaymentResponse> {
  if (USE_MOCK) {
    await waitMock(350);
    return {
      success: true,
      outcome: "pending",
      message: "Demo mode: no live Razorpay order to reconcile.",
      orderId,
    };
  }

  const body = orderId ? JSON.stringify({ orderId }) : JSON.stringify({});
  const res = await apiRequest("/api/v1/payments/reconcile", {
    method: "POST",
    body,
  });

  if (!res.ok) {
    if (res.status === 404 || res.status === 405) {
      return {
        success: false,
        outcome: "pending",
        message: "Payment reconcile endpoint is not available yet.",
      };
    }
    throw new Error(
      res.errorMessage || "Unable to verify payment status with Razorpay."
    );
  }

  const d = unwrapPayload(res.data);
  const outcome =
    (typeof d.outcome === "string" && d.outcome.toLowerCase()) ||
    (typeof res.data.outcome === "string" && res.data.outcome.toLowerCase()) ||
    (typeof d.status === "string" && d.status.toLowerCase()) ||
    "pending";

  return {
    success: res.data.success !== false,
    outcome,
    message:
      (typeof res.data.message === "string" && res.data.message.trim()) ||
      (typeof d.message === "string" && d.message.trim()) ||
      `Payment status: ${outcome}`,
    orderId: typeof d.orderId === "string" ? d.orderId : orderId,
    paymentId: typeof d.paymentId === "string" ? d.paymentId : undefined,
    status: typeof d.status === "string" ? d.status : outcome,
    hasActiveSubscription:
      typeof d.hasActiveSubscription === "boolean"
        ? d.hasActiveSubscription
        : typeof res.data.hasActiveSubscription === "boolean"
          ? res.data.hasActiveSubscription
          : undefined,
  };
}

/* ---------- Super Admin Payment Ledger & Forensics ---------- */

export type AdminPaymentStatusFilter =
  | "all"
  | "created"
  | "pending"
  | "authorized"
  | "paid"
  | "captured"
  | "failed"
  | "refunded"
  | "disputed";

export interface AdminPaymentsFilters {
  status?: AdminPaymentStatusFilter;
  flagged?: boolean;
  userId?: string;
  orderId?: string;
  paymentId?: string;
  search?: string;
  startDate?: string;
  endDate?: string;
  page?: number;
  limit?: number;
}

export interface AdminPaymentUserInfo {
  id?: string;
  name?: string;
  email?: string;
  companyName?: string;
}

export interface AdminPaymentRow {
  id: string;
  orderId: string;
  paymentId?: string;
  receipt?: string;
  user?: AdminPaymentUserInfo | null;
  userId?: string;
  plan: string;
  amount: number;
  baseAmount: number;
  gstRatePercent: number;
  gstAmount: number;
  currency: string;
  status: string;
  method?: string;
  vpa?: string;
  bank?: string;
  wallet?: string;
  cardNetwork?: string;
  cardLast4?: string;
  fee?: number;
  tax?: number;
  isFlagged: boolean;
  disputed: boolean;
  securityFlags: string[];
  failureReason?: string;
  planStartedAt?: string;
  planValidTill?: string;
  paidAt?: string;
  createdAt: string;
}

export interface AdminPaymentsSummary {
  totalOrders: number;
  paid: number;
  authorized: number;
  failed: number;
  refunded: number;
  disputed: number;
  flagged: number;
  revenuePaise: number;
  revenueINR: number;
  baseRevenuePaise: number;
  baseRevenueINR: number;
  gstCollectedPaise: number;
  gstCollectedINR: number;
  refundedPaise: number;
  refundedINR: number;
}

export interface AdminPaymentsResponse {
  success: boolean;
  payments: AdminPaymentRow[];
  summary: AdminPaymentsSummary;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PaymentAuditEvent {
  id: string;
  orderId?: string;
  paymentId?: string;
  severity: "info" | "warning" | "error" | "critical" | string;
  source: string;
  eventType: string;
  message: string;
  ip?: string;
  userAgent?: string;
  webhookEventId?: string;
  payload?: Record<string, unknown> | null;
  createdAt: string;
}

function normalizeAdminPaymentRow(
  raw: Record<string, unknown>,
  idx: number
): AdminPaymentRow {
  const orderId =
    (typeof raw.orderId === "string" && raw.orderId) ||
    (typeof raw.razorpayOrderId === "string" && raw.razorpayOrderId) ||
    `order-${idx}`;
  const rawPricing =
    raw.pricing && typeof raw.pricing === "object" && !Array.isArray(raw.pricing)
      ? (raw.pricing as Record<string, unknown>)
      : null;

  const parsedAmount = parseOptionalNumber(raw.amount);
  const amount = parsedAmount !== null && parsedAmount >= 0 ? Math.round(parsedAmount) : 0;
  const parsedGst = parseOptionalNumber(raw.gstAmount ?? rawPricing?.gstAmount);
  const parsedGstRate = parseOptionalNumber(
    raw.gstRatePercent ?? rawPricing?.gstRatePercent
  );
  const parsedBase = parseOptionalNumber(raw.baseAmount ?? rawPricing?.baseAmount);

  const gstAmount =
    parsedGst !== null
      ? Math.max(0, Math.round(parsedGst))
      : amount === PRO_TOTAL_AMOUNT_PAISE
        ? PRO_GST_AMOUNT_PAISE
        : 0;
  const gstRatePercent =
    parsedGstRate !== null
      ? Math.max(0, parsedGstRate)
      : gstAmount > 0
        ? PRO_GST_RATE_PERCENT
        : 0;
  const baseAmount =
    parsedBase !== null && parsedBase >= 0
      ? Math.round(parsedBase)
      : Math.max(0, amount - gstAmount);

  const userObj =
    raw.user && typeof raw.user === "object" && !Array.isArray(raw.user)
      ? (raw.user as Record<string, unknown>)
      : null;

  const securityFlags = Array.isArray(raw.securityFlags)
    ? raw.securityFlags.filter((f): f is string => typeof f === "string" && Boolean(f.trim()))
    : [];

  return {
    id:
      (typeof raw.id === "string" && raw.id) ||
      (typeof raw._id === "string" && raw._id) ||
      orderId,
    orderId,
    paymentId:
      (typeof raw.paymentId === "string" && raw.paymentId) ||
      (typeof raw.razorpayPaymentId === "string" && raw.razorpayPaymentId) ||
      undefined,
    receipt: typeof raw.receipt === "string" ? raw.receipt : undefined,
    user: userObj
      ? {
          id:
            (typeof userObj.id === "string" && userObj.id) ||
            (typeof userObj._id === "string" && userObj._id) ||
            undefined,
          name: typeof userObj.name === "string" ? userObj.name : undefined,
          email: typeof userObj.email === "string" ? userObj.email : undefined,
          companyName:
            (typeof userObj.companyName === "string" && userObj.companyName) ||
            (typeof userObj.organizationName === "string" && userObj.organizationName) ||
            undefined,
        }
      : {
          name: typeof raw.userName === "string" ? raw.userName : undefined,
          email: typeof raw.userEmail === "string" ? raw.userEmail : undefined,
          companyName:
            typeof raw.companyName === "string" ? raw.companyName : undefined,
        },
    userId:
      (typeof raw.userId === "string" && raw.userId) ||
      (typeof raw.user === "string" && raw.user) ||
      undefined,
    plan: typeof raw.plan === "string" && raw.plan ? raw.plan : "pro_499",
    amount: Number.isFinite(amount) ? amount : 0,
    baseAmount,
    gstRatePercent,
    gstAmount,
    currency:
      typeof raw.currency === "string" && raw.currency
        ? raw.currency.toUpperCase()
        : "INR",
    status:
      typeof raw.status === "string" && raw.status
        ? raw.status.toLowerCase()
        : "created",
    method: typeof raw.method === "string" ? raw.method : undefined,
    vpa: typeof raw.vpa === "string" ? raw.vpa : undefined,
    bank: typeof raw.bank === "string" ? raw.bank : undefined,
    wallet: typeof raw.wallet === "string" ? raw.wallet : undefined,
    cardNetwork: typeof raw.cardNetwork === "string" ? raw.cardNetwork : undefined,
    cardLast4: typeof raw.cardLast4 === "string" ? raw.cardLast4 : undefined,
    fee: typeof raw.fee === "number" && Number.isFinite(raw.fee) ? raw.fee : undefined,
    tax: typeof raw.tax === "number" && Number.isFinite(raw.tax) ? raw.tax : undefined,
    isFlagged: Boolean(raw.isFlagged) || securityFlags.length > 0,
    disputed: Boolean(raw.disputed) || raw.status === "disputed",
    securityFlags,
    failureReason:
      (typeof raw.failureReason === "string" && raw.failureReason) ||
      (typeof raw.errorDescription === "string" && raw.errorDescription) ||
      undefined,
    planStartedAt:
      typeof raw.planStartedAt === "string" ? raw.planStartedAt : undefined,
    planValidTill:
      typeof raw.planValidTill === "string" ? raw.planValidTill : undefined,
    paidAt: typeof raw.paidAt === "string" ? raw.paidAt : undefined,
    createdAt:
      typeof raw.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
  };
}

const EMPTY_ADMIN_SUMMARY: AdminPaymentsSummary = {
  totalOrders: 0,
  paid: 0,
  authorized: 0,
  failed: 0,
  refunded: 0,
  disputed: 0,
  flagged: 0,
  revenuePaise: 0,
  revenueINR: 0,
  baseRevenuePaise: 0,
  baseRevenueINR: 0,
  gstCollectedPaise: 0,
  gstCollectedINR: 0,
  refundedPaise: 0,
  refundedINR: 0,
};

export async function getAdminPayments(
  filters: AdminPaymentsFilters = {}
): Promise<AdminPaymentsResponse> {
  if (USE_MOCK) {
    await waitMock(220);
    return {
      success: true,
      payments: [],
      summary: EMPTY_ADMIN_SUMMARY,
      pagination: { page: 1, limit: filters.limit || 25, total: 0, totalPages: 1 },
    };
  }

  const params = new URLSearchParams();
  if (filters.status && filters.status !== "all") params.set("status", filters.status);
  if (filters.flagged === true) params.set("flagged", "true");
  if (filters.userId?.trim()) params.set("userId", filters.userId.trim());
  if (filters.orderId?.trim()) params.set("orderId", filters.orderId.trim());
  if (filters.paymentId?.trim()) params.set("paymentId", filters.paymentId.trim());
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  if (filters.startDate?.trim()) params.set("startDate", filters.startDate.trim());
  if (filters.endDate?.trim()) params.set("endDate", filters.endDate.trim());
  params.set("page", String(filters.page || 1));
  params.set("limit", String(filters.limit || 25));

  const res = await apiRequest(`/api/v1/admin/payments?${params.toString()}`, {
    method: "GET",
  });

  if (!res.ok) {
    throw new Error(
      res.errorMessage || `Unable to load payment ledger (${res.status}).`
    );
  }

  const payments = extractPaymentArray(res.data).map(normalizeAdminPaymentRow);
  const s =
    res.data.summary && typeof res.data.summary === "object"
      ? (res.data.summary as Record<string, unknown>)
      : {};
  const revenuePaise = Number(s.revenuePaise ?? s.totalRevenuePaise ?? 0);
  const baseRevenuePaise = Number(s.baseRevenuePaise ?? 0);
  const gstCollectedPaise = Number(s.gstCollectedPaise ?? 0);
  const refundedPaise = Number(s.refundedPaise ?? 0);

  const summary: AdminPaymentsSummary = {
    totalOrders: Number(s.totalOrders ?? payments.length),
    paid: Number(s.paid ?? s.paidCount ?? 0),
    authorized: Number(s.authorized ?? s.authorizedCount ?? 0),
    failed: Number(s.failed ?? s.failedCount ?? 0),
    refunded: Number(s.refunded ?? s.refundedCount ?? 0),
    disputed: Number(s.disputed ?? s.disputedCount ?? 0),
    flagged: Number(s.flagged ?? s.flaggedCount ?? 0),
    revenuePaise,
    revenueINR: Number(s.revenueINR ?? revenuePaise / 100),
    baseRevenuePaise,
    baseRevenueINR: Number(s.baseRevenueINR ?? baseRevenuePaise / 100),
    gstCollectedPaise,
    gstCollectedINR: Number(s.gstCollectedINR ?? gstCollectedPaise / 100),
    refundedPaise,
    refundedINR: Number(s.refundedINR ?? refundedPaise / 100),
  };

  const p =
    res.data.pagination && typeof res.data.pagination === "object"
      ? (res.data.pagination as Record<string, unknown>)
      : {};
  const page = Math.max(1, Number(p.page ?? filters.page ?? 1));
  const limit = Math.max(1, Number(p.limit ?? filters.limit ?? 25));
  const total = Math.max(0, Number(p.total ?? payments.length));
  const totalPages = Math.max(1, Number(p.totalPages ?? Math.ceil(total / limit)));

  return {
    success: true,
    payments,
    summary,
    pagination: { page, limit, total, totalPages },
  };
}

export async function getAdminPaymentEvents(
  orderId: string
): Promise<PaymentAuditEvent[]> {
  if (USE_MOCK) {
    await waitMock(180);
    return [];
  }

  const res = await apiRequest(
    `/api/v1/admin/payments/${encodeURIComponent(orderId)}/events`,
    { method: "GET" }
  );

  if (!res.ok) {
    throw new Error(
      res.errorMessage || `Unable to load payment timeline (${res.status}).`
    );
  }

  const list =
    (Array.isArray(res.data.events) && res.data.events) ||
    (Array.isArray(res.data.data) && res.data.data) ||
    [];

  return list
    .filter(
      (item): item is Record<string, unknown> =>
        Boolean(item) && typeof item === "object" && !Array.isArray(item)
    )
    .map((ev, idx) => ({
      id:
        (typeof ev.id === "string" && ev.id) ||
        (typeof ev._id === "string" && ev._id) ||
        `evt-${idx}`,
      orderId: typeof ev.orderId === "string" ? ev.orderId : orderId,
      paymentId: typeof ev.paymentId === "string" ? ev.paymentId : undefined,
      severity:
        typeof ev.severity === "string" && ev.severity
          ? ev.severity.toLowerCase()
          : "info",
      source: typeof ev.source === "string" ? ev.source : "system",
      eventType: typeof ev.eventType === "string" ? ev.eventType : "EVENT",
      message: typeof ev.message === "string" ? ev.message : "",
      ip: typeof ev.ip === "string" ? ev.ip : undefined,
      userAgent: typeof ev.userAgent === "string" ? ev.userAgent : undefined,
      webhookEventId:
        typeof ev.webhookEventId === "string" ? ev.webhookEventId : undefined,
      payload:
        ev.payload && typeof ev.payload === "object" && !Array.isArray(ev.payload)
          ? (ev.payload as Record<string, unknown>)
          : null,
      createdAt:
        typeof ev.createdAt === "string" ? ev.createdAt : new Date().toISOString(),
    }));
}

export class BillingAddressRequiredError extends Error {
  code: string;
  constructor(message: string, code = "BILLING_ADDRESS_REQUIRED") {
    super(message);
    this.name = "BillingAddressRequiredError";
    this.code = code;
  }
}

export function isBillingAddressRequiredError(
  err: unknown
): err is BillingAddressRequiredError {
  if (err instanceof BillingAddressRequiredError) return true;
  if (err && typeof err === "object") {
    const code = (err as { code?: unknown }).code;
    if (code === "BILLING_ADDRESS_REQUIRED" || code === "INCOMPLETE_BILLING_ADDRESS") {
      return true;
    }
  }
  return false;
}

export interface InvoiceConfirmationResult {
  confirmed: boolean;
  invoiceNumber?: string;
  invoiceDownloaded?: boolean;
  invoiceDownloadCount?: number;
  invoiceFirstDownloadedAt?: string;
  invoiceLastDownloadedAt?: string;
  billingAddress?: BillingAddress;
  customerGstin?: string;
  message?: string;
}

export async function requestInvoiceConfirmation(
  orderId: string,
  format: "view" | "pdf" | "html" = "view"
): Promise<InvoiceConfirmationResult> {
  if (USE_MOCK) {
    await waitMock(180);
    return {
      confirmed: true,
      invoiceDownloaded: true,
      invoiceDownloadCount: 1,
      invoiceLastDownloadedAt: new Date().toISOString(),
    };
  }

  const res = await apiRequest(
    `/api/v1/payments/${encodeURIComponent(orderId)}/invoice-downloaded`,
    {
      method: "POST",
      body: JSON.stringify({ format }),
    }
  );

  if (!res.ok) {
    const code =
      (typeof res.data?.code === "string" && res.data.code) ||
      (typeof (res.data?.error as Record<string, unknown> | undefined)?.code === "string" &&
        ((res.data.error as Record<string, unknown>).code as string)) ||
      "";
    const msg =
      res.errorMessage ||
      (typeof res.data?.message === "string" && res.data.message.trim()) ||
      "Unable to confirm GST invoice with server.";

    if (
      code === "BILLING_ADDRESS_REQUIRED" ||
      code === "INCOMPLETE_BILLING_ADDRESS" ||
      ((res.status === 400 || res.status === 422) && /billing\s*address/i.test(msg))
    ) {
      throw new BillingAddressRequiredError(msg, code || "BILLING_ADDRESS_REQUIRED");
    }

    throw new Error(msg);
  }

  const d = unwrapPayload(res.data);
  const payObj =
    d.payment && typeof d.payment === "object" && !Array.isArray(d.payment)
      ? (d.payment as Record<string, unknown>)
      : d;
  const invObj =
    d.invoice && typeof d.invoice === "object" && !Array.isArray(d.invoice)
      ? (d.invoice as Record<string, unknown>)
      : null;

  const billingAddress = normalizeBillingAddress(
    res.data.billingAddress ?? d.billingAddress ?? invObj?.billingAddress
  );
  const customerGstinRaw =
    res.data.customerGstin ??
    d.customerGstin ??
    invObj?.customerGstin ??
    d.gstin;

  return {
    confirmed: res.data.success !== false,
    invoiceNumber:
      (typeof invObj?.invoiceNumber === "string" && invObj.invoiceNumber) ||
      (typeof payObj.invoiceNumber === "string" && payObj.invoiceNumber) ||
      (typeof d.invoiceNumber === "string" && d.invoiceNumber) ||
      undefined,
    invoiceDownloaded:
      typeof payObj.invoiceDownloaded === "boolean"
        ? payObj.invoiceDownloaded
        : true,
    invoiceDownloadCount:
      typeof payObj.invoiceDownloadCount === "number"
        ? payObj.invoiceDownloadCount
        : undefined,
    invoiceFirstDownloadedAt:
      typeof payObj.invoiceFirstDownloadedAt === "string"
        ? payObj.invoiceFirstDownloadedAt
        : undefined,
    invoiceLastDownloadedAt:
      typeof payObj.invoiceLastDownloadedAt === "string"
        ? payObj.invoiceLastDownloadedAt
        : undefined,
    billingAddress,
    customerGstin:
      typeof customerGstinRaw === "string" && customerGstinRaw.trim()
        ? customerGstinRaw.trim().toUpperCase()
        : undefined,
    message:
      typeof res.data.message === "string" ? res.data.message.trim() : undefined,
  };
}

export async function reconcileAdminPayment(
  orderId: string
): Promise<ReconcilePaymentResponse> {
  if (USE_MOCK) {
    await waitMock(280);
    return {
      success: true,
      outcome: "pending",
      message: "Demo mode: reconcile skipped.",
      orderId,
    };
  }

  const res = await apiRequest(
    `/api/v1/admin/payments/${encodeURIComponent(orderId)}/reconcile`,
    { method: "POST" }
  );

  if (!res.ok) {
    throw new Error(
      res.errorMessage || `Unable to reconcile order (${res.status}).`
    );
  }

  const d = unwrapPayload(res.data);
  const outcome =
    (typeof d.outcome === "string" && d.outcome.toLowerCase()) ||
    (typeof res.data.outcome === "string" && res.data.outcome.toLowerCase()) ||
    (typeof d.status === "string" && d.status.toLowerCase()) ||
    "pending";

  return {
    success: res.data.success !== false,
    outcome,
    message:
      (typeof res.data.message === "string" && res.data.message.trim()) ||
      (typeof d.message === "string" && d.message.trim()) ||
      `Reconciled status: ${outcome}`,
    orderId: typeof d.orderId === "string" ? d.orderId : orderId,
    paymentId: typeof d.paymentId === "string" ? d.paymentId : undefined,
    status: typeof d.status === "string" ? d.status : outcome,
    hasActiveSubscription:
      typeof d.hasActiveSubscription === "boolean"
        ? d.hasActiveSubscription
        : undefined,
  };
}
