import type { ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { QrCode, Store, ShieldCheck, BarChart3, Factory, SlidersHorizontal, Landmark, ArrowRight } from "lucide-react";
import TopBar from "../components/layout/TopBar";
import Footer from "../components/layout/Footer";
import type { Space } from "../App";

const SPACES: { id: Space; letter: string; icon: ReactNode; title: string; sub: string; text: string; cta: string }[] = [
  { id: "company", letter: "A", icon: <Factory />, title: "ENTREPRISE 1", sub: "Espace de gestion commerciale et opérationnelle", text: "Gérez vos Fatana, vos stocks, vos ventes, vos bénéficiaires et vos résultats en temps réel.", cta: "Accéder à l'espace entreprise" },
  { id: "admin", letter: "B", icon: <SlidersHorizontal />, title: "PHAOS — ADMINISTRATION", sub: "Espace de supervision et d'accompagnement", text: "Administrez les entreprises accompagnées, les QR codes, les données, les vérifications et les performances.", cta: "Accéder au pilotage PHAOS" },
  { id: "institution", letter: "C", icon: <Landmark />, title: "VISION INSTITUTIONNELLE", sub: "Espace de suivi et d'analyse des résultats", text: "Consultez les indicateurs consolidés, la couverture géographique, les distributions vérifiées et les résultats de la cuisson propre.", cta: "Consulter le tableau de bord institutionnel" },
];

export default function HomePage({ onSelect }: { onSelect?: (s: Space) => void }) {
  const navigate = useNavigate();

  const handleSelect = (spaceId: Space) => {
    onSelect?.(spaceId);
    navigate(`/${spaceId}`);
  };

  return (
    <>
      <TopBar />
      <section className="hero"><div className="container" style={{ maxWidth: 900 }}>
        <small style={{ color: "var(--orange)", letterSpacing: ".15em", fontWeight: 700 }}>FROM FATANA TO IMPACT</small>
        <h1>PHAOS COOK<b>TRACE</b></h1>
        <p style={{ fontSize: 16 }}>Plateforme intégrée de traçabilité et de suivi des foyers améliorés</p>
        <div>{[[<QrCode size={13} />, "Identifier"], [<Store size={13} />, "Distribuer"], [<ShieldCheck size={13} />, "Vérifier"], [<BarChart3 size={13} />, "Mesurer"]].map(([i, l], k) => <span className="pill" key={k}>{i}{l}</span>)}</div>
        <p style={{ color: "var(--hero-quote)", maxWidth: 640, fontWeight: 600, marginTop: 28 }}>« Une solution numérique proposée par PHAOS pour renforcer la traçabilité, professionnaliser la distribution et mesurer les résultats des initiatives de cuisson propre à Madagascar. »</p>
      </div></section>
      <section className="container" style={{ maxWidth: 900, padding: "36px 16px" }}>
        <p style={{ textAlign: "center", letterSpacing: ".1em", fontWeight: 700, color: "var(--muted)" }}>CHOISISSEZ UN ESPACE DE DÉMONSTRATION</p>
        <div className="grid g3">
          {SPACES.map((s) => (
            <div key={s.id} className="card space">
              <div className="row" style={{ justifyContent: "space-between" }}><div className="ico">{s.icon}</div><span style={{ fontSize: 30, fontWeight: 800, color: "var(--faint)" }}>{s.letter}</span></div>
              <h3>{s.title}</h3><p className="acc">{s.sub}</p><p style={{ color: "var(--muted)", minHeight: 60 }}>{s.text}</p>
              <button className="btn dark" style={{ width: "100%", display: "flex", justifyContent: "space-between" }} onClick={() => handleSelect(s.id)}>{s.cta}<ArrowRight size={13} /></button>
            </div>
          ))}
        </div>
        <p style={{ textAlign: "center", fontSize: 10, color: "var(--muted)", marginTop: 20 }}>Démonstrateur public sans compte : les trois profils servent à présenter différentes interfaces et ne constituent pas un mécanisme sécurisé de contrôle des accès. Toutes les données sont fictives.</p>
      </section>
      <Footer />
    </>
  );
}
