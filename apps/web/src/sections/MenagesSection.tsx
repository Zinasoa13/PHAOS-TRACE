import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import KpiCard from "../components/ui/KpiCard";
import Badge from "../components/ui/Badge";
import {
  fetchImportedMenages,
  type PersistedMenageItem,
} from "../services/imports.api";

export default function MenagesSection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const lotFilter = searchParams.get("lot");
  const [menages, setMenages] = useState<PersistedMenageItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const chargerMenages = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchImportedMenages();
      setMenages(data);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger la liste des ménages importés.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void chargerMenages();
  }, [chargerMenages]);

  const filtered = useMemo(() => {
    const base = lotFilter
      ? menages.filter((m) => m.lot_import_id === lotFilter)
      : menages;
    const q = search.trim().toLowerCase();
    if (!q) return base;
    return base.filter((m) =>
      [
        m.nom_chef_menage,
        m.nom,
        m.entreprise,
        m.telephone,
        m.village,
        m.commune,
        m.district,
        m.region,
        m.menage,
        m.cin,
        m.source_energie,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(q)),
    );
  }, [menages, search, lotFilter]);

  const totalValides = menages.filter((m) => m.achat_validee).length;
  const totalNonValides = menages.length - totalValides;

  return (
    <>
      <PageHeader
        title="Ménages importés"
        subtitle={`${menages.length} ménage(s) enregistré(s) via import Excel`}
      />

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          gap: "0.75rem",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: "1rem",
        }}
      >
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Rechercher par nom, ménage, village, région, entreprise, téléphone..."
          style={{
            flex: "1 1 280px",
            maxWidth: 460,
            padding: "0.5rem 0.75rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--line)",
          }}
        />
        <div style={{ display: "flex", gap: "0.5rem" }}>
          {lotFilter && (
            <button
              type="button"
              className="btn"
              onClick={() => setSearchParams({})}
            >
              Voir tous les ménages
            </button>
          )}
          <button
            type="button"
            className="btn"
            onClick={() => void chargerMenages()}
            disabled={loading}
          >
            {loading ? "Actualisation…" : "Actualiser"}
          </button>
          <Link to="/admin/imports" className="btn primary">
            Importer un fichier Excel
          </Link>
        </div>
      </div>

      {error && (
        <p role="alert" style={{ color: "#dc2626", marginBottom: "1rem" }}>
          {error}
        </p>
      )}

      <div className="grid g3" style={{ marginBottom: 14 }}>
        <KpiCard label="Total ménages" value={menages.length} />
        <KpiCard tone="green" label="Achats validés" value={totalValides} />
        <KpiCard tone="amber" label="Achats non validés" value={totalNonValides} />
      </div>

      <div className="card" style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>Nom / Chef de ménage</th>
              <th>Entreprise</th>
              <th>Téléphone</th>
              <th>Village / Commune</th>
              <th>Région / District</th>
              <th>Ménage</th>
              <th>Source d&apos;énergie</th>
              <th>Achat</th>
              <th>Date d&apos;import</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => (
              <tr key={m.id}>
                <td>{m.nom_chef_menage || m.nom || "-"}</td>
                <td>{m.entreprise || "-"}</td>
                <td className="mono">{m.telephone || "-"}</td>
                <td>{m.village || m.commune || "-"}</td>
                <td>{m.region || m.district || "-"}</td>
                <td className="mono">{m.menage || "-"}</td>
                <td>
                  {m.source_energie
                    ? m.source_energie_precision
                      ? `${m.source_energie} (${m.source_energie_precision})`
                      : m.source_energie
                    : "-"}
                </td>
                <td>
                  <Badge tone={m.achat_validee ? "green" : "amber"}>
                    {m.achat_validee ? "validée" : "non-validée"}
                  </Badge>
                </td>
                <td>{new Date(m.date_creation).toLocaleDateString("fr-FR")}</td>
              </tr>
            ))}
            {!filtered.length && (
              <tr>
                <td colSpan={9} className="empty-cell">
                  {loading
                    ? "Chargement des ménages…"
                    : "Aucun ménage importé via Excel."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}
