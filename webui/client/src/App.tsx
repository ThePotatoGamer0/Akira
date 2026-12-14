import { useCallback, useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./hooks/useAuth.js";
import { ApiDownScreen } from "./components/auth/ApiDownScreen.js";
import { ReadOnlyBanner } from "./components/ReadOnlyBanner.js";
import { LandingPage } from "./components/auth/LandingPage.js";
import { LoginPage } from "./pages/auth/LoginPage.js";
import { UsernamePage } from "./pages/auth/UsernamePage.js";
import { DmVerifyPage } from "./pages/auth/DmVerifyPage.js";
import { safeNext } from "./lib/authRoutes.js";
import { AuthLayout } from "./pages/auth/AuthLayout.js";
import { WebUiShell } from "./components/WebUiShell.js";
import { Home } from "./pages/Home.js";
import { CatalogPage } from "./pages/Catalog.js";
import { CollectionPage } from "./pages/Collection.js";
import { EconomyPage } from "./pages/Economy.js";
import { StatsPage } from "./pages/Stats.js";
import { AdminPage } from "./pages/Admin.js";
import { CooldownClock } from "./components/CooldownClock.js";
import { NoticeHost } from "./components/NoticeHost.js";
import { SettingsLayout, SettingsIndex } from "./pages/settings/SettingsLayout.js";
import { AppearanceSettings } from "./pages/settings/AppearanceSettings.js";
import { CollectionSettings } from "./pages/settings/CollectionSettings.js";
import { RemindersSettings } from "./pages/settings/RemindersSettings.js";
import { NewsSettings } from "./pages/settings/NewsSettings.js";
import { AccountSettings } from "./pages/settings/AccountSettings.js";
import { ChannelPage } from "./pages/Channel.js";
import { AboutPage } from "./pages/About.js";
import { LegalFooter } from "./lib/legalLinks.js";
import { clearDeviceAccount } from "./lib/offlineCache.js";
import "./styles.css";

/** Where a finished sign-out leaves the message for the landing it reloads into. */
const SIGN_OUT_NOTE_KEY = "akira.signed-out";

function CompactActivity(props: { name?: string; loading: boolean; error: string | null }) {
  let line = "Signed in";
  if (props.error) line = props.error;
  else if (props.loading) line = "Signing in…";
  else if (props.name) line = `Signed in as ${props.name}`;
  return (
    <div className="webui-pip">
      <div className="webui-pip-brand">Akira</div>
      <p className="webui-pip-line">{line}</p>
    </div>
  );
}

/** The API answers a sign-out with this and nothing else; the page then reloads. */
export type SignOutState = "signed-out" | "deleted";

function Landing(props: { onSignIn: () => void; note: SignOutState | null }) {
  return (
    <>
      <LandingPage onSignIn={props.onSignIn} />
      {props.note === "signed-out" ? (
        <p className="landing-toast" role="status">
          Signed out. See you next drop.
        </p>
      ) : props.note === "deleted" ? (
        <p className="landing-toast" role="status">
          Your account is gone. Everything you owned is back in the pool.
        </p>
      ) : null}
    </>
  );
}

export function App() {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [signOutNote, setSignOutNote] = useState<SignOutState | null>(null);

  /**
   * The session is gone on the server when this runs. The page reloads rather
   * than swapping itself for the landing, because there is no hook that reads
   * "signed out" back into this component's own view; the reload lands on the
   * landing with `signOutNote` kept in session storage.
   */
  const endSession = useCallback((kind: SignOutState) => {
    if (kind === "signed-out") {
      // Signing out is not deleting: the theme is a device setting and stays.
      const { theme } = clearDeviceAccount();
      if (theme) {
        try {
          localStorage.setItem("akira-webui-theme", theme);
        } catch {
          // Blocked storage just means the default palette next visit.
        }
      }
    } else {
      clearDeviceAccount();
      try {
        for (const key of Object.keys(localStorage)) {
          if (key.startsWith("akira-home-art")) localStorage.removeItem(key);
        }
      } catch {
        // Blocked storage: nothing there to clear.
      }
    }
    try {
      sessionStorage.setItem(SIGN_OUT_NOTE_KEY, kind);
    } catch {
      // Without the note the landing still shows, just without the message.
    }
    window.location.assign("/");
  }, []);

  /** The note left by a sign-out, read once when the app loads. */
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(SIGN_OUT_NOTE_KEY);
      if (raw === "signed-out" || raw === "deleted") {
        setSignOutNote(raw);
        sessionStorage.removeItem(SIGN_OUT_NOTE_KEY);
      }
    } catch {
      // Nothing to read.
    }
  }, []);

  const compact = auth.activityLayout === "pip" || auth.activityLayout === "grid";
  const pokeConnection = useCallback(() => auth.checkConnection({ quiet: true }), [auth.checkConnection]);
  const readOnly = !auth.apiUp && Boolean(auth.me);

  useEffect(() => {
    if (!readOnly) return;
    const previous = document.title;
    document.title = "Akira is taking a nap";
    return () => {
      document.title = previous || "Akira - WebUI";
    };
  }, [readOnly]);

  useEffect(() => {
    document.documentElement.classList.toggle("webui-activity", auth.isDiscordActivity);
    document.documentElement.classList.toggle("webui-activity-compact", auth.isDiscordActivity && compact);
    return () => {
      document.documentElement.classList.remove("webui-activity");
      document.documentElement.classList.remove("webui-activity-compact");
    };
  }, [auth.isDiscordActivity, compact]);

  useEffect(() => {
    if (!window.matchMedia("(max-width: 700px)").matches) return;
    document.querySelector(".webui-nav a.active")?.scrollIntoView({ inline: "nearest", block: "nearest" });
  }, [location.pathname]);

  if (compact) {
    return (
      <WebUiShell compact>
        <CompactActivity name={auth.me?.displayName} loading={auth.loading} error={auth.error} />
      </WebUiShell>
    );
  }

  // Public on purpose: a player who cannot sign in still needs a way to export
  // the details that explain why.
  if (location.pathname === "/about" || location.pathname === "/about/") {
    return (
      <WebUiShell roomy>
        <AboutPage
          me={auth.me}
          apiUp={auth.apiUp}
          loading={auth.loading}
          isDiscordActivity={auth.isDiscordActivity}
          probeApi={auth.probeApi}
        />
      </WebUiShell>
    );
  }

  if (auth.loading) {
    return (
      <WebUiShell roomy>
        <div className="webui-loading" role="status">
          <span className="webui-spinner" aria-hidden="true" />
          <p>Akira is loading…</p>
        </div>
      </WebUiShell>
    );
  }

  if (auth.isDiscordActivity && auth.error) {
    return (
      <WebUiShell roomy>
        <p className="webui-alert" role="alert">
          Could not connect to Discord: {auth.error}
        </p>
      </WebUiShell>
    );
  }

  if (!auth.isDiscordActivity) {
    const isAuthRoute = location.pathname === "/login" || location.pathname.startsWith("/login/");
    const next = safeNext(new URLSearchParams(location.search).get("next"));
    const standalone = window.matchMedia("(display-mode: standalone)").matches;

    if (auth.me && isAuthRoute) return <Navigate to={next} replace />;

    if (isAuthRoute) {
      if (!auth.apiUp) {
        return (
          <AuthLayout cardId="auth-down-title">
            <h1 id="auth-down-title" className="auth-title">
              Akira is <span className="gradient-text">napping</span>
            </h1>
            <ApiDownScreen onRetry={pokeConnection} />
            <button type="button" className="auth-secondary" onClick={() => navigate("/")}>
              Back
            </button>
          </AuthLayout>
        );
      }
      return (
        <Routes>
          <Route path="/login" element={<LoginPage auth={auth} next={next} />} />
          <Route path="/login/username" element={<UsernamePage auth={auth} next={next} />} />
          <Route path="/login/dmverify" element={<DmVerifyPage auth={auth} next={next} />} />
          <Route path="/login/*" element={<Navigate to="/login" replace />} />
        </Routes>
      );
    }

    if (!auth.me) {
      if (location.pathname === "/") {
        if (standalone) return <Navigate to="/login" replace />;
        return <Landing onSignIn={() => navigate("/login")} note={signOutNote} />;
      }
      const target = `${location.pathname}${location.search}`;
      return <Navigate to={`/login?next=${encodeURIComponent(target)}`} replace />;
    }
  }

  if (!auth.me) {
    return (
      <WebUiShell>
        <p className="webui-alert">Akira couldn&apos;t load your profile.</p>
      </WebUiShell>
    );
  }

  const me = auth.me;

  return (
    <WebUiShell>
      <CooldownClock fetchApi={auth.fetchApi} />
      {auth.isDiscordActivity ? null : (
        <NoticeHost me={me} fetchApi={auth.fetchApi} apiUp={auth.apiUp} isDiscordActivity={auth.isDiscordActivity} />
      )}
      <div className="webui-chrome">
        <header className="webui-header">
          <div className="webui-mark">
            <div className="webui-kana">ア キ ラ - WebUI</div>
            <div className="webui-brand">
              <span className="gradient-text">Akira</span>
            </div>
          </div>
          <NavLink
            to="/settings/account"
            className={({ isActive }) => `webui-badge${isActive ? " active" : ""}`}
          >
            <span className="webui-badge-avatar" aria-hidden="true">
              {me.avatarUrl ? <img src={me.avatarUrl} alt="" /> : (me.displayName || "A").slice(0, 1).toUpperCase()}
            </span>
            {me.displayName}
            {me.isAdmin ? (
              <>
                {" "}
                · <strong>Admin</strong>
              </>
            ) : null}
          </NavLink>
        </header>
        <nav className="webui-nav">
          <NavLink to="/" end className={({ isActive }) => (isActive ? "active" : "")}>
            Home
          </NavLink>
          <NavLink to="/collection" className={({ isActive }) => (isActive ? "active" : "")}>
            Collection
          </NavLink>
          <NavLink to="/characters" className={({ isActive }) => (isActive ? "active" : "")}>
            Characters
          </NavLink>
          <NavLink to="/economy" className={({ isActive }) => (isActive ? "active" : "")}>
            Economy
          </NavLink>
          <NavLink to="/stats" className={({ isActive }) => (isActive ? "active" : "")}>
            Stats
          </NavLink>
          <NavLink to="/settings" className={({ isActive }) => (isActive ? "active" : "")}>
            Settings
          </NavLink>
          {auth.isDiscordActivity ? null : (
            <NavLink to="/channel" className={({ isActive }) => (isActive ? "active" : "")}>
              Channel <span className="beta-tag">BETA</span>
            </NavLink>
          )}
          {me.isAdmin && !readOnly ? (
            <NavLink to="/admin" className={({ isActive }) => (isActive ? "active" : "")}>
              Admin
            </NavLink>
          ) : null}
        </nav>
      </div>
      <div className="webui-stage">
        {readOnly ? (
          <ReadOnlyBanner
            onPoke={() => void pokeConnection()}
            message={
              location.pathname === "/settings"
                ? "Akira is napping. Some settings are unavailable."
                : undefined
            }
          />
        ) : null}
        <div className="webui-main">
          <Routes>
            <Route path="/" element={<Home me={me} />} />
            <Route
              path="/channel"
              element={
                auth.isDiscordActivity ? <Navigate to="/" replace /> : <ChannelPage fetchApi={auth.fetchApi} />
              }
            />
            <Route
              path="/admin"
              element={
                me.isAdmin && !readOnly ? (
                  <AdminPage fetchApi={auth.fetchApi} />
                ) : (
                  <Navigate to="/" replace />
                )
              }
            />
            <Route path="/collection" element={<CollectionPage me={me} fetchApi={auth.fetchApi} liveRev={auth.liveRev} />} />
            <Route
              path="/characters/:seriesSlug/:characterSlug"
              element={<CatalogPage fetchApi={auth.fetchApi} />}
            />
            <Route path="/characters/:seriesSlug" element={<CatalogPage fetchApi={auth.fetchApi} />} />
            <Route path="/characters" element={<CatalogPage fetchApi={auth.fetchApi} />} />
            <Route
              path="/economy"
              element={
                <EconomyPage
                  me={me}
                  fetchApi={auth.fetchApi}
                  liveRev={auth.liveRev}
                  onRefreshMe={() => void auth.refreshMe()}
                />
              }
            />
            <Route path="/stats" element={<StatsPage me={me} fetchApi={auth.fetchApi} liveRev={auth.liveRev} />} />
            <Route path="/leaderboard" element={<Navigate to="/stats" replace />} />
            <Route path="/personalise" element={<Navigate to="/settings" replace />} />
            <Route path="/settings" element={<SettingsLayout />}>
              <Route index element={<SettingsIndex />} />
              <Route
                path="appearance"
                element={
                  <AppearanceSettings
                    me={me}
                    fetchApi={auth.fetchApi}
                    readOnly={readOnly}
                    onSaved={() => void auth.refreshMe()}
                  />
                }
              />
              <Route
                path="collection"
                element={
                  <CollectionSettings
                    me={me}
                    fetchApi={auth.fetchApi}
                    readOnly={readOnly}
                    onSaved={() => void auth.refreshMe()}
                  />
                }
              />
              <Route path="reminders" element={<RemindersSettings fetchApi={auth.fetchApi} readOnly={readOnly} />} />
              <Route path="news" element={<NewsSettings fetchApi={auth.fetchApi} />} />
              <Route
                path="account"
                element={
                  <AccountSettings
                    me={me}
                    fetchApi={auth.fetchApi}
                    readOnly={readOnly}
                    isDiscordActivity={auth.isDiscordActivity}
                    onSaved={() => void auth.refreshMe()}
                    onEndSession={endSession}
                  />
                }
              />
              <Route path="*" element={<Navigate to="/settings" replace />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
        <LegalFooter />
      </div>
    </WebUiShell>
  );
}
