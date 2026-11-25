import { useMemo, useState } from "react";
import PageHeader from "../components/ui/PageHeader";
import Callout from "../components/ui/Callout";
import Badge, { type Tone } from "../components/ui/Badge";
import Select from "../components/ui/Select";
import { transactions, type Status } from "../data/mock";

const TONE: Record<Status, Tone> = { "Validée": "green", "Vérifiée": "green", "Vérification en cours": "amber", "Réception confirmée": "blue", "Rejetée": "red", "Retournée": "grey", "Distribution déclarée": "amber" };
const CHECKS = ["QR connu", "QR attribué à l'entreprise", "Pas de double distribution", "Justificatifs présents", "Informations complètes", "Cohérence du ménage"];

export default function VerificationSection() {
  const [status, setStatus] = useState("Tous");
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(50);
  const [selId, setSelId] = useState("TX-000029");

  const rows = useMemo(() => transactions.filter((t) => (status === "Tous" || t.status === status) && (t.id + t.fatana).toLowerCase().includes(q.toLowerCase())), [status, q]);
  const sel = transactions.find((t) => t.id === selId) ?? transactions[0];

  return (
    <>
      <PageHeader title="Contrôle, vérification et validation" subtitle="Une vente, une réception et une vérification sont trois événements distincts."
        action={<button className="btn">Exporter CSV</button>} />
      <Callout>Règles appliquées au niveau des données simulées et de l'interface — il ne s'agit pas d'un mécanisme de sécurité réel. Un commercial ne peut pas transformer une opération en distribution vérifiée.</Callout>
      <div className="grid g4" style={{ margin: "14px 0", alignItems: "end" }}>
        <Select label="Entreprise" options={["Toutes", ...Array.from({ length: 6 }, (_, i) => `Entreprise ${i + 1}`)]} />
        <Select label="Statut" value={status} onChange={setStatus} options={["Tous", "Validée", "Vérifiée", "Vérification en cours", "Réception confirmée", "Rejetée", "Retournée"]} />
        <label className="field">Recherche<input placeholder="TX-… ou PCT-…" value={q} onChange={(e) => setQ(e.target.value)} /></label>
        <span>{rows.length} opération(s)</span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "2fr 1fr", alignItems: "start" }}>
        <div className="card" style={{ padding: 0 }}>
          <table>
            <thead style={{ background: "var(--soft)" }}><tr><th>Transaction</th><th>Date</th><th>Fatana</th><th>Type</th><th>Région</th><th>Statut</th></tr></thead>
            <tbody>{rows.slice(0, limit).map((t) => (
              <tr key={t.id} className={t.id === selId ? "sel" : ""} onClick={() => setSelId(t.id)} style={{ cursor: "pointer" }}>
                <td className="mono"><b>{t.id}</b></td><td>{t.date}</td><td className="mono">{t.fatana}</td><td>{t.type}</td><td>{t.region}</td><td><Badge tone={TONE[t.status]}>{t.status}</Badge></td>
              </tr>))}</tbody>
          </table>
          {limit < rows.length && <div style={{ textAlign: "center", padding: 12 }}><button className="link" style={{ color: "var(--orange)" }} onClick={() => setLimit(limit + 50)}>Afficher plus</button></div>}
        </div>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}><h2>{sel.id}</h2><Badge tone={TONE[sel.status]}>{sel.status}</Badge></div>
          <table style={{ fontSize: 11 }}><tbody>{[["Fatana", sel.fatana], ["Modèle", "Moyen Modèle Charbon"], ["Acheteur", "Miora Ratsimba (ACH-00029)"], ["Ménage", "Miora Ratsimba · 6 pers."], ["Type / prix", `${sel.type} · 35 000 Ar`], ["Lieu", `Commune Itas-1, ${sel.region} (coord. fictives)`], ["Justificatifs", "Signature bénéficiaire (fictive), Registre de remise"]].map(([k, v]) => <tr key={k}><td style={{ border: 0, padding: 3, color: "var(--muted)" }}>{k}</td><td style={{ border: 0, padding: 3 }}>{v}</td></tr>)}
            {sel.status === "Rejetée" && <tr><td style={{ border: 0, padding: 3, color: "var(--muted)" }}>Motif rejet</td><td style={{ border: 0, padding: 3, color: "var(--red)" }}>Justificatif illisible (démo)</td></tr>}</tbody></table>
          <h3 style={{ fontSize: 11, margin: "14px 0 6px" }}>CONTRÔLES AUTOMATIQUES</h3>
          {CHECKS.map((c) => <div key={c} style={{ color: "var(--green)", fontSize: 11 }}>✓ {c}</div>)}
        </div>
      </div>
    </>
  );
}
