import { useState } from "react";
import { WifiOff, RotateCcw } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import Callout from "../components/ui/Callout";
import { demoScenarios } from "../data/mock";
import type { SectionId } from "../components/layout/Sidebar";
import Modal from "../components/ui/Modal";

export default function DemoLabSection({ onLaunch }: { onLaunch: (s: SectionId) => void }) {
  const [online, setOnline] = useState(true);
  const [confirmReset, setConfirmReset] = useState(false);
  return (
    <>
      <PageHeader title="COOKTRACE DEMO LAB" subtitle="Scénarios guidés pour une présentation en direct."
        action={<button className="btn danger" onClick={() => setConfirmReset(true)}><RotateCcw size={12} /> Réinitialiser la simulation</button>} />
      <div className="row" style={{ marginBottom: 14 }}>
        <button className="btn" onClick={() => setOnline(!online)}><WifiOff size={12} /> {online ? "En ligne" : "Hors ligne"}</button>
        <small style={{ color: "var(--muted)" }}>File locale : 0 opération(s) — Simulation de synchronisation (stockage local du navigateur).</small>
      </div>
      <div className="grid g2">
        {demoScenarios.map(([title, steps, target], i) => (
          <div className="card" key={title}>
            <div className="row" style={{ justifyContent: "space-between" }}>
              <h2 style={{ margin: 0 }}><span className="num">{i + 1}</span>{title}</h2>
              <button className="link" style={{ color: "var(--orange)" }} onClick={() => onLaunch(target as SectionId)}>Lancer →</button>
            </div>
            <ol style={{ color: "var(--muted)", lineHeight: 1.8, paddingLeft: 18 }}>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
          </div>
        ))}
      </div>
      <div style={{ marginTop: 12 }}><Callout>La réinitialisation n'efface que les données fictives stockées dans ce navigateur. Aucune donnée réelle n'est concernée.</Callout></div>
      {confirmReset && <Modal title="Réinitialiser la simulation" onClose={() => setConfirmReset(false)}>
        <p>Cette action recharge le laboratoire de démonstration. Aucune donnée réelle ne sera modifiée.</p>
        <div className="form-actions"><button className="btn" onClick={() => setConfirmReset(false)}>Annuler</button><button className="btn danger" onClick={() => window.location.reload()}>Réinitialiser</button></div>
      </Modal>}
    </>
  );
}
