import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import KpiCard from "../components/ui/KpiCard";
import Badge from "../components/ui/Badge";
import Modal from "../components/ui/Modal";
import { REGIONS_MADAGASCAR } from "../constants/regions-madagascar";
import { deleteImportedMenages } from "../services/imports.api";
import {
  fetchMenages,
  type MenageItem,
  type StatutValidationMenage,
  type TypeOperationMenage,
} from "../services/menages.api";

export default function MenagesSection() {
  const [searchParams, setSearchParams] = useSearchParams();
  const lotFilter = searchParams.get("lot");
  const [menages, setMenages] = useState<MenageItem[]>([]);
  const [compteurs, setCompteurs] = useState({
    total: 0,
    validee: 0,
    non_validee: 0,
    vente: 0,
    distribution: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [purging, setPurging] = useState(false);
  const [search, setSearch] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [typeOperationFilter, setTypeOperationFilter] = useState<TypeOperationMenage | "">("");
  const [statutFilter, setStatutFilter] = useState<StatutValidationMenage | "">("");

  const chargerMenages = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchMenages({
        region: regionFilter || undefined,
        type_operation: typeOperationFilter || undefined,
        statut: statutFilter || undefined,
        lot: lotFilter || undefined,
        search: search.trim() || undefined,
      });
      setMenages(data.items);
      setCompteurs(data.compteurs);
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de charger la liste des ménages importés.",
      );
    } finally {
      setLoading(false);
    }
  }, [regionFilter, typeOperationFilter, statutFilter, lotFilter, search]);

  useEffect(() => {
    void chargerMenages();
  }, [chargerMenages]);

  const reinitialiserFiltres = () => {
    setSearch("");
    setRegionFilter("");
    setTypeOperationFilter("");
    setStatutFilter("");
    if (lotFilter) {
      setSearchParams({});
    }
  };

  const handlePurgerMenages = async () => {
    setPurging(true);
    setError("");
    setStatusMessage("");
    try {
      const res = await deleteImportedMenages(lotFilter || undefined);
      setConfirmOpen(false);
      setStatusMessage(`${res.elements_supprimes} ménage(s) importé(s) supprimé(s) en base.`);
      await chargerMenages();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : "Impossible de supprimer les données ménages.",
      );
    } finally {
      setPurging(false);
    }
  };

  const aDesFiltresActifs = Boolean(
    search || regionFilter || typeOperationFilter || statutFilter || lotFilter,
  );

  return (
    <>
      <PageHeader
        title="Ménages importés"
        subtitle={`${compteurs.total} ménage(s) enregistré(s) en base`}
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
          placeholder="Rechercher par nom, n° de série, fokontany, commune, région, CIN, téléphone..."
          style={{
            flex: "1 1 260px",
            maxWidth: 420,
            padding: "0.5rem 0.75rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--line)",
          }}
        />
        <select
          aria-label="Filtrer par région"
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          style={{
            padding: "0.5rem 0.75rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--line)",
          }}
        >
          <option value="">Toutes les régions</option>
          {REGIONS_MADAGASCAR.map((r) => (
            <option key={r.nom} value={r.nom}>
              {r.nom}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrer par type d'opération"
          value={typeOperationFilter}
          onChange={(e) =>
            setTypeOperationFilter(e.target.value as TypeOperationMenage | "")
          }
          style={{
            padding: "0.5rem 0.75rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--line)",
          }}
        >
          <option value="">Tous les canaux</option>
          <option value="VENTE">Vente</option>
          <option value="DISTRIBUTION">Distribution</option>
        </select>
        <select
          aria-label="Filtrer par statut de validation"
          value={statutFilter}
          onChange={(e) =>
            setStatutFilter(e.target.value as StatutValidationMenage | "")
          }
          style={{
            padding: "0.5rem 0.75rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--line)",
          }}
        >
          <option value="">Tous les statuts</option>
          <option value="VALIDEE">Validée</option>
          <option value="NON_VALIDEE">Non-validée</option>
        </select>
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          {aDesFiltresActifs && (
            <button
              type="button"
              className="btn"
              onClick={reinitialiserFiltres}
            >
              Réinitialiser les filtres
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
          <button
            type="button"
            className="btn"
            style={{ color: "#dc2626", borderColor: "#fecaca" }}
            disabled={loading || purging || menages.length === 0}
            onClick={() => setConfirmOpen(true)}
          >
            Supprimer les données
          </button>
          <Link to="/admin/imports" className="btn primary">
            Importer un fichier Excel
          </Link>
        </div>
      </div>

      {statusMessage && (
        <p role="status" style={{ color: "#15803d", marginBottom: "1rem" }}>
          {statusMessage}
        </p>
      )}

      {confirmOpen && (
        <Modal title="Confirmer la suppression des données" onClose={() => !purging && setConfirmOpen(false)}>
          <p style={{ marginTop: 0 }}>
            Voulez-vous vraiment supprimer {lotFilter ? "les ménages du lot sélectionné" : "toutes les données ménages importées"} en base de données ?
          </p>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
            <button type="button" className="btn" disabled={purging} onClick={() => setConfirmOpen(false)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn primary"
              style={{ background: "#dc2626", borderColor: "#dc2626" }}
              disabled={purging}
              onClick={() => void handlePurgerMenages()}
            >
              {purging ? "Suppression…" : "Confirmer la suppression"}
            </button>
          </div>
        </Modal>
      )}

      {error && (
        <p role="alert" style={{ color: "#dc2626", marginBottom: "1rem" }}>
          {error}
        </p>
      )}

      <div className="grid g3" style={{ marginBottom: 14 }}>
        <KpiCard label="Total ménages" value={compteurs.total} />
        <KpiCard tone="green" label="Validés" value={compteurs.validee} />
        <KpiCard tone="orange" label="Non validés" value={compteurs.non_validee} />
      </div>

      <div className="card" style={{ overflowX: "auto" }}>
        <table>
          <thead>
            <tr>
              <th>N°</th>
              <th>N° de série</th>
              <th>Nom et prénoms du chef de ménage</th>
              <th>Sexe</th>
              <th>Région (Faritra)</th>
              <th>District (Distrika)</th>
              <th>Commune (Kaominina)</th>
              <th>Fokontany</th>
              <th>Profession (Asa fanao)</th>
              <th>CIN</th>
              <th>Téléphone</th>
              <th>Adresse détaillée</th>
              <th>Personnes</th>
              <th>Adultes (Lehibe)</th>
              <th>Enfants (Ankizy)</th>
              <th>Sonia</th>
              <th>Entreprise</th>
              <th>Projet</th>
              <th>Distribution</th>
              <th>Régions du projet</th>
              <th>Canal</th>
              <th>Statut</th>
              <th>Date d&apos;import</th>
            </tr>
          </thead>
          <tbody>
            {menages.map((m) => {
              const canal =
                m.type_operation ??
                (m.distribution_id
                  ? "DISTRIBUTION"
                  : m.statut_vente === "VALIDEE"
                    ? "VENTE"
                    : null);
              const estValidee =
                m.statut_validation === "VALIDEE" ||
                m.achat_validee ||
                m.statut_vente === "VALIDEE";
              return (
              <tr key={m.id}>
                <td>{m.numero_ordre ?? "-"}</td>
                <td className="mono">{m.numero_serie ?? m.menage ?? "-"}</td>
                <td>
                  {m.anarana_sy_fanampiny_loham_pianakaviana ||
                    m.nom_chef_menage ||
                    m.nom ||
                    "-"}
                </td>
                <td>{m.lahy_vavy ?? m.sexe ?? "-"}</td>
                <td>
                  {m.faritra ?? m.region ? (
                    <Badge tone="grey">{m.faritra ?? m.region}</Badge>
                  ) : (
                    "-"
                  )}
                </td>
                <td>{m.distrika ?? m.district ?? "-"}</td>
                <td>{m.kaominina ?? m.commune ?? "-"}</td>
                <td>{m.fokontany ?? m.village ?? "-"}</td>
                <td>{m.asa_fanao ?? m.situation_professionnelle ?? "-"}</td>
                <td className="mono">
                  {m.laharan_ny_karapanondro ?? m.cin ?? "-"}
                </td>
                <td className="mono">
                  {m.laharana_telefaonina ?? m.telephone ?? "-"}
                </td>
                <td>{m.adiresy_mazava ?? m.adresse ?? "-"}</td>
                <td>
                  {m.isan_ny_ao_an_trano ?? m.nombre_personnes ?? "-"}
                </td>
                <td>{m.lehibe ?? m.nombre_adultes ?? "-"}</td>
                <td>{m.ankizy ?? m.nombre_enfants ?? "-"}</td>
                <td>{m.sonia ?? "-"}</td>
                <td>{m.entreprise || "-"}</td>
                <td>
                  {m.projet?.titre ?? "-"}
                  {m.projet?.nom_ministere ? (
                    <small className="cell-secondary">Ministère : {m.projet.nom_ministere}</small>
                  ) : null}
                  {m.projet?.nom_bailleur ? (
                    <small className="cell-secondary">Ministère : {m.projet.nom_bailleur}</small>
                  ) : null}
                </td>
                <td>
                  {m.distribution?.nom_projet ?? "-"}
                  {m.distribution?.region ? (
                    <small className="cell-secondary">{m.distribution.region}</small>
                  ) : null}
                </td>
                <td>
                  {m.projet?.regions?.length
                    ? m.projet.regions.join(", ")
                    : m.region ?? m.faritra ?? "-"}
                </td>
                <td>
                  {canal === "VENTE" ? (
                    <Badge tone="blue">Vente</Badge>
                  ) : canal === "DISTRIBUTION" ? (
                    <Badge tone="green">Distribution</Badge>
                  ) : (
                    <Badge tone="grey">Non défini</Badge>
                  )}
                </td>
                <td>
                  <Badge tone={estValidee ? "green" : "amber"}>
                    {estValidee ? "Validée" : "Non-validée"}
                  </Badge>
                </td>
                <td>{new Date(m.date_creation).toLocaleDateString("fr-FR")}</td>
              </tr>
              );
            })}
            {!menages.length && (
              <tr>
                <td colSpan={23} className="empty-cell">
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
