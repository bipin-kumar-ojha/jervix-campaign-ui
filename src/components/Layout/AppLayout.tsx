import { useState, type FormEvent } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Bell,
  CalendarClock,
  ChevronDown,
  CreditCard,
  FileCode2,
  History,
  LayoutDashboard,
  LogOut,
  MailPlus,
  Menu,
  Receipt,
  ScrollText,
  Search,
  Send,
  Settings,
  ShieldCheck,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { USE_MOCK } from "../../services/httpClient";
import "./AppLayout.scss";

function getInitials(name?: string, email?: string): string {
  const source = (name || email || "U").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [workspaceSearch, setWorkspaceSearch] = useState("");

  const handleLogout = async () => {
    setProfileOpen(false);
    await logout();
    navigate("/login", { replace: true });
  };

  const handleQuickSearch = (e: FormEvent) => {
    e.preventDefault();
    const q = workspaceSearch.trim();
    if (!q) {
      navigate("/contacts");
      return;
    }
    if (q.toLowerCase().includes("temp") || q.toLowerCase().includes("html")) {
      navigate("/templates");
    } else if (
      q.toLowerCase().includes("follow") ||
      q.toLowerCase().includes("outreach") ||
      q.toLowerCase().includes("visit") ||
      q.toLowerCase().includes("call") ||
      q.toLowerCase().includes("insta") ||
      q.toLowerCase().includes("linkedin")
    ) {
      navigate("/follow-ups");
    } else if (q.toLowerCase().includes("hist") || q.toLowerCase().includes("log")) {
      navigate("/history");
    } else {
      navigate("/contacts");
    }
  };

  const closeSidebar = () => setSidebarOpen(false);

  return (
    <div className="app-shell">
      {sidebarOpen && (
        <div
          className="app-sidebar-backdrop"
          role="presentation"
          onClick={closeSidebar}
        />
      )}

      <aside className={`app-sidebar${sidebarOpen ? " is-open" : ""}`}>
        <div className="app-sidebar__brand">
          <Link to="/dashboard" onClick={closeSidebar}>
            <img src="/assets/jervixMail-light-transparent.png" alt="JervixMail" />
          </Link>
          <button
            type="button"
            className="app-sidebar__close"
            onClick={closeSidebar}
            aria-label="Close navigation menu"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="app-nav" aria-label="Workspace navigation">
          <div className="app-nav__label">Workspace</div>
          <NavLink
            to="/dashboard"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <LayoutDashboard size={17} />
            <span>Dashboard</span>
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <User size={17} />
            <span>Profile</span>
          </NavLink>
          <NavLink
            to="/contacts"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <Users size={17} />
            <span>Contacts &amp; Leads</span>
          </NavLink>
          <NavLink
            to="/follow-ups"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <CalendarClock size={17} />
            <span>Client Follow-Ups</span>
          </NavLink>
          {user?.isSuperAdmin === true && (
            <>
              <NavLink
                to="/users"
                className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
                onClick={closeSidebar}
              >
                <ShieldCheck size={17} />
                <span>Registered Users</span>
              </NavLink>
              <NavLink
                to="/admin/payments"
                className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
                onClick={closeSidebar}
              >
                <Receipt size={17} />
                <span>Payment Ledger</span>
              </NavLink>
              <NavLink
                to="/activity-logs"
                className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
                onClick={closeSidebar}
              >
                <ScrollText size={17} />
                <span>Activity Logs</span>
              </NavLink>
            </>
          )}

          <div className="app-nav__label">Campaigns</div>
          <NavLink
            to="/campaigns"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <Send size={17} />
            <span>Campaign Studio</span>
          </NavLink>
          {user?.isSuperAdmin === true && (
            <NavLink
              to="/templates/new"
              className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
              onClick={closeSidebar}
            >
              <MailPlus size={17} />
              <span>Create Template</span>
            </NavLink>
          )}
          <NavLink
            to="/templates"
            end
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <FileCode2 size={17} />
            <span>Template Library</span>
          </NavLink>
          <NavLink
            to="/history"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <History size={17} />
            <span>Delivery History</span>
          </NavLink>
          <NavLink
            to="/plan"
            className={({ isActive }) => `app-nav__link${isActive ? " is-active" : ""}`}
            onClick={closeSidebar}
          >
            <CreditCard size={17} />
            <span>Plan &amp; Payments</span>
          </NavLink>
        </nav>

        <div className="app-sidebar__footer">
          <button
            type="button"
            className="app-sidebar-logout"
            onClick={handleLogout}
          >
            <LogOut size={16} />
            <span>Log out</span>
          </button>
        </div>
      </aside>

      <div className="app-main">
        <header className="app-topbar">
          <div className="app-topbar__left">
            <button
              type="button"
              className="app-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={19} />
            </button>
            <div className="app-topbar__workspace">
              <span>Workspace</span>
              <strong>{user?.companyName || "Jervix Campaign Studio"}</strong>
            </div>
          </div>

          <div className="app-topbar__right">
            <form className="app-search-box" onSubmit={handleQuickSearch}>
              <Search size={15} />
              <input
                type="search"
                placeholder="Search workspace"
                value={workspaceSearch}
                onChange={(e) => setWorkspaceSearch(e.target.value)}
                aria-label="Search workspace"
              />
            </form>

            {USE_MOCK && (
              <span className="app-env-pill app-env-pill--mock">
                <span className="app-env-dot" />
                Demo Mode
              </span>
            )}

            <Link
              to="/history"
              className="app-bell-btn"
              aria-label="View campaign activity logs"
            >
              <Bell size={17} />
              <span className="app-bell-badge">•</span>
            </Link>

            <div className="app-profile-wrap">
              <button
                type="button"
                className="app-profile-btn"
                onClick={() => setProfileOpen((prev) => !prev)}
              >
                <span className="app-profile-avatar">
                  {getInitials(user?.name, user?.email)}
                </span>
                <span className="app-profile-meta">
                  <span>Signed in</span>
                  <strong>{user?.name || "Workspace User"}</strong>
                </span>
                <ChevronDown size={14} color="#64748b" />
              </button>

              {profileOpen && (
                <div className="app-profile-dropdown">
                  <Link to="/settings" onClick={() => setProfileOpen(false)}>
                    <Settings size={15} />
                    <span>Settings</span>
                  </Link>
                  <Link to="/plan" onClick={() => setProfileOpen(false)}>
                    <CreditCard size={15} />
                    <span>Plan &amp; Payments</span>
                  </Link>
                  <Link to="/campaigns?tab=compose" onClick={() => setProfileOpen(false)}>
                    <Send size={15} />
                    <span>Campaign Studio</span>
                  </Link>
                  <button type="button" className="is-logout" onClick={handleLogout}>
                    <LogOut size={15} />
                    <span>Log out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <div className="app-content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
