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

function unwrapPayload(raw: Record<string, unknown>): Record<string, unknown> {
  if (raw.data && typeof raw.data === "object" && !Array.isArray(raw.data)) {
    return raw.data as Record<string, unknown>;
  }
  return raw;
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
  return {
    success: res.data.success !== false,
    message:
      (typeof res.data.message === "string" && res.data.message.trim()) ||
      (typeof body.message === "string" && body.message.trim()) ||
      "Payment verified! JervixMail Pro is now active.",
    plan: typeof body.plan === "string" ? body.plan : undefined,
    subscriptionStatus:
      typeof body.subscriptionStatus === "string" ? body.subscriptionStatus : undefined,
    planStartedAt: typeof body.planStartedAt === "string" ? body.planStartedAt : undefined,
    planValidTill: typeof body.planValidTill === "string" ? body.planValidTill : undefined,
    hasActiveSubscription:
      typeof body.hasActiveSubscription === "boolean"
        ? body.hasActiveSubscription
        : undefined,
  };
}
