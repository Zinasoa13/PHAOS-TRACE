import { type ReactNode } from "react";
import { Navigate, useParams, useNavigate, useLocation } from "react-router-dom";
import { type SectionId } from "../components/layout/Sidebar";
import WorkspaceLayout from "../components/layout/WorkspaceLayout";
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

  if (sectionId && !validSections.includes(sectionId as SectionId)) {
    return <Navigate to={`${basePath}/dashboard`} replace />;
  }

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
    <WorkspaceLayout basePath={basePath} active={currentSection} tag={tag} onChangeView={onChangeView ?? (() => navigate("/"))}>
      {views[currentSection]}
    </WorkspaceLayout>
  );
}
