import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  getCurrentUser,
  getSession,
  loginUser,
  logoutUser,
  registerUser,
  updateUserProfile,
  type AuthSession,
  type AuthUser,
  type LoginPayload,
  type RegisterPayload,
  type RegisterResult,
  type UpdateProfilePayload,
} from "../services/authApi";
import { AUTH_CHANGE_EVENT } from "../services/httpClient";

interface AuthContextValue {
  session: AuthSession | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<AuthSession>;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<AuthUser | null>;
  updateProfile: (payload: UpdateProfilePayload) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => getSession());

  useEffect(() => {
    const syncSession = () => setSession(getSession());
    window.addEventListener(AUTH_CHANGE_EVENT, syncSession);
    window.addEventListener("storage", syncSession);
    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, syncSession);
      window.removeEventListener("storage", syncSession);
    };
  }, []);

  // Re-hydrate approvalStatus & subscription fields from /me on app load when signed in
  useEffect(() => {
    if (!getSession()) return;
    void getCurrentUser().then(() => {
      setSession(getSession());
    });
  }, []);

  const login = useCallback(async (payload: LoginPayload) => {
    const next = await loginUser(payload);
    setSession(next);
    return next;
  }, []);

  const register = useCallback(async (payload: RegisterPayload) => {
    const result = await registerUser(payload);
    // Keep user signed out until their account is approved
    setSession(null);
    return result;
  }, []);

  const logout = useCallback(async () => {
    await logoutUser();
    setSession(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    const nextUser = await getCurrentUser();
    setSession(getSession());
    return nextUser;
  }, []);

  const updateProfile = useCallback(async (payload: UpdateProfilePayload) => {
    const nextUser = await updateUserProfile(payload);
    setSession(getSession());
    return nextUser;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      isAuthenticated: Boolean(session),
      login,
      register,
      logout,
      refreshProfile,
      updateProfile,
    }),
    [session, login, register, logout, refreshProfile, updateProfile]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
