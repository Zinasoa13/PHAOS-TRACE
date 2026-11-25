import { Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "./context/ThemeContext";
import HomePage from "./pages/HomePage";
import AdminPage from "./pages/AdminPage";
import DemoBanner from "./components/layout/DemoBanner";

export type Space = "home" | "company" | "admin" | "institution";

export default function App() {
  return (
    <ThemeProvider>
      <DemoBanner />
      <Routes>
        <Route path="/" element={<HomePage />} />
        
        {/* Espace Admin */}
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/:sectionId" element={<AdminPage />} />

        {/* Espace Entreprise */}
        <Route path="/company" element={<AdminPage />} />
        <Route path="/company/:sectionId" element={<AdminPage />} />

        {/* Espace Institution */}
        <Route path="/institution" element={<AdminPage />} />
        <Route path="/institution/:sectionId" element={<AdminPage />} />

        {/* Fallback */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ThemeProvider>
  );
}
