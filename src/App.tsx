import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import ProtectedRoute from "./components/Auth/ProtectedRoute";
import AppLayout from "./components/Layout/AppLayout";
import LoginPage from "./pages/Auth/LoginPage";
import RegisterPage from "./pages/Auth/RegisterPage";
import AccountPendingPage from "./pages/Auth/AccountPendingPage";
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
import UnsubscribePage from "./pages/UnsubscribePage";

function HomeRedirect() {
  const { isAuthenticated } = useAuth();
  return <Navigate to={isAuthenticated ? "/dashboard" : "/login"} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/pending-approval" element={<AccountPendingPage />} />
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
