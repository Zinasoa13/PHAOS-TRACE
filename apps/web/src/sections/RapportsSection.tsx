import { useState } from "react";
import { Printer, Download } from "lucide-react";
import PageHeader from "../components/ui/PageHeader";
import KpiCard from "../components/ui/KpiCard";
import Select from "../components/ui/Select";
import MonthlyLineChart from "../components/charts/MonthlyLineChart";
import RegionBarChart from "../components/charts/RegionBarChart";
import { reportRows } from "../data/mock";

const KPIS: [string, string, "green"?][] = [["Distributions déclarées", "978"], ["Réceptions confirmées", "913"], ["Vérifiées", "702"], ["Validées", "621", "green"], ["Ménages bénéficiaires", "978"], ["Régions / communes", "16 / 19"], ["Sensibilisations", "579"], ["Recettes déclarées", "25 859 800 Ar"]];

function toCsv() {
  const csv = ["Entreprise;Déclarées;Réceptionnées;Vérifiées;Validées;Taux", ...reportRows.map((r) => r.join(";"))].join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob(["\ufeff" + csv], { type: "text/csv" }));
  a.download = "rapport-cooktrace.csv"; a.click();
}

export default function RapportsSection() {
  const [generated, setGenerated] = useState(true);
  return (
    <>
      <PageHeader title="Rapports & Résultats" subtitle="Rapports filtrables, imprimables (PDF via le navigateur) et exportables en CSV." />
      <div className="grid g4 no-print">
        <Select label="Modèle de rapport" options={["Rapport consolidé des résultats"]} />
        <Select label="Entreprises" options={["Toutes"]} />
        <Select label="Région" options={["Toutes"]} />
        <Select label="Période" options={["Mai → Oct. 2026"]} />
      </div>
      <div className="row no-print" style={{ margin: "14px 0" }}>
        <button className="btn primary" onClick={() => setGenerated(true)}>Générer le rapport</button>
        <button className="btn dark" onClick={() => window.print()}><Printer size={12} /> Imprimer / PDF</button>
        <button className="btn" onClick={toCsv}><Download size={12} /> Exporter CSV (Excel)</button>
      </div>
      {generated && (
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div><small style={{ color: "var(--orange)", fontWeight: 700 }}>PHAOS COOKTRACE</small><h2 style={{ fontSize: 18, margin: 0 }}>Rapport consolidé des résultats</h2>
              <small>Période : mai – octobre 2026 · Périmètre : 6 entreprises anonymisées · Généré le 23/11/2026</small></div>
            <span className="btn">PHAOS</span>
          </div>
          <div className="callout amber" style={{ margin: "14px 0" }}><b>Données de démonstration — fictives</b></div>
          <div className="grid g4">{KPIS.map(([l, v, t]) => <KpiCard key={l} label={l} value={v} tone={t} />)}</div>
          <div className="grid g2" style={{ margin: "16px 0" }}>
            <div><h2>Évolution mensuelle</h2><MonthlyLineChart series={[{ key: "ventes", color: "#f26a10" }, { key: "validees", color: "#1272c8" }]} /></div>
            <div><h2>Par région</h2><RegionBarChart /></div>
          </div>
          <table>
            <thead style={{ background: "var(--soft)" }}><tr>{["Entreprise", "Déclarées", "Réceptionnées", "Vérifiées", "Validées", "Taux"].map((h) => <th key={h}>{h}</th>)}</tr></thead>
            <tbody>{reportRows.map((r) => <tr key={r[0]}>{r.map((c, i) => <td key={i}>{c}</td>)}</tr>)}</tbody>
          </table>
          <p style={{ fontSize: 10 }}><b>Méthode :</b> une distribution est comptée « validée » uniquement après réception confirmée, vérification et validation par un contrôleur. Les opérations rejetées, retournées ou annulées sont exclues. Aucun impact environnemental n'est déduit automatiquement des ventes.</p>
        </div>
      )}
    </>
  );
}
