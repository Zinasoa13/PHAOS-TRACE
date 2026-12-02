import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import KpiCard from "../components/ui/KpiCard";
import Badge from "../components/ui/Badge";
import Toast from "../components/ui/Toast";
import { alertsSeed } from "../data/mock";
import { ordersApi, type AlerteSystemeItem } from "../services/orders.api";

const KPI_TYPES = ["Distribution non confirmée", "Retard", "Doublon", "Justificatif incomplet", "Anomalie de localisation", "QR inconnu"];

function formatGpsCoord(gps?: { latitude?: number | null; longitude?: number | null; precision?: number | null }): string {
  if (!gps || typeof gps.latitude !== "number" || typeof gps.longitude !== "number") {
    return "GPS non renseigné";
  }
  const prec = typeof gps.precision === "number" ? ` (±${Math.round(gps.precision)} m)` : "";
  return `${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)}${prec}`;
}

export default function AlertesSection() {
  const [alerts, setAlerts] = useState(alertsSeed);
  const [systemAlerts, setSystemAlerts] = useState<AlerteSystemeItem[]>([]);
  const [loadingSystem, setLoadingSystem] = useState(false);
  const [toast, setToast] = useState(false);

  const chargerAlertesSysteme = useCallback(async () => {
    setLoadingSystem(true);
    try {
      const data = await ordersApi.listerAlertes();
      setSystemAlerts(data);
    } catch {
      // Conserve le mode dégradé si l'API est indisponible
    } finally {
      setLoadingSystem(false);
    }
  }, []);

  useEffect(() => {
    void chargerAlertesSysteme();
  }, [chargerAlertesSysteme]);

  const open = alerts.filter((a) => !a.muted);
  const openEcartsLivraison = systemAlerts.filter(
    (a) => a.type_anomalie === "ECART_LIVRAISON_COMMANDE" && a.statut !== "resolue",
  );

  const treat = (id: number) => {
    setAlerts(alerts.map((a) => (a.id === id ? { ...a, muted: true } : a)));
    setToast(true);
  };

  const traiterAlerteSysteme = async (id: string) => {
    try {
      await ordersApi.traiterAlerte(id);
      setSystemAlerts((prev) =>
        prev.map((a) => (a.id === id ? { ...a, statut: "resolue" } : a)),
      );
      setToast(true);
    } catch {
      // Ignorer silencieusement si erreur réseau
    }
  };

  return (
    <>
      <PageHeader
        title="Centre d'alertes"
        subtitle={`${open.length + openEcartsLivraison.length} alerte(s) ouverte(s)`}
      />
      <div style={{ marginBottom: "1.25rem", display: "flex", flexWrap: "wrap", gap: "0.75rem" }}>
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
        <Link
          to="/admin/commandes/rapprochement"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.5rem",
            backgroundColor: "#0f766e",
            color: "#ffffff",
            padding: "0.625rem 1.25rem",
            borderRadius: "0.5rem",
            fontWeight: 600,
            fontSize: "0.875rem",
            textDecoration: "none",
          }}
        >
          📦 Rapprochement BL Dolibarr vs Brouillon
        </Link>
      </div>

      {/* Registre officiel des alertes ECART_LIVRAISON_COMMANDE (Tâche 2.9) */}
      {(loadingSystem || systemAlerts.length > 0) && (
        <div
          className="card"
          style={{
            marginBottom: 16,
            border: "1px solid #fecaca",
            backgroundColor: "#fff1f2",
            padding: "1rem",
            borderRadius: "0.75rem",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "0.75rem" }}>
            <strong style={{ color: "#9f1239", fontSize: "0.95rem" }}>
              🚨 Registre officiel — Écarts de livraison (ECART_LIVRAISON_COMMANDE)
            </strong>
            <Badge tone="red">{openEcartsLivraison.length} critique(s) ouverte(s)</Badge>
          </div>
          {loadingSystem ? (
            <p style={{ fontSize: "0.85rem", color: "#64748b" }}>Chargement des alertes persistées…</p>
          ) : (
            <div style={{ display: "grid", gap: "0.75rem" }}>
              {systemAlerts.map((al) => {
                const meta = al.metadata ?? {};
                const photos = [
                  ...(meta.pieces_justificatives?.photos_chargement ?? []),
                  ...(meta.pieces_justificatives?.photos_livraison ?? []),
                ];
                return (
                  <div
                    key={al.id}
                    style={{
                      backgroundColor: "#ffffff",
                      border: al.couleur === "rouge" ? "1px solid #fda4af" : "1px solid #e2e8f0",
                      borderRadius: "0.5rem",
                      padding: "0.75rem",
                      opacity: al.statut === "resolue" ? 0.6 : 1,
                    }}
                  >
                    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "0.5rem", alignItems: "center" }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "0.5rem", alignItems: "center" }}>
                        <Badge tone={al.statut === "resolue" ? "grey" : "red"}>
                          {al.type_anomalie} • {al.gravite.toUpperCase()}
                        </Badge>
                        {typeof meta.score_risque === "number" && (
                          <Badge tone="red">Risque {meta.score_risque}/100 ({meta.niveau_severite ?? "CRITIQUE"})</Badge>
                        )}
                        {meta.nature_ecart && (
                          <span style={{ fontSize: "0.8rem", fontWeight: 700, color: "#be123c" }}>
                            Écart {meta.nature_ecart} ({meta.ecart_signe && meta.ecart_signe > 0 ? `+${meta.ecart_signe}` : meta.ecart_signe ?? al.ecart_quantite ?? 0})
                          </span>
                        )}
                      </div>
                      <div style={{ display: "flex", gap: "0.75rem", alignItems: "center", fontSize: "0.75rem", color: "#64748b" }}>
                        <span>{new Date(al.date_detection).toLocaleString("fr-FR")}</span>
                        {al.statut !== "resolue" && (
                          <button className="link" onClick={() => void traiterAlerteSysteme(al.id)}>
                            Traiter
                          </button>
                        )}
                      </div>
                    </div>

                    <p style={{ margin: "0.5rem 0", fontSize: "0.85rem", color: "#0f172a" }}>
                      {al.description}
                    </p>

                    <div style={{ fontSize: "0.78rem", color: "#475569", display: "grid", gap: "0.25rem" }}>
                      <div>
                        <strong>Commande :</strong> {meta.reference_dolibarr ?? "N/A"} •{" "}
                        <strong>BL :</strong> {meta.bon_livraison_ref ?? "N/A"} •{" "}
                        <strong>Brouillon :</strong> {meta.quantite_reference_brouillon ?? "-"} •{" "}
                        <strong>Constaté :</strong> {meta.quantite_constatee ?? "-"}
                      </div>
                      <div>
                        <strong>GPS Départ :</strong> {formatGpsCoord(meta.pieces_justificatives?.gps_depart)} |{" "}
                        <strong>GPS Arrivée :</strong> {formatGpsCoord(meta.pieces_justificatives?.gps_arrivee)}
                      </div>
                      {Array.isArray(meta.details_unites) && meta.details_unites.length > 0 && (
                        <div>
                          <strong>Unités concernées :</strong>{" "}
                          {meta.details_unites
                            .map((u) => `${u.numero_serie ?? u.produit_id ?? "Unité"} (${u.modele ?? "-"}, Qté ${u.quantite_reservee ?? 1})`)
                            .join(" ; ")}
                        </div>
                      )}
                      {photos.length > 0 && (
                        <div>
                          <strong>Photos justificatives :</strong> {photos.length} pièce(s) jointe(s)
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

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
