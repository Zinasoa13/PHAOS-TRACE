import { useState } from "react";
import PageHeader from "../components/ui/PageHeader";
import Badge from "../components/ui/Badge";
import CreateCompanyModal from "../components/modals/CreateCompanyModal";
import ConfigureCompanyModal from "../components/modals/ConfigureCompanyModal";
import { companies as seed } from "../data/mock";

export default function EntreprisesSection() {
  const [list, setList] = useState(seed);
  const [creating, setCreating] = useState(false);
  const [configuring, setConfiguring] = useState<string | null>(null);

  const create = (name: string) => {
    setList([...list, { id: list.length + 1, name, phase: "Phase de démarrage", regions: "—", nif: `NIF-DEMO-${4000 + list.length * 17}`, tagged: 0, sales: 0, validated: 0, models: "—", pv: 0, agents: 0 }]);
    setCreating(false);
  };

  return (
    <>
      <PageHeader title="Entreprises accompagnées" subtitle={`${list.length} entreprises anonymisées — aucune donnée réelle.`}
        action={<button className="btn primary" onClick={() => setCreating(true)}>+ Créer une entreprise</button>} />
      <div className="grid g3">
        {list.map((c) => (
          <div className="card" key={c.id}>
            <div className="row" style={{ justifyContent: "space-between" }}><b style={{ fontSize: 15 }}>{c.name}</b><span style={{ color: "var(--muted)", fontSize: 11 }}>{c.phase}</span></div>
            <p style={{ color: "var(--muted)", fontSize: 11 }}>SARLU · {c.regions} · {c.nif}</p>
            <div className="row" style={{ justifyContent: "space-around", textAlign: "center" }}>
              <div><b style={{ fontSize: 16 }}>{c.tagged}</b><br />Étiquetés</div>
              <div><b style={{ fontSize: 16 }}>{c.sales}</b><br />Ventes</div>
              <div><b style={{ fontSize: 16, color: "var(--green)" }}>{c.validated}</b><br />Validées</div>
            </div>
            <p style={{ fontSize: 11 }}>Modèles : {c.models} · PV : {c.pv} · Agents : {c.agents}</p>
            <div className="row"><Badge tone="amber">COOKTRACE</Badge><button className="btn" onClick={() => setConfiguring(c.name)}>Configurer</button></div>
          </div>
        ))}
      </div>
      {creating && <CreateCompanyModal nextName={`Entreprise ${list.length + 1}`} onCreate={create} onClose={() => setCreating(false)} />}
      {configuring && <ConfigureCompanyModal name={configuring} onClose={() => setConfiguring(null)} />}
    </>
  );
}
