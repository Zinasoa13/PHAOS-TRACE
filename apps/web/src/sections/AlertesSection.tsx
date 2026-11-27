import { useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import KpiCard from "../components/ui/KpiCard";
import Badge from "../components/ui/Badge";
import Toast from "../components/ui/Toast";
import { alertsSeed } from "../data/mock";

const KPI_TYPES = ["Distribution non confirmée", "Retard", "Doublon", "Justificatif incomplet", "Anomalie de localisation", "QR inconnu"];

export default function AlertesSection() {
  const [alerts, setAlerts] = useState(alertsSeed);
  const [toast, setToast] = useState(false);
  const open = alerts.filter((a) => !a.muted);

  const treat = (id: number) => {
    setAlerts(alerts.map((a) => (a.id === id ? { ...a, muted: true } : a)));
    setToast(true);
  };

  return (
    <>
      <PageHeader title="Centre d'alertes" subtitle={`${open.length} alerte(s) ouverte(s)`} />
      <div style={{ marginBottom: "1.25rem" }}>
        <Link
          to="/admin/inventory/anomalies"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            backgroundColor: "#b91c1c",
            color: "#ffffff",
            padding: "0.625rem 1.25rem",
            borderRadius: "0.5rem",
            fontWeight: 600,
            fontSize: "0.875rem",
            textDecoration: "none",
          }}
        >
          🛰️ Tableau de bord d'investigation des anomalies d'inventaire (GPS & Preuves HD)
        </Link>
      </div>
      <div className="grid g4">{KPI_TYPES.map((t) => <KpiCard key={t} tone="red" label={t} value={open.filter((a) => a.type === t).length} />)}</div>
      <div className="card" style={{ marginTop: 14 }}>
        <table>
          <thead><tr>{["Date", "Entreprise", "Type", "Objet", "Constat", "Action corrective", ""].map((h) => <th key={h}>{h}</th>)}</tr></thead>
          <tbody>{alerts.map((a) => (
            <tr key={a.id} className={a.muted ? "muted" : ""}>
              <td>{a.date}</td><td>{a.ent}</td><td><Badge tone={a.muted ? "grey" : "red"}>{a.type}</Badge></td>
              <td className="mono">{a.obj}</td><td>{a.constat}</td><td>{a.action}</td>
              <td>{!a.muted && <button className="link" onClick={() => treat(a.id)}>Traiter</button>}</td>
            </tr>))}</tbody>
        </table>
      </div>
      {toast && <Toast message="Alerte traitée" onDone={() => setToast(false)} />}
    </>
  );
}
