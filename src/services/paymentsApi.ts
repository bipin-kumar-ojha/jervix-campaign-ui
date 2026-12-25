import { apiRequest, USE_MOCK, waitMock } from "./httpClient";
import type { RazorpaySuccessResponse } from "../utils/loadRazorpay";

export interface CreateOrderResponse {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
  plan?: string;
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
  currency: string;
  status: PaymentRecordStatus;
  method?: string;
  createdAt: string;
  paidAt?: string;
  planStartedAt?: string;
  planValidTill?: string;
  failureReason?: string;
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

  const amountRupeesRaw = raw.amountInRupees ?? raw.amountRupees;
  const rawAmount = Number(raw.amount ?? 0);
  let amountPaise = 49900;
  if (amountRupeesRaw !== undefined && Number.isFinite(Number(amountRupeesRaw))) {
    amountPaise = Math.round(Number(amountRupeesRaw) * 100);
  } else if (Number.isFinite(rawAmount) && rawAmount > 0) {
    amountPaise = rawAmount >= 10000 ? rawAmount : Math.round(rawAmount * 100);
  }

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
  };
}

export function formatPaymentAmount(amountPaise: number, currency = "INR"): string {
  const value = amountPaise / 100;
  if (currency.toUpperCase() === "INR") {
    return `₹${value.toLocaleString("en-IN", {
      minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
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
      amount: 49900,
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
  const amount = Number(body.amount ?? res.data.amount ?? 49900);
  const currency =
    (typeof body.currency === "string" && body.currency) ||
    (typeof res.data.currency === "string" && res.data.currency) ||
    "INR";

  if (!orderId || !keyId) {
    throw new Error("Payment order response is missing Razorpay orderId or keyId.");
  }

  return {
    orderId,
    amount: Number.isFinite(amount) && amount > 0 ? amount : 49900,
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
      amountPaise: 49900,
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
