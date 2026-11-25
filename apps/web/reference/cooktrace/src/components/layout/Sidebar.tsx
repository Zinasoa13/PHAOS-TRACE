import { LayoutGrid, Building2, QrCode, Flame, ShieldCheck, Bell, Map, FileText, FlaskConical } from "lucide-react";
import type { ReactNode } from "react";

export type SectionId = "dashboard" | "entreprises" | "qr" | "fiches" | "verif" | "alertes" | "carte" | "rapports" | "demo";

export const NAV: { id: SectionId; label: string; icon: ReactNode }[] = [
  { id: "dashboard", label: "Tableau de bord", icon: <LayoutGrid size={14} /> },
  { id: "entreprises", label: "Entreprises", icon: <Building2 size={14} /> },
  { id: "qr", label: "QR Management", icon: <QrCode size={14} /> },
  { id: "fiches", label: "Fiches techniques", icon: <Flame size={14} /> },
  { id: "verif", label: "Vérification", icon: <ShieldCheck size={14} /> },
  { id: "alertes", label: "Alertes", icon: <Bell size={14} /> },
  { id: "carte", label: "Carte", icon: <Map size={14} /> },
  { id: "rapports", label: "Rapports & Résultats", icon: <FileText size={14} /> },
  { id: "demo", label: "Demo Lab", icon: <FlaskConical size={14} /> },
];

export default function Sidebar({ active, onSelect }: { active: SectionId; onSelect: (s: SectionId) => void }) {
  return (
    <nav className="sidebar">
      {NAV.map((n) => (
        <button key={n.id} className={`nav ${active === n.id ? "on" : ""}`} onClick={() => onSelect(n.id)}>{n.icon}{n.label}</button>
      ))}
    </nav>
  );
}
