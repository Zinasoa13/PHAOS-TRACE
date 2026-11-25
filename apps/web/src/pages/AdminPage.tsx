import { type ReactNode } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import TopBar from "../components/layout/TopBar";
import Sidebar, { type SectionId } from "../components/layout/Sidebar";
import Footer from "../components/layout/Footer";
import DashboardSection from "../sections/DashboardSection";
import EntreprisesSection from "../sections/EntreprisesSection";
import QrManagementSection from "../sections/QrManagementSection";
import FichesTechniquesSection from "../sections/FichesTechniquesSection";
import VerificationSection from "../sections/VerificationSection";
import AlertesSection from "../sections/AlertesSection";
import CarteSection from "../sections/CarteSection";
import RapportsSection from "../sections/RapportsSection";
import DemoLabSection from "../sections/DemoLabSection";

export default function AdminPage({ onChangeView }: { onChangeView?: () => void }) {
  const { sectionId } = useParams<{ sectionId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();

  const currentPath = location.pathname;
  let basePath = "/admin";
  let tag = "· PHAOS — Administration";

  if (currentPath.startsWith("/company")) {
    basePath = "/company";
    tag = "· Entreprise 1 — Gestion";
  } else if (currentPath.startsWith("/institution")) {
    basePath = "/institution";
    tag = "· Vision Institutionnelle";
  }

  const validSections: SectionId[] = [
    "dashboard",
    "entreprises",
    "qr",
    "fiches",
    "verif",
    "alertes",
    "carte",
    "rapports",
    "demo",
  ];

  const currentSection: SectionId = validSections.includes(sectionId as SectionId)
    ? (sectionId as SectionId)
    : "dashboard";

  const handleLaunchDemo = (target: SectionId) => {
    navigate(`${basePath}/${target}`);
  };

  const views: Record<SectionId, ReactNode> = {
    dashboard: <DashboardSection />,
    entreprises: <EntreprisesSection />,
    qr: <QrManagementSection />,
    fiches: <FichesTechniquesSection />,
    verif: <VerificationSection />,
    alertes: <AlertesSection />,
    carte: <CarteSection />,
    rapports: <RapportsSection />,
    demo: <DemoLabSection onLaunch={handleLaunchDemo} />,
  };

  return (
    <>
      <TopBar tag={tag} onChangeView={onChangeView ?? (() => navigate("/"))} />
      <div className="shell">
        <Sidebar
          basePath={basePath}
          active={currentSection}
          onSelect={(s) => navigate(`${basePath}/${s}`)}
        />
        <main className="main">
          <div className="container">{views[currentSection]}</div>
        </main>
      </div>
      <Footer />
    </>
  );
}
