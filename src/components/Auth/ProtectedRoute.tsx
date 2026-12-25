import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { isSuperAdminAccount } from "../../services/authApi";

interface ProtectedRouteProps {
  children: ReactNode;
  requireSubscription?: boolean;
}

export default function ProtectedRoute({
  children,
  requireSubscription = true,
}: ProtectedRouteProps) {
  const { isAuthenticated, user } = useAuth();
  const location = useLocation();

  if (!isAuthenticated || !user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  const superAdmin = isSuperAdminAccount(user);

  if (!superAdmin && user.approvalStatus !== "approved") {
    return (
      <Navigate
        to="/under-review"
        replace
        state={{
          email: user.email,
          name: user.name,
          companyName: user.companyName,
          approvalStatus: user.approvalStatus,
        }}
      />
    );
  }

  if (requireSubscription && !superAdmin && !user.hasActiveSubscription) {
    return (
      <Navigate
        to="/billing"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  return <>{children}</>;
}
