import { useState } from "react";
import { MapContainer, TileLayer, CircleMarker } from "react-leaflet";
import PageHeader from "../components/ui/PageHeader";
import Select from "../components/ui/Select";
import Callout from "../components/ui/Callout";
import { mapPoints, type Coverage } from "../data/mock";

const COLOR: Record<Coverage, string> = { covered: "#1f9a4e", low: "#f26a10", none: "#d6303a", ongoing: "#1272c8" };

export default function CarteSection() {
  const [sel, setSel] = useState<(typeof mapPoints)[number] | null>(null);
  const [layers, setLayers] = useState({ cov: true, sales: true, pv: true });
  return (
    <>
      <PageHeader title="Cartographie interactive de Madagascar" subtitle="Couverture, ventes, distributions et points de vente — localisations agrégées." />
      <div className="grid g4">
        <Select label="Entreprise" options={["Toutes", ...Array.from({ length: 6 }, (_, i) => `Entreprise ${i + 1}`)]} />
        <Select label="Statut" options={["Tous", "Validée", "Vérifiée"]} />
        <Select label="Modèle" options={["Tous", "FA01", "FA02", "FA03"]} />
        <Select label="Période" options={["6 mois", "3 mois", "12 mois"]} />
      </div>
      <div className="row" style={{ margin: "12px 0" }}>
        {([["cov", "Couverture régionale"], ["sales", "Ventes & distributions"], ["pv", "Points de vente / stockage"]] as const).map(([k, l]) => (
          <label key={k}><input type="checkbox" checked={layers[k]} onChange={(e) => setLayers({ ...layers, [k]: e.target.checked })} /> {l}</label>
        ))}
      </div>
      <div className="grid" style={{ gridTemplateColumns: "2.3fr 1fr" }}>
        <MapContainer center={[-19.5, 46.8]} zoom={6} style={{ height: 450, borderRadius: 10 }}>
          <TileLayer attribution="© OpenStreetMap — points fictifs PHAOS COOKTRACE" url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {layers.cov && mapPoints.map((p) => (
            <CircleMarker key={p.name} center={[p.lat, p.lng]} radius={p.cov === "none" ? 14 : 12 + p.sales / 12}
              pathOptions={{ color: COLOR[p.cov], fillOpacity: p.cov === "none" ? 0.05 : 0.3 }} eventHandlers={{ click: () => setSel(p) }} />
          ))}
        </MapContainer>
        <div className="card"><h2>Fiche territoriale</h2>
          {sel ? <div><b>{sel.name}</b><p>Entreprise : {sel.ent}</p><p>Ventes : {sel.sales}</p><p>Couverture : {sel.cov === "none" ? "Non couverte" : "Faible"}</p></div> : <p style={{ color: "var(--muted)" }}>Cliquez sur une région de la carte.</p>}
        </div>
      </div>
      <div className="row" style={{ margin: "10px 0", fontSize: 11 }}>
        {([["covered", "Région couverte (>3 % validés)"], ["low", "Couverture faible"], ["none", "Non couverte"], ["ongoing", "Opération en cours"]] as const).map(([k, l]) => (
          <span key={k}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: "50%", background: COLOR[k], marginRight: 4 }} />{l}</span>
        ))}
      </div>
      <Callout>Coordonnées fictives de simulation, rattachées à la région déclarée. Aucune frontière administrative n'est tracée ; les cercles représentent des agrégats régionaux. Les entreprises anonymisées ne sont pas réellement implantées aux lieux présentés.</Callout>
    </>
  );
}
