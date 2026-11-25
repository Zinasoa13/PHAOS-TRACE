import { useState } from "react";
import TopBar from "../components/layout/TopBar";
import Sidebar, { SectionId } from "../components/layout/Sidebar";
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

export default function AdminPage({ onChangeView }: { onChangeView: () => void }) {
  const [section, setSection] = useState<SectionId>("dashboard");

  const views: Record<SectionId, JSX.Element> = {
    dashboard: <DashboardSection />, entreprises: <EntreprisesSection />, qr: <QrManagementSection />,
    fiches: <FichesTechniquesSection />, verif: <VerificationSection />, alertes: <AlertesSection />,
    carte: <CarteSection />, rapports: <RapportsSection />, demo: <DemoLabSection onLaunch={setSection} />,
  };

  return (
    <>
      <TopBar admin onChangeView={onChangeView} />
      <div className="shell">
        <Sidebar active={section} onSelect={setSection} />
        <main className="main"><div className="container">{views[section]}</div></main>
      </div>
      <Footer />
    </>
  );
}
