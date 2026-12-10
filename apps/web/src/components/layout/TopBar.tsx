import { ArrowLeftRight, LogOut, User } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ThemeToggle from "../ui/ThemeToggle";
import { useAuthStore } from "../../store/auth.store";

export default function TopBar({ admin, tag, onChangeView }: { admin?: boolean; tag?: string; onChangeView?: () => void }) {
  const [lang, setLang] = useState<"FR" | "MG">(() => {
    try { return localStorage.getItem('cooktrace-language') === 'MG' ? 'MG' : 'FR'; }
    catch { return 'FR'; }
  });
  const navigate = useNavigate();
  const { isAuthenticated, user, logout } = useAuthStore();

  const displayTag = tag ?? (admin ? "· PHAOS — Administration" : undefined);

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <header className="topbar">
      <div>
        <Link to="/" style={{ textDecoration: "none", color: "inherit" }}>
          <span className="logo">COOK<b>TRACE</b></span>
        </Link>
        {displayTag && <span className="tag">{displayTag}</span>}
      </div>
      <div className="row">
        <ThemeToggle />
        {onChangeView ? (
          <button className="btn" onClick={onChangeView}>
            <ArrowLeftRight size={12} /> Changer de vue
          </button>
        ) : (
          <button className="btn" onClick={() => navigate("/")}>
            <ArrowLeftRight size={12} /> Changer de vue
          </button>
        )}
        <div className="lang">{(["FR", "MG"] as const).map((l) => <button key={l} className={lang === l ? "on" : ""} onClick={() => {
          setLang(l);
          try { localStorage.setItem('cooktrace-language', l); } catch { /* Keep the current-page selection if storage is unavailable. */ }
        }}>{l}</button>)}</div>

        {isAuthenticated ? (
          <div className="row" style={{ gap: 8, alignItems: "center" }}>
            <span
              style={{
                fontSize: 12,
                fontWeight: 600,
                color: "var(--muted, #8892a4)",
                display: "inline-flex",
                alignItems: "center",
                gap: 4,
              }}
            >
              <User size={13} />
              {user?.nom_utilisateur || "Connecté"}
            </span>
            <button className="btn" onClick={() => navigate("/profile")} title="Profil">
              <User size={12} /> Profil
            </button>
            <button
              className="btn"
              onClick={handleLogout}
              title="Déconnexion"
              style={{
                background: "rgba(239,68,68,0.12)",
                borderColor: "rgba(239,68,68,0.3)",
                color: "#f87171",
              }}
            >
              <LogOut size={12} /> Quitter
            </button>
          </div>
        ) : (
          <button className="btn" onClick={() => navigate("/login")} style={{ letterSpacing: ".05em" }}>
            Connexion
          </button>
        )}
      </div>
    </header>
  );
}
