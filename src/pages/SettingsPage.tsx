import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Lock,
  Mail,
  MapPin,
  Receipt,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import {
  formatBillingAddress,
  isBillingAddressComplete,
  isProtectedSuperAdmin,
  isSuperAdminAccount,
} from "../services/authApi";
import {
  GSTIN_REGEX,
  INDIAN_STATES,
  PINCODE_REGEX,
  STATE_CODE_REGEX,
} from "../utils/indianStates";

interface SettingsLocationState {
  fromInvoice?: boolean;
  returnTo?: string;
  notice?: string;
}

export default function SettingsPage() {
  const { user, updateProfile } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const state = (location.state as SettingsLocationState | null) || null;
  const isBillingFocus =
    Boolean(state?.fromInvoice) || searchParams.get("section") === "billing";
  const returnTo = state?.returnTo || "/plan";

  const isProtectedSuperAdminAccount = isProtectedSuperAdmin(user);
  const superAdmin = isSuperAdminAccount(user);
  const billingSectionRef = useRef<HTMLDivElement>(null);
  const formattedAddress = formatBillingAddress(user?.billingAddress);
  const initials = (user?.name || user?.email || "U")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || "")
    .join("");

  const [name, setName] = useState(user?.name || "");
  const [companyName, setCompanyName] = useState(user?.companyName || "");
  const [defaultSenderName, setDefaultSenderName] = useState(
    user?.defaultSenderName || user?.companyName || ""
  );
  const [defaultSenderEmail, setDefaultSenderEmail] = useState(
    user?.defaultSenderEmail || user?.email || ""
  );

  // Billing Address & optional Customer GSTIN
  const [line1, setLine1] = useState(user?.billingAddress?.line1 || "");
  const [city, setCity] = useState(user?.billingAddress?.city || "");
  const [billingState, setBillingState] = useState(user?.billingAddress?.state || "");
  const [stateCode, setStateCode] = useState(user?.billingAddress?.stateCode || "");
  const [pincode, setPincode] = useState(user?.billingAddress?.pincode || "");
  const [customerGstin, setCustomerGstin] = useState(user?.customerGstin || "");

  const [saving, setSaving] = useState(false);
  const [savedAddress, setSavedAddress] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name || "");
    setCompanyName(user.companyName || "");
    setDefaultSenderName(user.defaultSenderName || user.companyName || "");
    setDefaultSenderEmail(user.defaultSenderEmail || user.email || "");
    if (user.billingAddress) {
      setLine1(user.billingAddress.line1 || "");
      setCity(user.billingAddress.city || "");
      setBillingState(user.billingAddress.state || "");
      setStateCode(user.billingAddress.stateCode || "");
      setPincode(user.billingAddress.pincode || "");
    }
    if (user.customerGstin !== undefined) {
      setCustomerGstin(user.customerGstin || "");
    }
  }, [user]);

  useEffect(() => {
    if (isBillingFocus && billingSectionRef.current) {
      window.setTimeout(() => {
        billingSectionRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      }, 120);
    }
  }, [isBillingFocus]);

  const billingComplete = isBillingAddressComplete(user?.billingAddress);

  const handleStateChange = (selectedName: string) => {
    setBillingState(selectedName);
    const match = INDIAN_STATES.find((s) => s.name === selectedName);
    if (match) {
      setStateCode(match.code);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (isProtectedSuperAdminAccount) {
      setError("Super Admin account is protected and cannot be modified.");
      return;
    }

    const trimmedLine1 = line1.trim();
    const trimmedCity = city.trim();
    const trimmedState = billingState.trim();
    const trimmedStateCode = stateCode.replace(/\D/g, "").slice(0, 2);
    const trimmedPincode = pincode.replace(/\D/g, "").slice(0, 6);
    const trimmedGstin = customerGstin.trim().toUpperCase();

    const hasAnyBillingField = Boolean(
      trimmedLine1 || trimmedCity || trimmedState || trimmedStateCode || trimmedPincode
    );

    if (hasAnyBillingField || isBillingFocus) {
      if (trimmedLine1.length < 3) {
        setError("Please enter your full Billing Address Line 1 (minimum 3 characters).");
        return;
      }
      if (trimmedCity.length < 2) {
        setError("Please enter your Billing City.");
        return;
      }
      if (!trimmedState) {
        setError("Please select your Billing State.");
        return;
      }
      if (!STATE_CODE_REGEX.test(trimmedStateCode)) {
        setError("Please enter a valid 2-digit GST State Code (e.g., 07 for Delhi).");
        return;
      }
      if (!PINCODE_REGEX.test(trimmedPincode)) {
        setError("Please enter a valid 6-digit Indian Pincode.");
        return;
      }
    }

    if (trimmedGstin && !GSTIN_REGEX.test(trimmedGstin)) {
      setError(
        "Please enter a valid 15-character GSTIN (e.g., 07GYSPK6617R1Z8) or leave it blank."
      );
      return;
    }

    setSaving(true);
    setError(null);
    setToast(null);
    setSavedAddress(false);

    try {
      await updateProfile({
        name,
        companyName,
        defaultSenderName,
        defaultSenderEmail,
        billingAddress: hasAnyBillingField
          ? {
              line1: trimmedLine1,
              city: trimmedCity,
              state: trimmedState,
              stateCode: trimmedStateCode,
              pincode: trimmedPincode,
            }
          : undefined,
        customerGstin: trimmedGstin,
        gstin: trimmedGstin,
      });
      const addressSavedNow = isBillingAddressComplete({
        line1: trimmedLine1,
        city: trimmedCity,
        state: trimmedState,
        stateCode: trimmedStateCode,
        pincode: trimmedPincode,
      });
      setSavedAddress(addressSavedNow);
      setToast(
        addressSavedNow
          ? "Profile, sender defaults, and Billing Address saved. GST invoices are now unlocked."
          : "Workspace profile and default sender settings saved."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="ec-page">
      <section className="ec-hero">
        <div className="ec-shell">
          <div className="ec-hero__top">
            <div className="ec-hero__copy">
              <span className="ec-hero__pill">
                <span className="ec-hero__dot" />
                Workspace Configuration
              </span>
              <h1>
                Account &amp; <span>Billing Profile</span>
              </h1>
              <p>
                Update your workspace details, default sender settings, and Billing Address required for GST tax invoices.
              </p>
            </div>
            {isBillingFocus && (
              <div className="ec-hero__actions">
                <Link to={returnTo} className="ec-hero-btn ec-hero-btn--ghost">
                  <ArrowLeft size={14} /> Back to Billing
                </Link>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="ec-shell ec-body">
        {isBillingFocus && !savedAddress && (Boolean(state?.notice) || !billingComplete) && (
          <div
            className="ec-banner"
            role="status"
            style={{
              background: "#fffbeb",
              borderColor: "#fcd34d",
              color: "#92400e",
            }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem" }}>
              <AlertCircle size={16} />
              {state?.notice ||
                "Please complete your Billing Address (line 1, city, state, state code, and pincode) below before generating or downloading a GST invoice."}
            </span>
          </div>
        )}

        {toast && (
          <div className="ec-banner ec-banner--success" role="status">
            <span style={{ display: "inline-flex", alignItems: "center", gap: "0.45rem", flexWrap: "wrap" }}>
              <CheckCircle2 size={16} />
              {toast}
              {isBillingFocus && savedAddress && (
                <Link
                  to={returnTo}
                  style={{ color: "#047857", fontWeight: 800, textDecoration: "underline" }}
                >
                  Return to Invoices →
                </Link>
              )}
            </span>
            <button type="button" onClick={() => setToast(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}

        {error && (
          <div className="ec-banner ec-banner--error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} aria-label="Dismiss">
              ✕
            </button>
          </div>
        )}

        <div className="ec-settings-grid">
          <form className="ec-card" onSubmit={handleSave}>
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">Profile &amp; Defaults</span>
                <h2>Workspace Settings</h2>
              </div>
              {isProtectedSuperAdminAccount && (
                <span className="ec-status-pill ec-status-pill--sent">
                  <Lock size={12} style={{ marginRight: "0.25rem", verticalAlign: "-1px" }} />
                  Protected
                </span>
              )}
            </div>

            {isProtectedSuperAdminAccount && (
              <div className="ec-banner ec-banner--error" role="status" style={{ marginBottom: "1rem" }}>
                <span>
                  This Super Admin account is permanently protected and cannot be edited, rejected, or deleted by any user — including itself.
                </span>
              </div>
            )}

            <label className="ec-field">
              <span>Full Name</span>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={isProtectedSuperAdminAccount}
                required
              />
            </label>

            <label className="ec-field">
              <span>Account Email</span>
              <input type="email" value={user?.email || ""} disabled />
            </label>

            <label className="ec-field">
              <span>Company / Workspace Name</span>
              <input
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                disabled={isProtectedSuperAdminAccount}
                required
              />
            </label>

            <label className="ec-field">
              <span>Default Sender Name</span>
              <input
                type="text"
                value={defaultSenderName}
                onChange={(e) => setDefaultSenderName(e.target.value)}
                placeholder="e.g., Jervix Technologies"
                disabled={isProtectedSuperAdminAccount}
              />
            </label>

            <label className="ec-field">
              <span>Default Sender Email</span>
              <input
                type="email"
                value={defaultSenderEmail}
                onChange={(e) => setDefaultSenderEmail(e.target.value)}
                placeholder="e.g., info@jervix.com"
                disabled={isProtectedSuperAdminAccount}
              />
            </label>

            {/* Billing Address & Optional Customer GSTIN */}
            <div
              id="billing-address"
              ref={billingSectionRef}
              style={{
                borderTop: "1px solid #e2e8f0",
                marginTop: "0.65rem",
                paddingTop: "1.2rem",
                display: "grid",
                gap: "0.9rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                }}
              >
                <div>
                  <span
                    className="ec-step-kicker"
                    style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                  >
                    <MapPin size={12} /> GST Tax Invoice Details
                  </span>
                  <h3 style={{ margin: "0.18rem 0 0", fontSize: "1.02rem", color: "#0a2540" }}>
                    Billing Address
                  </h3>
                </div>
                <span
                  className={`ec-status-pill ${
                    billingComplete ? "ec-status-pill--sent" : "ec-status-pill--draft"
                  }`}
                >
                  {billingComplete ? "Complete" : "Required for Invoice"}
                </span>
              </div>

              <label className="ec-field">
                <span>Address Line 1 {isBillingFocus ? "*" : ""}</span>
                <input
                  type="text"
                  value={line1}
                  onChange={(e) => setLine1(e.target.value)}
                  placeholder="Building / Street / Area"
                  disabled={isProtectedSuperAdminAccount}
                  required={isBillingFocus}
                />
              </label>

              <div
                style={{
                  display: "grid",
                  gap: "0.85rem",
                  gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
                }}
              >
                <label className="ec-field">
                  <span>City {isBillingFocus ? "*" : ""}</span>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="e.g., New Delhi"
                    disabled={isProtectedSuperAdminAccount}
                    required={isBillingFocus}
                  />
                </label>

                <label className="ec-field">
                  <span>Pincode {isBillingFocus ? "*" : ""}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={pincode}
                    onChange={(e) => setPincode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="e.g., 110001"
                    disabled={isProtectedSuperAdminAccount}
                    required={isBillingFocus}
                  />
                </label>
              </div>

              <div
                style={{
                  display: "grid",
                  gap: "0.85rem",
                  gridTemplateColumns: "minmax(0, 1.5fr) minmax(110px, 0.7fr)",
                }}
              >
                <label className="ec-field">
                  <span>State {isBillingFocus ? "*" : ""}</span>
                  <select
                    value={billingState}
                    onChange={(e) => handleStateChange(e.target.value)}
                    disabled={isProtectedSuperAdminAccount}
                    required={isBillingFocus}
                    style={{
                      background: "#ffffff",
                      border: "1px solid #cbd5e1",
                      borderRadius: "10px",
                      color: "#0f172a",
                      font: "inherit",
                      fontSize: "0.88rem",
                      padding: "0.62rem 0.78rem",
                      width: "100%",
                    }}
                  >
                    <option value="">Select state / UT</option>
                    {INDIAN_STATES.map((st) => (
                      <option key={st.code} value={st.name}>
                        {st.name} ({st.code})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="ec-field">
                  <span>State Code {isBillingFocus ? "*" : ""}</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={2}
                    value={stateCode}
                    onChange={(e) =>
                      setStateCode(e.target.value.replace(/\D/g, "").slice(0, 2))
                    }
                    placeholder="07"
                    disabled={isProtectedSuperAdminAccount}
                    required={isBillingFocus}
                  />
                </label>
              </div>

              <label className="ec-field">
                <span>Customer GSTIN (Optional)</span>
                <input
                  type="text"
                  maxLength={15}
                  value={customerGstin}
                  onChange={(e) =>
                    setCustomerGstin(
                      e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 15)
                    )
                  }
                  placeholder="e.g., 07ABCDE1234F1Z5"
                  disabled={isProtectedSuperAdminAccount}
                />
                <small style={{ color: "#64748b", fontSize: "0.74rem", marginTop: "0.2rem" }}>
                  Leave blank if you are not GST registered. Required only if you claim input tax credit.
                </small>
              </label>
            </div>

            <div className="ec-action-bar">
              <span className="ec-muted-note">
                {isProtectedSuperAdminAccount
                  ? "Super Admin profile is read-only"
                  : billingComplete
                    ? "Billing address complete · GST invoices unlocked"
                    : "Save billing address to unlock GST invoice downloads"}
              </span>
              <button
                type="submit"
                className="ec-btn ec-btn--primary"
                disabled={saving || isProtectedSuperAdminAccount}
              >
                {saving
                  ? "Saving..."
                  : isProtectedSuperAdminAccount
                    ? "Protected"
                    : "Save Profile & Billing"}
              </button>
            </div>
          </form>

          <section className="ec-card" aria-label="Saved profile summary">
            <div className="ec-card__head">
              <div>
                <span className="ec-step-kicker">Saved Details</span>
                <h2>Profile Summary</h2>
              </div>
              <span
                className={`ec-status-pill ${
                  superAdmin || user?.hasActiveSubscription
                    ? "ec-status-pill--sent"
                    : "ec-status-pill--draft"
                }`}
              >
                {superAdmin
                  ? "Super Admin"
                  : user?.hasActiveSubscription
                    ? "Pro Active"
                    : "Pending Activation"}
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.85rem",
                padding: "0.95rem 1rem",
                borderRadius: "14px",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
              }}
            >
              <span
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: "50%",
                  background: "linear-gradient(135deg, #0a2540 0%, #0d8a78 100%)",
                  color: "#ffffff",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: "0.95rem",
                  fontWeight: 800,
                  flexShrink: 0,
                }}
              >
                {initials || "U"}
              </span>
              <div style={{ minWidth: 0 }}>
                <strong style={{ display: "block", fontSize: "1rem", color: "#0a2540" }}>
                  {user?.name || "—"}
                </strong>
                <span style={{ display: "block", fontSize: "0.84rem", color: "#475569" }}>
                  {user?.companyName || "My Workspace"}
                </span>
                <span
                  style={{
                    display: "block",
                    fontSize: "0.78rem",
                    color: "#64748b",
                    wordBreak: "break-word",
                  }}
                >
                  {user?.email || "—"}
                </span>
              </div>
            </div>

            <dl className="ec-review-grid">
              <div>
                <dt style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                  <Mail size={12} /> Default Sender
                </dt>
                <dd>
                  {user?.defaultSenderName || user?.companyName || "—"}
                  <br />
                  <small style={{ color: "#64748b", fontWeight: 500 }}>
                    {user?.defaultSenderEmail || user?.email || "—"}
                  </small>
                </dd>
              </div>
              <div>
                <dt style={{ display: "inline-flex", alignItems: "center", gap: "0.3rem" }}>
                  <Receipt size={12} /> Customer GSTIN
                </dt>
                <dd>{user?.customerGstin || "Not provided (Optional)"}</dd>
              </div>
            </dl>

            <div
              style={{
                padding: "1rem",
                borderRadius: "14px",
                background: billingComplete ? "#f0fdfa" : "#fffbeb",
                border: `1px solid ${billingComplete ? "#99f6e4" : "#fde68a"}`,
                display: "grid",
                gap: "0.4rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                }}
              >
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.35rem",
                    fontSize: "0.74rem",
                    fontWeight: 800,
                    letterSpacing: "0.06em",
                    textTransform: "uppercase",
                    color: billingComplete ? "#0f766e" : "#b45309",
                  }}
                >
                  <MapPin size={13} /> Saved Billing Address
                </span>
                <span
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 800,
                    color: billingComplete ? "#047857" : "#b45309",
                  }}
                >
                  {billingComplete ? "Complete · Ready for GST Invoice" : "Incomplete"}
                </span>
              </div>

              {formattedAddress ? (
                <div style={{ fontSize: "0.88rem", lineHeight: 1.55, color: "#0f172a" }}>
                  <div>{user?.billingAddress?.line1}</div>
                  <div>
                    {user?.billingAddress?.city}
                    {user?.billingAddress?.state
                      ? `, ${user.billingAddress.state}`
                      : ""}
                    {user?.billingAddress?.stateCode
                      ? ` (${user.billingAddress.stateCode})`
                      : ""}
                    {user?.billingAddress?.pincode
                      ? ` - ${user.billingAddress.pincode}`
                      : ""}
                  </div>
                </div>
              ) : (
                <p style={{ margin: 0, fontSize: "0.84rem", color: "#92400e", lineHeight: 1.5 }}>
                  No billing address saved yet. Fill in the form on the left to unlock GST tax invoices.
                </p>
              )}
            </div>

            <Link
              to="/plan"
              className="ec-btn ec-btn--ghost"
              style={{
                justifyContent: "center",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
              }}
            >
              <CreditCard size={15} />
              <span>View Plan &amp; GST Invoices →</span>
            </Link>
          </section>
        </div>
      </div>
    </main>
  );
}
