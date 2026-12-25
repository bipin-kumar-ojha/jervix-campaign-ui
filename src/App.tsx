import { useEffect } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/Auth/ProtectedRoute";
import AppLayout from "./components/Layout/AppLayout";
import LoginPage from "./pages/Auth/LoginPage";
import RegisterPage from "./pages/Auth/RegisterPage";
import AccountPendingPage from "./pages/Auth/AccountPendingPage";
import BillingPage from "./pages/Billing/BillingPage";
import PlanBillingPage from "./pages/PlanBillingPage";
import DashboardPage from "./pages/DashboardPage";
import CampaignsPage from "./pages/CampaignsPage";
import ContactsPage from "./pages/ContactsPage";
import OfflineVisitsPage from "./pages/OfflineVisitsPage";
import TemplatesLibraryPage from "./pages/TemplatesLibraryPage";
import TemplateStudioPage from "./pages/TemplateStudioPage";
import HistoryPage from "./pages/HistoryPage";
import SettingsPage from "./pages/SettingsPage";
import RegisteredUsersPage from "./pages/RegisteredUsersPage";
import ActivityLogsPage from "./pages/ActivityLogsPage";
import AdminPaymentsPage from "./pages/AdminPaymentsPage";
import UnsubscribePage from "./pages/UnsubscribePage";
import { getPostAuthRoute } from "./services/authApi";
import { SUBSCRIPTION_REQUIRED_EVENT } from "./services/httpClient";

function HomeRedirect() {
  const { isAuthenticated, user } = useAuth();
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  return <Navigate to={getPostAuthRoute(user)} replace />;
}

function SubscriptionRedirectListener() {
  const navigate = useNavigate();
  const location = useLocation();
  const { refreshProfile } = useAuth();

  useEffect(() => {
    const handleSubscriptionRequired = (event: Event) => {
      const customEvent = event as CustomEvent<{ message?: string }>;
      const notice =
        customEvent.detail?.message ||
        "Your JervixMail Pro subscription (₹499/month + 18% GST) is required to send campaigns or test emails.";

      void refreshProfile().finally(() => {
        if (location.pathname !== "/billing") {
          navigate("/billing", {
            replace: true,
            state: {
              from: `${location.pathname}${location.search}`,
              notice,
            },
          });
        }
      });
    };

    window.addEventListener(SUBSCRIPTION_REQUIRED_EVENT, handleSubscriptionRequired);
    return () => {
      window.removeEventListener(SUBSCRIPTION_REQUIRED_EVENT, handleSubscriptionRequired);
    };
  }, [location.pathname, location.search, navigate, refreshProfile]);

  return null;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <SubscriptionRedirectListener />
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/under-review" element={<AccountPendingPage />} />
          <Route path="/pending-approval" element={<Navigate to="/under-review" replace />} />
          <Route path="/billing" element={<BillingPage />} />
          <Route path="/unsubscribe" element={<UnsubscribePage />} />

          <Route
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/campaigns" element={<CampaignsPage />} />
            <Route path="/compose" element={<Navigate to="/campaigns?tab=compose" replace />} />
            <Route path="/contacts" element={<ContactsPage />} />
            <Route path="/follow-ups" element={<OfflineVisitsPage />} />
            <Route path="/visits" element={<Navigate to="/follow-ups" replace />} />
            <Route path="/templates" element={<TemplatesLibraryPage />} />
            <Route path="/templates/new" element={<TemplateStudioPage />} />
            <Route path="/templates/:id/edit" element={<TemplateStudioPage />} />
            <Route path="/history" element={<HistoryPage />} />
            <Route path="/users" element={<RegisteredUsersPage />} />
            <Route path="/activity-logs" element={<ActivityLogsPage />} />
            <Route path="/admin/payments" element={<AdminPaymentsPage />} />
            <Route path="/plan" element={<PlanBillingPage />} />
            <Route path="/billing/history" element={<Navigate to="/plan" replace />} />
            <Route path="/settings" element={<SettingsPage />} />

            {/* Aliases matching legacy jervix-website admin URLs */}
            <Route
              path="/admin/email-campaigns"
              element={<Navigate to="/campaigns" replace />}
            />
            <Route
              path="/admin/email-templates/new"
              element={<Navigate to="/templates/new" replace />}
            />
          </Route>

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
