import { useState } from "react";
import HomePage from "./pages/HomePage";
import AdminPage from "./pages/AdminPage";
import DemoBanner from "./components/layout/DemoBanner";

export type Space = "home" | "company" | "admin" | "institution";

export default function App() {
  const [space, setSpace] = useState<Space>("home");
  return (
    <>
      <DemoBanner />
      {space === "home" && <HomePage onSelect={setSpace} />}
      {space === "admin" && <AdminPage onChangeView={() => setSpace("home")} />}
      {/* "company" et "institution" : à brancher sur leurs propres pages */}
      {(space === "company" || space === "institution") && (
        <AdminPage onChangeView={() => setSpace("home")} />
      )}
    </>
  );
}
