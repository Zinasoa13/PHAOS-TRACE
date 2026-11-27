import { LayoutGrid, Building2, QrCode, Flame, ShieldCheck, Bell, Map, FileText, FlaskConical, Users, Upload, Search, ScanLine, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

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

export default function Sidebar({
  basePath = "/admin",
  active,
  onSelect,
}: {
  basePath?: string;
  active?: SectionId;
  onSelect?: (s: SectionId) => void;
}) {
  return (
    <nav className="sidebar">
      {NAV.map((n) => (
        <NavLink
          key={n.id}
          to={`${basePath}/${n.id}`}
          onClick={() => onSelect?.(n.id)}
          className={({ isActive }) => `nav ${isActive || active === n.id ? "on" : ""}`}
          style={{ textDecoration: "none" }}
        >
          {n.icon}
          {n.label}
        </NavLink>
      ))}
      <div style={{ borderTop: '1px solid var(--line)', margin: '10px 0' }} />
      <NavLink to="/admin/users" className={({ isActive }) => `nav ${isActive ? "on" : ""}`} style={{ textDecoration: 'none' }}><Users size={14} />Utilisateurs</NavLink>
      <NavLink to="/admin/imports" className={({ isActive }) => `nav ${isActive ? "on" : ""}`} style={{ textDecoration: 'none' }}><Upload size={14} />Import / Export</NavLink>
      <NavLink to="/admin/qrcodes/activation" className={({ isActive }) => `nav ${isActive ? "on" : ""}`} style={{ textDecoration: 'none' }}><ScanLine size={14} />Activation QR</NavLink>
      <NavLink to="/admin/inventory/anomalies" className={({ isActive }) => `nav ${isActive ? "on" : ""}`} style={{ textDecoration: 'none' }}><TriangleAlert size={14} />Anomalies inventaire</NavLink>
      <NavLink to="/products/search" className={({ isActive }) => `nav ${isActive ? "on" : ""}`} style={{ textDecoration: 'none' }}><Search size={14} />Produits / traçabilité</NavLink>
    </nav>
  );
}
