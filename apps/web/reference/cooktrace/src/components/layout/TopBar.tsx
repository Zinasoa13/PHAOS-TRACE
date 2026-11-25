import { ArrowLeftRight } from "lucide-react";
import { useState } from "react";

export default function TopBar({ admin, onChangeView }: { admin?: boolean; onChangeView?: () => void }) {
  const [lang, setLang] = useState<"FR" | "MG">("FR");
  return (
    <header className="topbar">
      <div><span className="logo">COOK<b>TRACE</b></span>{admin && <span className="tag">· PHAOS — Administration</span>}</div>
      <div className="row">
        {onChangeView && <button className="btn" onClick={onChangeView}><ArrowLeftRight size={12} /> Changer de vue</button>}
        <div className="lang">{(["FR", "MG"] as const).map((l) => <button key={l} className={lang === l ? "on" : ""} onClick={() => setLang(l)}>{l}</button>)}</div>
        <button className="btn" style={{ letterSpacing: ".15em" }}>PHAOS</button>
      </div>
    </header>
  );
}
