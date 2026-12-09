import { LayoutGrid, Building2, Flame, ShieldCheck, Bell, Map, FileText, FlaskConical, Users, Upload, Search, ScanLine, CreditCard, Home, FolderOpen, Landmark, Package, Boxes } from "lucide-react";
import type { ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { useAuthStore } from "../../store/auth.store";

export type SectionId = "dashboard" | "entreprises" | "fiches" | "menages" | "verif" | "alertes" | "carte" | "rapports" | "demo";

export const NAV: { id: SectionId; label: string; icon: ReactNode }[] = [
  { id: "dashboard", label: "Tableau de bord", icon: <LayoutGrid size={14} /> },
  { id: "entreprises", label: "Entreprises", icon: <Building2 size={14} /> },
  { id: "fiches", label: "Fiches techniques", icon: <Flame size={14} /> },
  { id: "menages", label: "Ménages", icon: <Home size={14} /> },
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
  className,
  onNavigate,
}: {
  basePath?: string;
  active?: SectionId;
  onSelect?: (s: SectionId) => void;
  className?: string;
  onNavigate?: () => void;
}) {
  const role = useAuthStore((state) => state.role)?.toUpperCase();
  const location = useLocation();
  const isSuperAdmin = role === "SUPER_ADMIN" || role === "SUPERADMIN";
  const canViewReports = isSuperAdmin ||
    role === "COMPANY_MANAGER" || role === "RESPONSABLE_ENTREPRISE" ||
    role === "MINISTRY" || role === "DONOR" || role === "MINISTERE" || role === "BAILLEUR";
  return (
    <nav className={className ?? "sidebar"} aria-label="Navigation principale">
      {NAV.filter((n) => n.id !== "rapports" || canViewReports).map((n) => (
        <NavLink
          key={n.id}
          to={`${basePath}/${n.id}`}
          onClick={() => { onSelect?.(n.id); onNavigate?.(); }}
          className={({ isActive }) => `nav ${isActive || active === n.id ? "on" : ""}`}
          style={{ textDecoration: "none" }}
        >
          {n.icon}
          {n.label}
        </NavLink>
      ))}
      <div style={{ borderTop: '1px solid var(--line)', margin: '10px 0' }} />
      {isSuperAdmin && <>
        <NavLink to="/admin/abonnements" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><CreditCard size={14} />Abonnement</NavLink>
        <NavLink to="/admin/garantie" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><ShieldCheck size={14} />GARANTIE</NavLink>
        <NavLink to="/admin/sav/arbitrage" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><ShieldCheck size={14} />Arbitrage SAV</NavLink>
        <NavLink to="/admin/users" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><Users size={14} />Utilisateurs</NavLink>
        <NavLink to="/admin/bailleurs-ministeres" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><Landmark size={14} />Bailleurs / Ministères</NavLink>
        <NavLink to="/admin/produits" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><Package size={14} />Produits</NavLink>
        <NavLink to="/admin/entrepots" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><Boxes size={14} />Entrepôts</NavLink>
        <NavLink to="/admin/imports" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><Upload size={14} />Import / Export</NavLink>
        <NavLink to="/admin/projets" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><FolderOpen size={14} />Projets</NavLink>
        <NavLink to="/admin/rapports/objectifs-distribution" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><FolderOpen size={14} />Objectifs Régions</NavLink>
        <NavLink end to="/admin/qrcodes" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><ScanLine size={14} />QR Code</NavLink>
        <NavLink to="/admin/qrcodes/activation" onClick={onNavigate} className={({ isActive }) => `nav ${isActive ? "on" : ""}`}><ScanLine size={14} />Activation QR</NavLink>
      </>}
      {(isSuperAdmin || role === "COMPANY_MANAGER" || role === "RESPONSABLE_ENTREPRISE" || role === "STOCK_MANAGER" || role === "RESPONSABLE_STOCK") && (
        <NavLink
          to={`${basePath}/stock`}
          onClick={onNavigate}
          className={({ isActive }) => `nav ${isActive ? "on" : ""}`}
        >
          <Boxes size={14} />STOCK
        </NavLink>
      )}
      {(role === "STOCK_MANAGER" || role === "RESPONSABLE_STOCK") && (
        <NavLink
          to="/admin/qrcodes/activation"
          onClick={onNavigate}
          className={({ isActive }) => `nav ${isActive ? "on" : ""}`}
        >
          <ScanLine size={14} />Activation QR code
        </NavLink>
      )}
      {(isSuperAdmin || role === "COMPANY_MANAGER" || role === "RESPONSABLE_ENTREPRISE" || role === "STOCK_MANAGER" || role === "RESPONSABLE_STOCK") && (
        <NavLink
          to={`${basePath}/distributions`}
          onClick={onNavigate}
          className={({ isActive }) => `nav ${isActive ? "on" : ""}`}
        >
          <Package size={14} />Distributions
        </NavLink>
      )}
      {(isSuperAdmin || role === "COMPANY_MANAGER" || role === "RESPONSABLE_ENTREPRISE") && (
        <NavLink
          to={`${basePath}/ventes`}
          onClick={onNavigate}
          className={({ isActive }) => `nav ${isActive ? "on" : ""}`}
        >
          <FileText size={14} />Ventes
        </NavLink>
      )}
      <NavLink to="/products/search" onClick={onNavigate} className={({ isActive }) => `nav ${isActive || location.pathname.startsWith('/products/') ? "on" : ""}`}><Search size={14} />Produits / traçabilité</NavLink>
    </nav>
  );
}
