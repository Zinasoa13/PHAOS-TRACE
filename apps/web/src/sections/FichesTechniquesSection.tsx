import { useState } from "react";
import PageHeader from "../components/ui/PageHeader";
import Callout from "../components/ui/Callout";
import Badge, { type Tone } from "../components/ui/Badge";
import Select from "../components/ui/Select";
import { fatanaSheets } from "../data/mock";

const STATUS: Record<string, [string, Tone]> = {
  ok: ["Conformité documentée", "green"], test: ["Résultat d'essai disponible", "blue"],
  eval: ["Évaluation en cours", "amber"], missing: ["Documentation manquante", "grey"],
};

function FatanaIcon() {
  return <svg width="52" height="58" viewBox="0 0 52 58"><ellipse cx="26" cy="54" rx="22" ry="3" fill="#e5e7eb" /><path d="M6 14h40l-4 38H10z" fill="#14171c" /><ellipse cx="26" cy="14" rx="20" ry="5" fill="#f26a10" /><rect x="19" y="36" width="14" height="10" fill="#f26a10" /></svg>;
}

export default function FichesTechniquesSection() {
  const [ent, setEnt] = useState("Toutes");
  const rows = fatanaSheets.filter((s) => ent === "Toutes" || s.code.startsWith(`ENT0${ent.slice(-1)}`));
  const spec: [string, keyof (typeof fatanaSheets)[number]][] = [["Masse", "mass"], ["Rendement", "eff"], ["Économie combustible", "saving"], ["Chambre combustion", "chamber"], ["Épaisseur insert", "insert"], ["Épaisseur coque", "shell"], ["Hauteur pose marmite", "pot"], ["Dimensions", "dim"], ["Durée de vie", "life"], ["Norme de référence", "norm"]];
  return (
    <>
      <PageHeader title="Fiches techniques des Fatana" subtitle="Illustrations génériques — ne représentent pas les produits réels des entreprises anonymisées." />
      <Select label="Entreprise" value={ent} onChange={setEnt} options={["Toutes", ...Array.from({ length: 6 }, (_, i) => `Entreprise ${i + 1}`)]} />
      <div style={{ margin: "14px 0" }}><Callout>Le statut « Conformité documentée » n'est jamais affiché sans justificatif associé. Normes de référence : NMG 106-1/2025 (charbon de bois / biocharbon) et NMG 106-3/2025 (bois de feu). Les seuils sont configurables par catégorie.</Callout></div>
      <div className="grid g3">
        {rows.map((s) => (
          <div className="card" key={s.code}>
            <h2>{s.name} <span className="mono" style={{ color: "var(--muted)" }}>{s.code}</span></h2>
            <div className="row" style={{ alignItems: "flex-start" }}>
              <FatanaIcon />
              <table style={{ fontSize: 11 }}><tbody>{[["Catégorie", s.cat], ["Combustible", s.fuel], ["Matériau", s.mat], ["Prix indicatif", s.price]].map(([k, v]) => <tr key={k}><td style={{ border: 0, padding: 2, color: "var(--muted)" }}>{k}</td><td style={{ border: 0, padding: 2 }}>{v}</td></tr>)}</tbody></table>
            </div>
            <table style={{ fontSize: 11, marginTop: 6 }}><tbody>{spec.map(([k, f]) => <tr key={k}><td style={{ border: 0, padding: 1, color: "var(--muted)" }}>{k}</td><td style={{ border: 0, padding: 1 }}>{String(s[f])}</td></tr>)}</tbody></table>
            <div className="row" style={{ justifyContent: "space-between", marginTop: 10 }}><Badge tone={STATUS[s.status][1]}>{STATUS[s.status][0]}</Badge><small>{s.units} unités</small></div>
          </div>
        ))}
      </div>
    </>
  );
}
