import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import ThemeToggle from "../ui/ThemeToggle";

export default function TopBar({ admin, tag, onChangeView }: { admin?: boolean; tag?: string; onChangeView?: () => void }) {
  const [lang, setLang] = useState<"FR" | "MG">("FR");
  const navigate = useNavigate();

  const displayTag = tag ?? (admin ? "· PHAOS — Administration" : undefined);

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
        <div className="lang">{(["FR", "MG"] as const).map((l) => <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>{l}</button>)}</div>
        <button className="btn" style={{ letterSpacing: ".15em" }}>PHAOS</button>
      </div>
    </header>
  );
}
