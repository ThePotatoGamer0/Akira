import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ArrowLeft, ArrowRight, Bell, LayoutGrid, Newspaper, Palette, UserRound } from "lucide-react";

const SECTIONS = [
  { to: "/settings/appearance", label: "Appearance", icon: Palette, hint: "Theme, artwork, titles" },
  { to: "/settings/collection", label: "Collection", icon: LayoutGrid, hint: "Frame and ordering" },
  { to: "/settings/reminders", label: "Reminders", icon: Bell, hint: "Daily, drop, grab" },
  { to: "/settings/account", label: "Account", icon: UserRound, hint: "Profile, password, passkeys" },
  { to: "/settings/news", label: "News", icon: Newspaper, hint: "Changelogs and notices" },
];

export function SettingsLayout() {
  const location = useLocation();
  const index = location.pathname === "/settings" || location.pathname === "/settings/";

  return (
    <div className="settings-layout">
      <nav className="settings-sections" aria-label="Settings sections">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <NavLink key={section.to} to={section.to} className={({ isActive }) => (isActive ? "active" : "")}>
              <Icon size={17} aria-hidden="true" />
              <span>
                <strong>{section.label}</strong>
                <small>{section.hint}</small>
              </span>
            </NavLink>
          );
        })}
      </nav>
      <div className="settings-content">
        {!index ? (
          <Link className="settings-back" to="/settings">
            <ArrowLeft size={16} aria-hidden="true" /> Settings
          </Link>
        ) : null}
        <Outlet />
      </div>
    </div>
  );
}

export function SettingsIndex() {
  const navigate = useNavigate();
  const [desktop, setDesktop] = useState(() => window.matchMedia("(min-width: 900px)").matches);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 900px)");
    const sync = () => setDesktop(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (desktop) navigate("/settings/appearance", { replace: true });
  }, [desktop, navigate]);

  if (desktop) return null;

  return (
    <div>
      <h2 className="page-title">
        <span className="gradient-text">Settings</span>
      </h2>
      <p className="webui-lede">Choose a section.</p>
      <div className="settings-index">
        {SECTIONS.map((section) => {
          const Icon = section.icon;
          return (
            <Link key={section.to} to={section.to} className="settings-index-row">
              <Icon size={20} aria-hidden="true" />
              <span>
                <strong>{section.label}</strong>
                <small>{section.hint}</small>
              </span>
              <ArrowRight size={18} aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
