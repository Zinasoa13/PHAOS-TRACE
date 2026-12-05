import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useEffect } from 'react';
import type { ReactNode } from "react";
import { ThemeProvider } from "./context/ThemeContext";
import HomePage from "./pages/HomePage";
import AdminPage from "./pages/AdminPage";
import CreateUserPage from "./pages/CreateUserPage";
import LoginPage from "./pages/LoginPage";
import ImportReviewPage from "./pages/ImportReviewPage";
import ActivationQrPage from "./pages/ActivationQrPage";
import QrCodesPage from "./pages/QrCodesPage";
import DemoBanner from "./components/layout/DemoBanner";
import { useAuthStore, getRoleDefaultPath } from "./store/auth.store";
import AnomaliesInventairePage from "./pages/AnomaliesInventairePage";
import TransfersReconciliationPage from "./pages/TransfersReconciliationPage";
import ProduitDetailPage from "./pages/ProduitDetailPage";
import UsersPage from "./pages/UsersPage";
import ImportExportPage from "./pages/ImportExportPage";
import BailleursMinisteresPage from "./pages/BailleursMinisteresPage";
import ProduitsPage from "./pages/ProduitsPage";
import StockPage from "./pages/StockPage";
import EntrepotsPage from "./pages/EntrepotsPage";
import DistributionsPage from "./pages/DistributionsPage";
import ProjetsPage from "./pages/ProjetsPage";
import RechercheProduitPage from "./pages/RechercheProduitPage";
import SubscriptionsAdminPage from "./pages/SubscriptionsAdminPage";
import DonorMinistryDashboardPage from "./pages/DonorMinistryDashboardPage";
import OrdersManagementPage from "./pages/OrdersManagementPage";
import OrdersReconciliationPage from "./pages/OrdersReconciliationPage";
import SubscriptionExpiredLockScreen from "./components/subscription/SubscriptionExpiredLockScreen";
import type { SectionId } from "./components/layout/Sidebar";

export type Space = "home" | "company" | "admin" | "institution";

const ADMIN_SECTIONS: SectionId[] = [
  "dashboard", "entreprises", "fiches", "menages", "verif", "alertes", "carte", "rapports", "demo",
];

function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: ReactNode;
  allowedRoles?: string[];
}) {
  const { isAuthenticated, role, isLoading } = useAuthStore();
  const location = useLocation();

  if (isLoading) {
    return <main role="status" className="auth-loading">Vérification de la session…</main>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  if (allowedRoles && allowedRoles.length > 0) {
    const userRole = (role || "").toUpperCase();
    const isSuperAdmin = userRole === "SUPER_ADMIN" || userRole === "SUPERADMIN";

    if (!isSuperAdmin) {
      const isAllowed = allowedRoles.some((r) => r.toUpperCase() === userRole);
      if (!isAllowed) {
        return <Navigate to={getRoleDefaultPath(role || undefined)} replace />;
      }
    }
  }

  return <>{children}</>;
}

export default function App() {
  const restoreSession = useAuthStore((state) => state.restoreSession);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const subscriptionExpired = useAuthStore((state) => state.subscriptionExpired);
  const subscriptionExpiredInfo = useAuthStore((state) => state.subscriptionExpiredInfo);
  const clearSubscriptionExpired = useAuthStore((state) => state.clearSubscriptionExpired);
  const logout = useAuthStore((state) => state.logout);

  useEffect(() => { void restoreSession(); }, [restoreSession]);
  return (
    <ThemeProvider>
      <DemoBanner />
      <SubscriptionExpiredLockScreen
        isOpen={isAuthenticated && subscriptionExpired}
        message={subscriptionExpiredInfo?.message}
        dateExpiration={subscriptionExpiredInfo?.dateExpiration}
        pourcentageRestant={subscriptionExpiredInfo?.pourcentageRestant}
        onRetry={() => {
          clearSubscriptionExpired();
          void restoreSession();
        }}
        onLogout={() => void logout()}
      />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/login" element={<LoginPage />} />

        <Route path="/products/search" element={<ProtectedRoute><RechercheProduitPage /></ProtectedRoute>} />
        <Route path="/products/:id" element={<ProtectedRoute><ProduitDetailPage /></ProtectedRoute>} />

        <Route path="/admin/abonnements" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><SubscriptionsAdminPage /></ProtectedRoute>} />
        <Route path="/admin/commandes" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><OrdersManagementPage /></ProtectedRoute>} />
        <Route path="/admin/commandes/rapprochement" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><OrdersReconciliationPage /></ProtectedRoute>} />
        <Route path="/admin/expeditions/rapprochement" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><OrdersReconciliationPage /></ProtectedRoute>} />
        <Route path="/admin/users" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><UsersPage /></ProtectedRoute>} />
        <Route path="/admin/bailleurs-ministeres" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><BailleursMinisteresPage /></ProtectedRoute>} />
        <Route path="/admin/produits" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><ProduitsPage /></ProtectedRoute>} />
        <Route path="/admin/stock" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN", "COMPANY_MANAGER", "RESPONSABLE_ENTREPRISE", "STOCK_MANAGER", "RESPONSABLE_STOCK"]}><StockPage /></ProtectedRoute>} />
        <Route path="/admin/entrepots" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><EntrepotsPage /></ProtectedRoute>} />
        <Route path="/admin/distributions" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN", "COMPANY_MANAGER", "RESPONSABLE_ENTREPRISE", "STOCK_MANAGER", "RESPONSABLE_STOCK"]}><DistributionsPage /></ProtectedRoute>} />
        <Route path="/admin/imports" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><ImportExportPage /></ProtectedRoute>} />
        <Route path="/admin/projets" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><ProjetsPage /></ProtectedRoute>} />
        <Route path="/admin/qrcodes" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><QrCodesPage /></ProtectedRoute>} />
        <Route path="/admin/qr" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><Navigate to="/admin/imports" replace /></ProtectedRoute>} />
        <Route path="/admin" element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><Navigate to="/admin/dashboard" replace /></ProtectedRoute>} />
        {ADMIN_SECTIONS.map((sectionId) => (
          <Route
            key={sectionId}
            path={`/admin/${sectionId}`}
            element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><AdminPage sectionId={sectionId} /></ProtectedRoute>}
          />
        ))}

        <Route
          path="/company"
          element={
            <ProtectedRoute
              allowedRoles={[
                "COMPANY_MANAGER",
                "RESPONSABLE_ENTREPRISE",
                "STOCK_MANAGER",
                "RESPONSABLE_STOCK",
              ]}
            >
              <AdminPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/company/stock"
          element={
            <ProtectedRoute
              allowedRoles={[
                "COMPANY_MANAGER",
                "RESPONSABLE_ENTREPRISE",
                "STOCK_MANAGER",
                "RESPONSABLE_STOCK",
              ]}
            >
              <StockPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/company/distributions"
          element={
            <ProtectedRoute
              allowedRoles={["COMPANY_MANAGER", "RESPONSABLE_ENTREPRISE", "STOCK_MANAGER", "RESPONSABLE_STOCK"]}
            >
              <DistributionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/company/:sectionId"
          element={
            <ProtectedRoute
              allowedRoles={[
                "COMPANY_MANAGER",
                "RESPONSABLE_ENTREPRISE",
                "STOCK_MANAGER",
                "RESPONSABLE_STOCK",
              ]}
            >
              <AdminPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/institution"
          element={
            <ProtectedRoute
              allowedRoles={["MINISTRY", "DONOR", "MINISTERE", "BAILLEUR"]}
            >
              <DonorMinistryDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/institution/:sectionId"
          element={
            <ProtectedRoute
              allowedRoles={["MINISTRY", "DONOR", "MINISTERE", "BAILLEUR"]}
            >
              <DonorMinistryDashboardPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/users/new"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <CreateUserPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/qrcodes/activation"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <ActivationQrPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/activation"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <Navigate to="/admin/qrcodes/activation" replace />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/inventory/anomalies"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <AnomaliesInventairePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/inventaire/anomalies"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <Navigate to="/admin/inventory/anomalies" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/anomalies-inventaire"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <Navigate to="/admin/inventory/anomalies" replace />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/transfers/reconciliation"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <TransfersReconciliationPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/transfers"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <Navigate to="/admin/transfers/reconciliation" replace />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/rapprochement-transferts"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <Navigate to="/admin/transfers/reconciliation" replace />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/imports/:id/review"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <ImportReviewPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/imports/review"
          element={
            <ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}>
              <ImportReviewPage />
            </ProtectedRoute>
          }
        />

        <Route
          path="/admin/*"
          element={<ProtectedRoute allowedRoles={["SUPER_ADMIN", "SUPERADMIN"]}><Navigate to="/admin/dashboard" replace /></ProtectedRoute>}
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ThemeProvider>
  );
}