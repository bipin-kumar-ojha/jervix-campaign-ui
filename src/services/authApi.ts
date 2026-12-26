import {
  apiRequest,
  clearStoredSession,
  getStoredSessionRaw,
  notifyAuthChange,
  SESSION_STORAGE_KEY,
  USE_MOCK,
  waitMock,
} from "./httpClient";

export const SUPER_ADMIN_EMAIL = "info@jervix.com";

export interface UserPaymentRecord {
  id: string;
  orderId: string;
  paymentId?: string;
  plan?: string;
  amount: number;
  baseAmount?: number;
  gstRatePercent?: number;
  gstAmount?: number;
  currency: string;
  status: string;
  method?: string;
  paidAt?: string;
  planStartedAt?: string;
  planValidTill?: string;
  failureReason?: string;
  createdAt?: string;
}

export interface UserPaymentSummary {
  totalPayments: number;
  paidCount: number;
  failedCount: number;
  totalAmountPaid: number;
  totalAmountPaidINR: number;
  lastPayment?: UserPaymentRecord | null;
}

export interface AdminUsersSummary {
  totalUsers: number;
  pendingApproval: number;
  approvedUsers: number;
  rejectedUsers: number;
  activeSubscriptions: number;
  expiredSubscriptions: number;
  totalRevenuePaise: number;
  totalRevenueINR: number;
}

export interface BillingAddress {
  line1: string;
  city: string;
  state: string;
  stateCode: string;
  pincode: string;
}

export function normalizeBillingAddress(raw: unknown): BillingAddress | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const pick = (keys: string[]) => {
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === "string" && v.trim()) return v.trim();
      if (typeof v === "number" && Number.isFinite(v)) return String(v);
    }
    return "";
  };
  const line1 = pick(["line1", "addressLine1", "line_1", "street", "address"]);
  const city = pick(["city", "district", "town"]);
  const state = pick(["state", "stateName", "state_name"]);
  const rawStateCode = pick(["stateCode", "state_code", "gstStateCode", "code"])
    .replace(/\D/g, "")
    .slice(0, 2);
  const stateCode = rawStateCode.length === 1 ? `0${rawStateCode}` : rawStateCode;
  const pincode = pick(["pincode", "pinCode", "pin_code", "postalCode", "postal_code", "zip"])
    .replace(/\D/g, "")
    .slice(0, 6);
  if (!line1 && !city && !state && !stateCode && !pincode) return undefined;
  return { line1, city, state, stateCode, pincode };
}

export function isBillingAddressComplete(addr?: Partial<BillingAddress> | null): boolean {
  if (!addr) return false;
  const line1 = (addr.line1 || "").trim();
  const city = (addr.city || "").trim();
  const state = (addr.state || "").trim();
  const stateCode = (addr.stateCode || "").trim();
  const pincode = (addr.pincode || "").trim();
  return (
    line1.length >= 3 &&
    city.length >= 2 &&
    state.length >= 2 &&
    /^[0-9]{2}$/.test(stateCode) &&
    /^[1-9][0-9]{5}$/.test(pincode)
  );
}

export function formatBillingAddress(addr?: Partial<BillingAddress> | null): string {
  if (!addr) return "";
  const parts: string[] = [];
  if (addr.line1?.trim()) parts.push(addr.line1.trim());
  const cityState = [
    addr.city?.trim(),
    addr.state?.trim()
      ? `${addr.state.trim()}${addr.stateCode?.trim() ? ` (${addr.stateCode.trim()})` : ""}`
      : "",
  ].filter(Boolean);
  if (cityState.length) parts.push(cityState.join(", "));
  const base = parts.join(", ");
  if (addr.pincode?.trim()) {
    return base ? `${base} - ${addr.pincode.trim()}` : addr.pincode.trim();
  }
  return base;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  companyName: string;
  role: string;
  isSuperAdmin?: boolean;
  isProtected?: boolean;
  isActive?: boolean;
  organizationId?: string;
  approvalStatus?: string;
  approvedAt?: string;
  approvedBy?: string;
  lastLoginAt?: string;
  plan?: string;
  subscriptionStatus?: string;
  planStartedAt?: string;
  planValidTill?: string;
  hasActiveSubscription?: boolean;
  razorpayCustomerId?: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  isWarmup?: boolean;
  warmupDays?: number;
  warmupDailyLimit?: number;
  warmupEndsAt?: string | null;
  paymentSummary?: UserPaymentSummary;
  payments?: UserPaymentRecord[];
  defaultSenderName?: string;
  defaultSenderEmail?: string;
  billingAddress?: BillingAddress;
  customerGstin?: string;
  billingProfileComplete?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export function isSuperAdminAccount(user?: Partial<AuthUser> | null): boolean {
  if (!user) return false;
  if (user.isSuperAdmin === true) return true;
  if (typeof user.email === "string" && user.email.trim().toLowerCase() === SUPER_ADMIN_EMAIL) {
    return true;
  }
  return isSuperAdminRole(user.role);
}

export function computeHasActiveSubscription(
  rawHasActive: boolean | undefined,
  subscriptionStatus: string | undefined,
  planValidTill: string | undefined
): boolean {
  if (typeof rawHasActive === "boolean") return rawHasActive;
  if (subscriptionStatus === "active") {
    if (!planValidTill) return true;
    const validMs = new Date(planValidTill).getTime();
    return Number.isNaN(validMs) ? true : validMs > Date.now();
  }
  return false;
}

export function getPostAuthRoute(user?: Partial<AuthUser> | null): string {
  if (!user) return "/login";
  if (isSuperAdminAccount(user)) return "/dashboard";
  if (user.approvalStatus !== "approved") return "/under-review";
  if (!user.hasActiveSubscription) return "/billing";
  return "/dashboard";
}

export function isSuperAdminRole(role?: string): boolean {
  if (!role) return false;
  const normalized = role.trim().toLowerCase().replace(/[\s_-]+/g, "");
  return (
    normalized === "superadmin" ||
    normalized === "superadministrator" ||
    normalized === "rootadmin"
  );
}

export function isProtectedSuperAdmin(user?: Partial<AuthUser> | null): boolean {
  if (!user) return false;
  if (user.isSuperAdmin === true || user.isProtected === true) return true;
  return isSuperAdminRole(user.role);
}

export interface RegisterResult {
  status: "pending" | "approved";
  message: string;
  email: string;
  name: string;
  companyName: string;
}

export interface AuthSession {
  token: string | null;
  user: AuthUser;
  loggedInAt: string;
  rememberMe: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface RegisterPayload {
  name: string;
  companyName: string;
  email: string;
  password: string;
}

export interface UpdateProfilePayload {
  name: string;
  companyName: string;
  defaultSenderName?: string;
  defaultSenderEmail?: string;
  billingAddress?: BillingAddress;
  customerGstin?: string;
  gstin?: string;
}

const MOCK_USERS_KEY = "jervix_campaign_mock_users_v1";

interface MockUserRecord extends AuthUser {
  password: string;
}

function readMockUsers(): MockUserRecord[] {
  try {
    const raw = window.localStorage.getItem(MOCK_USERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeMockUsers(users: MockUserRecord[]) {
  try {
    window.localStorage.setItem(MOCK_USERS_KEY, JSON.stringify(users));
  } catch {
    // Ignore storage quota errors
  }
}

export function getSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  const stored = getStoredSessionRaw();
  if (!stored) return null;

  try {
    const parsed = JSON.parse(stored.raw) as Partial<AuthSession> | null;
    const email = parsed?.user?.email?.trim().toLowerCase();
    if (!email) {
      window.localStorage.removeItem(SESSION_STORAGE_KEY);
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }

    return {
      token: typeof parsed?.token === "string" && parsed.token ? parsed.token : null,
      user: {
        ...parsed?.user,
        id: parsed?.user?.id || `usr-${email}`,
        name: parsed?.user?.name || email.split("@")[0],
        email,
        companyName: parsed?.user?.companyName || "My Workspace",
        role: parsed?.user?.role || "owner",
        isSuperAdmin: parsed?.user?.isSuperAdmin,
        isProtected: parsed?.user?.isProtected,
        approvalStatus: parsed?.user?.approvalStatus,
        plan: parsed?.user?.plan,
        subscriptionStatus: parsed?.user?.subscriptionStatus,
        planStartedAt: parsed?.user?.planStartedAt,
        planValidTill: parsed?.user?.planValidTill,
        hasActiveSubscription: parsed?.user?.hasActiveSubscription,
        defaultSenderName:
          parsed?.user?.defaultSenderName ||
          parsed?.user?.companyName ||
          parsed?.user?.name ||
          "Campaign Team",
        defaultSenderEmail: parsed?.user?.defaultSenderEmail || email,
        billingAddress: normalizeBillingAddress(parsed?.user?.billingAddress),
        customerGstin:
          typeof parsed?.user?.customerGstin === "string" &&
          parsed.user.customerGstin.trim()
            ? parsed.user.customerGstin.trim().toUpperCase()
            : undefined,
        billingProfileComplete:
          typeof parsed?.user?.billingProfileComplete === "boolean"
            ? parsed.user.billingProfileComplete
            : undefined,
        createdAt: parsed?.user?.createdAt,
      },
      loggedInAt: parsed?.loggedInAt || new Date().toISOString(),
      rememberMe:
        typeof parsed?.rememberMe === "boolean" ? parsed.rememberMe : stored.persistent,
    };
  } catch {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    return null;
  }
}

export function saveSession(session: AuthSession) {
  if (typeof window === "undefined") return;
  const serialized = JSON.stringify(session);
  if (session.rememberMe) {
    window.localStorage.setItem(SESSION_STORAGE_KEY, serialized);
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } else {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, serialized);
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  }
  notifyAuthChange();
}

export function clearSession() {
  clearStoredSession();
}

function parseOptionalNumber(val: unknown): number | null {
  if (val === undefined || val === null || val === "") return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function normalizeUserPayment(raw: unknown, idx: number): UserPaymentRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const orderId =
    (typeof r.orderId === "string" && r.orderId) ||
    (typeof r.razorpayOrderId === "string" && r.razorpayOrderId) ||
    (typeof r.razorpay_order_id === "string" && r.razorpay_order_id) ||
    `order-${idx}`;
  const parsedAmt = parseOptionalNumber(r.amount);
  const amount = parsedAmt !== null && parsedAmt >= 0 ? Math.round(parsedAmt) : 0;
  const rawPricing =
    r.pricing && typeof r.pricing === "object" && !Array.isArray(r.pricing)
      ? (r.pricing as Record<string, unknown>)
      : null;
  const parsedGst = parseOptionalNumber(r.gstAmount ?? rawPricing?.gstAmount);
  const parsedGstRate = parseOptionalNumber(
    r.gstRatePercent ?? rawPricing?.gstRatePercent
  );
  const parsedBase = parseOptionalNumber(r.baseAmount ?? rawPricing?.baseAmount);
  const gstAmount =
    parsedGst !== null
      ? Math.max(0, Math.round(parsedGst))
      : amount === 58882
        ? 8982
        : 0;
  const gstRatePercent =
    parsedGstRate !== null
      ? Math.max(0, parsedGstRate)
      : gstAmount > 0
        ? 18
        : 0;
  const baseAmount =
    parsedBase !== null && parsedBase >= 0
      ? Math.round(parsedBase)
      : Math.max(0, amount - gstAmount);

  return {
    id:
      (typeof r.id === "string" && r.id) ||
      (typeof r._id === "string" && r._id) ||
      orderId,
    orderId,
    paymentId:
      (typeof r.paymentId === "string" && r.paymentId) ||
      (typeof r.razorpayPaymentId === "string" && r.razorpayPaymentId) ||
      undefined,
    plan: typeof r.plan === "string" ? r.plan : undefined,
    amount,
    baseAmount,
    gstRatePercent,
    gstAmount,
    currency: typeof r.currency === "string" && r.currency ? r.currency.toUpperCase() : "INR",
    status: typeof r.status === "string" && r.status ? r.status.toLowerCase() : "created",
    method: typeof r.method === "string" && r.method ? r.method : undefined,
    paidAt: typeof r.paidAt === "string" && r.paidAt ? r.paidAt : undefined,
    planStartedAt:
      typeof r.planStartedAt === "string" && r.planStartedAt ? r.planStartedAt : undefined,
    planValidTill:
      typeof r.planValidTill === "string" && r.planValidTill ? r.planValidTill : undefined,
    failureReason:
      typeof r.failureReason === "string" && r.failureReason ? r.failureReason : undefined,
    createdAt: typeof r.createdAt === "string" && r.createdAt ? r.createdAt : undefined,
  };
}

function normalizeUserPaymentSummary(
  raw: unknown,
  payments: UserPaymentRecord[]
): UserPaymentSummary {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    const s = raw as Record<string, unknown>;
    const totalAmountPaid = Number(s.totalAmountPaid ?? 0);
    const totalAmountPaidINR = Number(
      s.totalAmountPaidINR ?? (Number.isFinite(totalAmountPaid) ? totalAmountPaid / 100 : 0)
    );
    const lastPayment = normalizeUserPayment(s.lastPayment, 0);
    return {
      totalPayments: Number(s.totalPayments ?? payments.length),
      paidCount: Number(s.paidCount ?? 0),
      failedCount: Number(s.failedCount ?? 0),
      totalAmountPaid: Number.isFinite(totalAmountPaid) ? totalAmountPaid : 0,
      totalAmountPaidINR: Number.isFinite(totalAmountPaidINR) ? totalAmountPaidINR : 0,
      lastPayment: lastPayment || payments[0] || null,
    };
  }

  const paid = payments.filter((p) => p.status === "paid" || p.status === "captured");
  const failed = payments.filter((p) => p.status === "failed");
  const totalAmountPaid = paid.reduce((sum, p) => sum + (p.amount || 0), 0);
  return {
    totalPayments: payments.length,
    paidCount: paid.length,
    failedCount: failed.length,
    totalAmountPaid,
    totalAmountPaidINR: Math.round((totalAmountPaid / 100) * 100) / 100,
    lastPayment: payments[0] || null,
  };
}

function normalizeUser(
  raw: Record<string, unknown> | null,
  fallback: { email: string; name?: string; companyName?: string }
): AuthUser {
  const email =
    typeof raw?.email === "string" && raw.email.trim()
      ? raw.email.trim().toLowerCase()
      : fallback.email.trim().toLowerCase();

  const companyName =
    (typeof raw?.companyName === "string" && raw.companyName.trim()) ||
    (typeof raw?.organizationName === "string" && raw.organizationName.trim()) ||
    (typeof raw?.businessName === "string" && raw.businessName.trim()) ||
    fallback.companyName ||
    "My Workspace";

  const name =
    (typeof raw?.name === "string" && raw.name.trim()) ||
    fallback.name ||
    email.split("@")[0];

  const rolesArr = Array.isArray(raw?.roles)
    ? raw.roles.filter((r): r is string => typeof r === "string")
    : [];
  const rawRoleStr =
    (typeof raw?.role === "string" && raw.role.trim()) ||
    (typeof raw?.userRole === "string" && raw.userRole.trim()) ||
    (typeof raw?.accountType === "string" && raw.accountType.trim()) ||
    (rolesArr.find((r) => isSuperAdminRole(r)) || rolesArr[0] || "");
  const isSuper =
    typeof raw?.isSuperAdmin === "boolean"
      ? raw.isSuperAdmin
      : typeof raw?.is_super_admin === "boolean"
        ? raw.is_super_admin
        : raw?.superAdmin === true ||
          isSuperAdminRole(rawRoleStr) ||
          rolesArr.some((r) => isSuperAdminRole(r));
  const isProtected = isSuper || raw?.isProtected === true || raw?.protected === true;

  const rawApproval =
    typeof raw?.approvalStatus === "string"
      ? raw.approvalStatus.trim().toLowerCase()
      : typeof raw?.status === "string"
        ? raw.status.trim().toLowerCase()
        : raw?.isApproved === false
          ? "pending"
          : raw?.isApproved === true
            ? "approved"
            : undefined;

  const plan =
    typeof raw?.plan === "string" && raw.plan.trim()
      ? raw.plan.trim().toLowerCase()
      : undefined;
  const subscriptionStatus =
    typeof raw?.subscriptionStatus === "string" && raw.subscriptionStatus.trim()
      ? raw.subscriptionStatus.trim().toLowerCase()
      : undefined;
  const planStartedAt =
    typeof raw?.planStartedAt === "string" && raw.planStartedAt.trim()
      ? raw.planStartedAt.trim()
      : undefined;
  const planValidTill =
    typeof raw?.planValidTill === "string" && raw.planValidTill.trim()
      ? raw.planValidTill.trim()
      : undefined;
  const hasActiveSubscription = computeHasActiveSubscription(
    typeof raw?.hasActiveSubscription === "boolean"
      ? raw.hasActiveSubscription
      : undefined,
    subscriptionStatus,
    planValidTill
  );

  const payments = Array.isArray(raw?.payments)
    ? raw.payments
        .map(normalizeUserPayment)
        .filter((p): p is UserPaymentRecord => p !== null)
    : [];
  const paymentSummary =
    raw?.paymentSummary !== undefined || payments.length > 0
      ? normalizeUserPaymentSummary(raw?.paymentSummary, payments)
      : undefined;

  const pickOptStr = (key: string): string | undefined => {
    const v = raw?.[key];
    return typeof v === "string" && v.trim() ? v.trim() : undefined;
  };
  const pickOptNum = (key: string): number | undefined => {
    const v = raw?.[key];
    if (typeof v === "number" && Number.isFinite(v)) return v;
    return undefined;
  };

  return {
    id:
      (typeof raw?._id === "string" && raw._id) ||
      (typeof raw?.id === "string" && raw.id) ||
      `usr-${Date.now()}`,
    name,
    email,
    companyName,
    role: rawRoleStr || "owner",
    isSuperAdmin: isSuper || email === SUPER_ADMIN_EMAIL || undefined,
    isProtected: isProtected || email === SUPER_ADMIN_EMAIL || undefined,
    isActive: typeof raw?.isActive === "boolean" ? raw.isActive : undefined,
    organizationId: pickOptStr("organizationId") || pickOptStr("orgId"),
    approvalStatus: rawApproval,
    approvedAt: pickOptStr("approvedAt"),
    approvedBy: pickOptStr("approvedBy"),
    lastLoginAt: pickOptStr("lastLoginAt"),
    plan,
    subscriptionStatus,
    planStartedAt,
    planValidTill,
    hasActiveSubscription,
    razorpayCustomerId: pickOptStr("razorpayCustomerId"),
    razorpayOrderId: pickOptStr("razorpayOrderId"),
    razorpayPaymentId: pickOptStr("razorpayPaymentId"),
    isWarmup: typeof raw?.isWarmup === "boolean" ? raw.isWarmup : undefined,
    warmupDays: pickOptNum("warmupDays"),
    warmupDailyLimit: pickOptNum("warmupDailyLimit"),
    warmupEndsAt:
      typeof raw?.warmupEndsAt === "string" && raw.warmupEndsAt.trim()
        ? raw.warmupEndsAt.trim()
        : raw?.warmupEndsAt === null
          ? null
          : undefined,
    paymentSummary,
    payments: payments.length > 0 ? payments : Array.isArray(raw?.payments) ? [] : undefined,
    defaultSenderName:
      (typeof raw?.defaultSenderName === "string" && raw.defaultSenderName.trim()) ||
      companyName,
    defaultSenderEmail:
      (typeof raw?.defaultSenderEmail === "string" && raw.defaultSenderEmail.trim()) ||
      email,
    billingAddress: normalizeBillingAddress(
      raw?.billingAddress ??
        raw?.billing_address ??
        raw?.billingDetails ??
        (raw?.organization && typeof raw.organization === "object"
          ? (raw.organization as Record<string, unknown>).billingAddress
          : undefined)
    ),
    customerGstin: (
      pickOptStr("customerGstin") ||
      pickOptStr("gstin") ||
      pickOptStr("billingGstin") ||
      pickOptStr("customer_gstin") ||
      pickOptStr("billing_gstin")
    )?.toUpperCase(),
    billingProfileComplete:
      typeof raw?.billingProfileComplete === "boolean"
        ? raw.billingProfileComplete
        : undefined,
    createdAt:
      typeof raw?.createdAt === "string" ? raw.createdAt : new Date().toISOString(),
    updatedAt: pickOptStr("updatedAt"),
  };
}

function extractAuthPayload(
  payload: Record<string, unknown>,
  fallback: { email: string; name?: string; companyName?: string }
): { token: string | null; user: AuthUser } {
  const nested =
    payload.data && typeof payload.data === "object" && !Array.isArray(payload.data)
      ? (payload.data as Record<string, unknown>)
      : null;

  const rawToken =
    payload.token ||
    payload.accessToken ||
    nested?.token ||
    nested?.accessToken ||
    null;

  const nestedLooksLikeUser =
    nested &&
    (typeof nested.email === "string" ||
      typeof nested._id === "string" ||
      typeof nested.id === "string" ||
      nested.billingAddress !== undefined);

  const rawUser =
    (payload.user && typeof payload.user === "object" && !Array.isArray(payload.user)
      ? (payload.user as Record<string, unknown>)
      : null) ||
    (nested?.user && typeof nested.user === "object" && !Array.isArray(nested.user)
      ? (nested.user as Record<string, unknown>)
      : null) ||
    (nestedLooksLikeUser ? nested : null) ||
    (typeof payload.email === "string" || payload.billingAddress !== undefined
      ? payload
      : null);

  return {
    token: typeof rawToken === "string" && rawToken.length > 0 ? rawToken : null,
    user: normalizeUser(rawUser, fallback),
  };
}

export async function loginUser(payload: LoginPayload): Promise<AuthSession> {
  const normalizedEmail = payload.email.trim().toLowerCase();
  const rememberMe = payload.rememberMe !== false;
  if (!normalizedEmail || !payload.password) {
    throw new Error("Please enter both email and password.");
  }

  if (USE_MOCK) {
    await waitMock(320);
    const users = readMockUsers();
    const matched = users.find((u) => u.email === normalizedEmail);
    if (!matched || matched.password !== payload.password) {
      throw new Error(
        "Invalid email or password. Register a new account first if you haven't yet."
      );
    }
    if (matched.approvalStatus === "pending") {
      throw new Error(
        "Your account is under review. Please check your email later for approval confirmation, then come back and log in."
      );
    }
    if (matched.approvalStatus === "rejected") {
      throw new Error(
        "Your registration was not approved. Please contact support for assistance."
      );
    }
    const { password: _, ...safeUser } = matched;
    void _;
    // In demo mode, default new approved non-superadmin users to unpaid until they activate Pro on /billing
    const nextUser: AuthUser = {
      ...safeUser,
      approvalStatus: safeUser.approvalStatus || "approved",
      hasActiveSubscription: isSuperAdminAccount(safeUser)
        ? true
        : Boolean(safeUser.hasActiveSubscription),
    };
    const session: AuthSession = {
      token: `mock-token-${Date.now()}`,
      user: nextUser,
      loggedInAt: new Date().toISOString(),
      rememberMe,
    };
    saveSession(session);
    return session;
  }

  const res = await apiRequest(
    "/api/v1/auth/login",
    {
      method: "POST",
      body: JSON.stringify({
        email: normalizedEmail,
        password: payload.password,
        rememberMe,
      }),
    },
    { auth: false }
  );

  if (!res.ok) {
    throw new Error(res.errorMessage || "Invalid email or password.");
  }

  const { token, user } = extractAuthPayload(res.data, { email: normalizedEmail });

  const session: AuthSession = {
    token,
    user,
    loggedInAt: new Date().toISOString(),
    rememberMe,
  };

  saveSession(session);
  return session;
}

export async function registerUser(payload: RegisterPayload): Promise<RegisterResult> {
  const name = payload.name.trim();
  const companyName = payload.companyName.trim();
  const normalizedEmail = payload.email.trim().toLowerCase();

  if (!name) throw new Error("Full name is required.");
  if (!companyName) throw new Error("Company or workspace name is required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new Error("Please enter a valid work email address.");
  }
  if (payload.password.length < 8) {
    throw new Error("Password must be at least 8 characters long.");
  }

  const defaultPendingMessage =
    "Your account is under review. Please check your email later for confirmation, then come back and log in once approved.";

  if (USE_MOCK) {
    await waitMock(400);
    const users = readMockUsers();
    if (users.some((u) => u.email === normalizedEmail)) {
      throw new Error("An account with this email already exists. Please sign in instead.");
    }
    const created: MockUserRecord = {
      id: `usr-${Date.now()}`,
      name,
      email: normalizedEmail,
      companyName,
      role: "owner",
      approvalStatus: "pending",
      defaultSenderName: companyName,
      defaultSenderEmail: normalizedEmail,
      createdAt: new Date().toISOString(),
      password: payload.password,
    };
    writeMockUsers([created, ...users]);
    return {
      status: "pending",
      message: defaultPendingMessage,
      email: normalizedEmail,
      name,
      companyName,
    };
  }

  const res = await apiRequest(
    "/api/v1/auth/register",
    {
      method: "POST",
      body: JSON.stringify({
        name,
        companyName,
        organizationName: companyName,
        email: normalizedEmail,
        password: payload.password,
      }),
    },
    { auth: false }
  );

  if (!res.ok) {
    throw new Error(res.errorMessage || "Unable to create account. Please try again.");
  }

  // Never create an authenticated session immediately after registration.
  // Accounts stay under review until approved by an admin.
  clearSession();

  const serverMessage =
    typeof res.data.message === "string" &&
    res.data.message.toLowerCase().includes("review")
      ? res.data.message.trim()
      : defaultPendingMessage;

  return {
    status: "pending",
    message: serverMessage,
    email: normalizedEmail,
    name,
    companyName,
  };
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const existing = getSession();
  if (!existing) return null;

  if (USE_MOCK) {
    return existing.user;
  }

  try {
    const res = await apiRequest("/api/v1/auth/me", { method: "GET" });
    if (!res.ok) return existing.user;

    const { user } = extractAuthPayload(res.data, {
      email: existing.user.email,
      name: existing.user.name,
      companyName: existing.user.companyName,
    });

    const mergedUser: AuthUser = {
      ...user,
      billingAddress: user.billingAddress ?? existing.user.billingAddress,
      customerGstin: user.customerGstin ?? existing.user.customerGstin,
    };

    const updated: AuthSession = {
      ...existing,
      user: mergedUser,
    };
    saveSession(updated);
    return mergedUser;
  } catch {
    return getSession()?.user || null;
  }
}

export function applyMockSubscriptionActivation(patch: {
  plan?: string;
  subscriptionStatus?: string;
  planStartedAt?: string;
  planValidTill?: string;
  hasActiveSubscription?: boolean;
}) {
  const existing = getSession();
  if (!existing) return;
  const nextUser: AuthUser = {
    ...existing.user,
    approvalStatus: existing.user.approvalStatus || "approved",
    plan: patch.plan || "pro_499",
    subscriptionStatus: patch.subscriptionStatus || "active",
    planStartedAt: patch.planStartedAt || new Date().toISOString(),
    planValidTill:
      patch.planValidTill ||
      new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    hasActiveSubscription: patch.hasActiveSubscription !== false,
  };
  saveSession({ ...existing, user: nextUser });
  if (USE_MOCK) {
    const users = readMockUsers().map((u) =>
      u.email === existing.user.email ? { ...u, ...nextUser } : u
    );
    writeMockUsers(users);
  }
}

export async function updateUserProfile(
  payload: UpdateProfilePayload
): Promise<AuthUser> {
  const existing = getSession();
  if (!existing) {
    throw new Error("You must be signed in to update your profile.");
  }

  if (isProtectedSuperAdmin(existing.user)) {
    throw new Error(
      "Super Admin account is protected and cannot be modified."
    );
  }

  const normalizedGstin = (payload.customerGstin ?? payload.gstin ?? "")
    .trim()
    .toUpperCase();
  const normalizedAddress = payload.billingAddress
    ? {
        line1: payload.billingAddress.line1.trim(),
        city: payload.billingAddress.city.trim(),
        state: payload.billingAddress.state.trim(),
        stateCode: payload.billingAddress.stateCode.trim(),
        pincode: payload.billingAddress.pincode.trim(),
      }
    : undefined;

  const nextUser: AuthUser = {
    ...existing.user,
    name: payload.name.trim() || existing.user.name,
    companyName: payload.companyName.trim() || existing.user.companyName,
    defaultSenderName:
      payload.defaultSenderName?.trim() || existing.user.defaultSenderName,
    defaultSenderEmail:
      payload.defaultSenderEmail?.trim() || existing.user.defaultSenderEmail,
    billingAddress:
      normalizedAddress !== undefined
        ? normalizeBillingAddress(normalizedAddress)
        : existing.user.billingAddress,
    customerGstin:
      payload.customerGstin !== undefined || payload.gstin !== undefined
        ? normalizedGstin || undefined
        : existing.user.customerGstin,
  };

  if (USE_MOCK) {
    await waitMock(220);
    const users = readMockUsers().map((u) =>
      u.email === existing.user.email ? { ...u, ...nextUser } : u
    );
    writeMockUsers(users);
    saveSession({ ...existing, user: nextUser });
    return nextUser;
  }

  const requestBody: Record<string, unknown> = {
    name: nextUser.name,
    companyName: nextUser.companyName,
    defaultSenderName: nextUser.defaultSenderName,
    defaultSenderEmail: nextUser.defaultSenderEmail,
  };
  if (normalizedAddress !== undefined) {
    requestBody.billingAddress = normalizedAddress;
  }
  if (payload.customerGstin !== undefined || payload.gstin !== undefined) {
    requestBody.customerGstin = normalizedGstin || "";
    requestBody.gstin = normalizedGstin || "";
  }

  const res = await apiRequest("/api/v1/auth/profile", {
    method: "PUT",
    body: JSON.stringify(requestBody),
  });

  if (!res.ok) {
    if (res.status === 404 || res.status === 405) {
      // Allow local sender defaults persistence if backend doesn't yet expose /profile
      saveSession({ ...existing, user: nextUser });
      return nextUser;
    }
    throw new Error(res.errorMessage || "Unable to update profile.");
  }

  const { user } = extractAuthPayload(res.data, {
    email: nextUser.email,
    name: nextUser.name,
    companyName: nextUser.companyName,
  });

  const mergedUser: AuthUser = {
    ...user,
    billingAddress: user.billingAddress ?? nextUser.billingAddress,
    customerGstin: user.customerGstin ?? nextUser.customerGstin,
  };

  saveSession({ ...existing, user: mergedUser });
  return mergedUser;
}

export async function logoutUser(): Promise<void> {
  try {
    if (!USE_MOCK && getSession()) {
      await apiRequest("/api/v1/auth/logout", { method: "POST" }).catch(() => null);
    }
  } finally {
    clearSession();
  }
}

export interface RegisteredUsersResult {
  users: AuthUser[];
  summary: AdminUsersSummary;
  storageMode: "api" | "local";
}

function buildAdminSummary(
  users: AuthUser[],
  rawSummary?: unknown
): AdminUsersSummary {
  if (rawSummary && typeof rawSummary === "object" && !Array.isArray(rawSummary)) {
    const s = rawSummary as Record<string, unknown>;
    const totalRevenuePaise = Number(s.totalRevenuePaise ?? 0);
    const totalRevenueINR = Number(
      s.totalRevenueINR ?? (Number.isFinite(totalRevenuePaise) ? totalRevenuePaise / 100 : 0)
    );
    return {
      totalUsers: Number(s.totalUsers ?? users.length),
      pendingApproval: Number(s.pendingApproval ?? 0),
      approvedUsers: Number(s.approvedUsers ?? 0),
      rejectedUsers: Number(s.rejectedUsers ?? 0),
      activeSubscriptions: Number(s.activeSubscriptions ?? 0),
      expiredSubscriptions: Number(s.expiredSubscriptions ?? 0),
      totalRevenuePaise: Number.isFinite(totalRevenuePaise) ? totalRevenuePaise : 0,
      totalRevenueINR: Number.isFinite(totalRevenueINR) ? totalRevenueINR : 0,
    };
  }

  let pendingApproval = 0;
  let approvedUsers = 0;
  let rejectedUsers = 0;
  let activeSubscriptions = 0;
  let expiredSubscriptions = 0;
  let totalRevenuePaise = 0;

  for (const u of users) {
    const st = (u.approvalStatus || "approved").toLowerCase();
    if (st === "pending") pendingApproval += 1;
    else if (st === "rejected") rejectedUsers += 1;
    else approvedUsers += 1;

    if (!isProtectedSuperAdmin(u)) {
      if (u.hasActiveSubscription) activeSubscriptions += 1;
      else if (u.planValidTill || u.subscriptionStatus === "expired") {
        expiredSubscriptions += 1;
      }
    }
    totalRevenuePaise += u.paymentSummary?.totalAmountPaid || 0;
  }

  return {
    totalUsers: users.length,
    pendingApproval,
    approvedUsers,
    rejectedUsers,
    activeSubscriptions,
    expiredSubscriptions,
    totalRevenuePaise,
    totalRevenueINR: Math.round((totalRevenuePaise / 100) * 100) / 100,
  };
}

function stripPassword(record: MockUserRecord): AuthUser {
  const { password: _unused, ...user } = record;
  void _unused;
  return user;
}

function extractUsersList(data: Record<string, unknown>): Record<string, unknown>[] {
  const candidate =
    (Array.isArray(data.users) && data.users) ||
    (Array.isArray(data.data) && data.data) ||
    (Array.isArray(data.items) && data.items) ||
    (data.data &&
    typeof data.data === "object" &&
    !Array.isArray(data.data) &&
    Array.isArray((data.data as Record<string, unknown>).users)
      ? ((data.data as Record<string, unknown>).users as unknown[])
      : null) ||
    (data.data &&
    typeof data.data === "object" &&
    !Array.isArray(data.data) &&
    Array.isArray((data.data as Record<string, unknown>).items)
      ? ((data.data as Record<string, unknown>).items as unknown[])
      : null) ||
    [];
  return candidate.filter(
    (item): item is Record<string, unknown> =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item)
  );
}

function getLocalRegisteredUsers(): AuthUser[] {
  const stored = readMockUsers().map(stripPassword);
  const current = getSession()?.user;
  if (current && !stored.some((u) => u.email === current.email)) {
    return [
      { ...current, approvalStatus: current.approvalStatus || "approved" },
      ...stored,
    ];
  }
  return stored.map((u) => ({
    ...u,
    approvalStatus: u.approvalStatus || "pending",
  }));
}

export async function getRegisteredUsers(): Promise<RegisteredUsersResult> {
  if (USE_MOCK) {
    await waitMock(220);
    const localUsers = getLocalRegisteredUsers();
    return {
      users: localUsers,
      summary: buildAdminSummary(localUsers),
      storageMode: "local",
    };
  }

  const endpoints = [
    "/api/v1/admin/users",
    "/api/v1/auth/users",
    "/api/v1/users",
  ];

  let lastError: string | null = null;
  for (const endpoint of endpoints) {
    const res = await apiRequest(endpoint, { method: "GET" });
    if (res.ok) {
      const rawList = extractUsersList(res.data);
      const users = rawList.map((raw) => {
        const email =
          typeof raw.email === "string" ? raw.email.trim().toLowerCase() : "";
        return normalizeUser(raw, { email });
      });
      return {
        users,
        summary: buildAdminSummary(users, res.data.summary),
        storageMode: "api",
      };
    }
    if (res.status === 404 || res.status === 405) {
      continue;
    }
    lastError = res.errorMessage || `Request failed (${res.status}).`;
    break;
  }

  if (lastError) {
    throw new Error(lastError);
  }

  const localUsers = getLocalRegisteredUsers();
  return {
    users: localUsers,
    summary: buildAdminSummary(localUsers),
    storageMode: "local",
  };
}

export async function updateUserApprovalStatus(
  userId: string,
  status: "approved" | "rejected" | "pending",
  fallbackUser?: AuthUser
): Promise<{ user: AuthUser; storageMode: "api" | "local" }> {
  const localMatch = readMockUsers().find(
    (u) => u.id === userId || (fallbackUser && u.email === fallbackUser.email)
  );
  if (isProtectedSuperAdmin(fallbackUser) || isProtectedSuperAdmin(localMatch)) {
    throw new Error(
      "Super Admin account is protected and cannot be modified, rejected, or deleted."
    );
  }

  if (USE_MOCK) {
    await waitMock(200);
    const list = readMockUsers();
    let updated: AuthUser | null = null;
    const nextList = list.map((u) => {
      if (u.id === userId || (fallbackUser && u.email === fallbackUser.email)) {
        const nextRec = { ...u, approvalStatus: status };
        updated = stripPassword(nextRec);
        return nextRec;
      }
      return u;
    });
    writeMockUsers(nextList);
    if (!updated && fallbackUser) {
      updated = { ...fallbackUser, approvalStatus: status };
    }
    if (!updated) {
      throw new Error("User record not found.");
    }
    return { user: updated, storageMode: "local" };
  }

  const encodedId = encodeURIComponent(userId);
  const endpoints = [
    `/api/v1/auth/users/${encodedId}/approval`,
    `/api/v1/users/${encodedId}/approval`,
    `/api/v1/admin/users/${encodedId}/approval`,
    `/api/v1/auth/users/${encodedId}`,
  ];

  let lastError: string | null = null;
  for (const endpoint of endpoints) {
    const res = await apiRequest(endpoint, {
      method: "PATCH",
      body: JSON.stringify({
        approvalStatus: status,
        status,
        isApproved: status === "approved",
      }),
    });
    if (res.ok) {
      const { user } = extractAuthPayload(res.data, {
        email: fallbackUser?.email || "",
        name: fallbackUser?.name,
        companyName: fallbackUser?.companyName,
      });
      return {
        user: {
          ...fallbackUser,
          ...user,
          approvalStatus: status,
        },
        storageMode: "api",
      };
    }
    if (res.status === 404 || res.status === 405) {
      continue;
    }
    lastError = res.errorMessage || `Unable to update user status (${res.status}).`;
    break;
  }

  if (lastError) {
    throw new Error(lastError);
  }

  // Fallback to local mock update if backend route not yet deployed
  const list = readMockUsers();
  const nextList = list.map((u) =>
    u.id === userId || (fallbackUser && u.email === fallbackUser.email)
      ? { ...u, approvalStatus: status }
      : u
  );
  writeMockUsers(nextList);
  const baseUser = fallbackUser || getLocalRegisteredUsers().find((u) => u.id === userId);
  if (!baseUser) {
    throw new Error("User record not found.");
  }
  return {
    user: { ...baseUser, approvalStatus: status },
    storageMode: "local",
  };
}

export async function deleteRegisteredUser(
  userId: string,
  fallbackUser?: AuthUser
): Promise<{ storageMode: "api" | "local" }> {
  const localMatch = readMockUsers().find(
    (u) => u.id === userId || (fallbackUser && u.email === fallbackUser.email)
  );
  if (isProtectedSuperAdmin(fallbackUser) || isProtectedSuperAdmin(localMatch)) {
    throw new Error(
      "Super Admin account is protected and cannot be deleted."
    );
  }

  if (USE_MOCK) {
    await waitMock(200);
    writeMockUsers(
      readMockUsers().filter(
        (u) => u.id !== userId && (!fallbackUser || u.email !== fallbackUser.email)
      )
    );
    return { storageMode: "local" };
  }

  const encodedId = encodeURIComponent(userId);
  const endpoints = [
    `/api/v1/auth/users/${encodedId}`,
    `/api/v1/users/${encodedId}`,
    `/api/v1/admin/users/${encodedId}`,
  ];

  let lastError: string | null = null;
  for (const endpoint of endpoints) {
    const res = await apiRequest(endpoint, { method: "DELETE" });
    if (res.ok) return { storageMode: "api" };
    if (res.status === 404 || res.status === 405) continue;
    lastError = res.errorMessage || `Unable to delete user (${res.status}).`;
    break;
  }

  if (lastError) {
    throw new Error(lastError);
  }

  writeMockUsers(
    readMockUsers().filter(
      (u) => u.id !== userId && (!fallbackUser || u.email !== fallbackUser.email)
    )
  );
  return { storageMode: "local" };
}
