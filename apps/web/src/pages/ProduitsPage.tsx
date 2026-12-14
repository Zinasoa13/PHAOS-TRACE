import { useEffect, useMemo, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import WorkspaceLayout from "../components/layout/WorkspaceLayout";
import TablePagination from "../components/ui/TablePagination";
import { usePagination } from "../hooks/usePagination";
import { useQrActivationRealtime } from "../hooks/useQrActivationRealtime";
import {
  previewImportProductsFile,
  type ImportParseError,
} from "../services/imports.api";
import {
  produitsApi,
  type AspectsTechniquesProduit,
  type Produit,
} from "../services/produits.api";
import { qrcodesApi } from "../services/qrcodes.api";

interface ProduitBrouillon {
  id?: string;
  lot_import_id?: string;
  numero_serie: string;
  numero_lot: string;
  entreprise?: string;
  categorie?: string;
  modele: string;
  combustible?: string;
  materiau?: string;
  prix_indicatif?: number;
  masse?: number;
  rendement?: number;
  economie_combustible?: number;
  dimensions?: string;
  conformite?: string | null;
  quantite?: number;
  norme_reference?: string;
  chambre_combustion?: string;
  epaisseur_insert?: number;
  epaisseur_coque?: number;
  hauteur_pose_marmite?: number;
  duree_vie?: string;
  aspects_techniques?: AspectsTechniquesProduit;
  unites: number;
  statut_conformite?: string;
  score_risque?: number;
  motifs_non_conformite?: string[];
  code_qr?: string | null;
  payload_qr?: string;
  url_image_qr?: string | null;
  statut_qr: string;
  id_produit_dolibarr?: string | null;
  dolibarr_synchronise?: boolean;
  dolibarr_erreur?: string;
}

function BadgeConformite({ value }: { value?: string | null }) {
  const libelle = value?.trim() || "Non renseignée";
  const valeurNormalisee = libelle
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
  const estNonConforme = valeurNormalisee.includes("nonconforme");
  const estConforme =
    !estNonConforme &&
    (valeurNormalisee === "conforme" ||
      valeurNormalisee.startsWith("conformitedocumentee"));
  const couleur = estConforme
    ? { background: "var(--chip-green-bg)", color: "var(--chip-green-text)" }
    : estNonConforme
      ? { background: "var(--chip-red-bg)", color: "var(--chip-red-text)" }
      : { background: "var(--chip-grey-bg)", color: "var(--chip-grey-text)" };

  return (
    <span
      style={{
        ...couleur,
        borderRadius: 999,
        display: "inline-block",
        padding: "3px 8px",
        whiteSpace: "nowrap",
      }}
    >
      {libelle}
    </span>
  );
}

function TableauProduitsImportes({
  produits,
  afficherQr = false,
}: {
  produits: ProduitBrouillon[];
  afficherQr?: boolean;
}) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="table" style={{ minWidth: 1500, width: "100%" }}>
        <thead>
          <tr>
            <th>Numéro de série</th>
            <th>Numéro de lot</th>
            <th>Catégorie</th>
            <th>Combustible</th>
            <th>Matériau</th>
            <th>Prix indicatif (Ar)</th>
            <th>Masse (kg)</th>
            <th>Rendement (%)</th>
            <th>Économie combustible (%)</th>
            <th>Chambre combustion (g)</th>
            <th>Épaisseur insert (mm)</th>
            <th>Épaisseur coque (mm)</th>
            <th>Hauteur pose marmite (mm)</th>
            <th>Dimensions</th>
            <th>Durée de vie</th>
            <th>Norme de référence</th>
            <th>Conformité</th>
            <th>Quantité</th>
            {afficherQr && <th>QR code</th>}
          </tr>
        </thead>
        <tbody>
          {produits.map((produit) => (
            <tr key={produit.id ?? produit.numero_serie}>
              <td><code>{produit.numero_serie}</code></td>
              <td><code>{produit.numero_lot}</code></td>
              <td>{produit.categorie || "—"}</td>
              <td>{produit.combustible || "—"}</td>
              <td>{produit.materiau || "—"}</td>
              <td>{produit.prix_indicatif?.toLocaleString("fr-FR") ?? "—"}</td>
              <td>{produit.masse ?? "—"}</td>
              <td>{produit.rendement ?? "—"}</td>
              <td>{produit.economie_combustible ?? "—"}</td>
              <td>{produit.chambre_combustion ?? "—"}</td>
              <td>{produit.epaisseur_insert ?? "—"}</td>
              <td>{produit.epaisseur_coque ?? "—"}</td>
              <td>{produit.hauteur_pose_marmite ?? "—"}</td>
              <td>{produit.dimensions || "—"}</td>
              <td>{produit.duree_vie || "—"}</td>
              <td>{produit.norme_reference || "—"}</td>
              <td>
                <BadgeConformite value={produit.conformite} />
              </td>
              <td>{produit.quantite ?? produit.unites ?? 1}</td>
              {afficherQr && (
                <td>
                  {produit.payload_qr && produit.code_qr ? (
                    <>
                      <QRCodeSVG
                        value={produit.payload_qr}
                        size={72}
                        aria-label={`QR code ${produit.numero_serie}`}
                      />
                      <code style={{ display: "block" }}>
                        {produit.code_qr}
                      </code>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const DRAFT_STORAGE_KEY = "phaos_import_produits_brouillon";

export default function ProduitsPage() {
  const [file, setFile] = useState<File | null>(null);
  const [codeEntreprise, setCodeEntreprise] = useState("PHAOS");
  const [nomFichier, setNomFichier] = useState("import_produits.xlsx");
  const [lotsSelectionnes, setLotsSelectionnes] = useState<string[]>([]);
  const [lotImportSuppression, setLotImportSuppression] = useState("");
  const [brouillon, setBrouillon] = useState<ProduitBrouillon[]>(() => {
    try {
      const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ProduitBrouillon[]) : [];
    } catch {
      return [];
    }
  });
  const [produitsEnBase, setProduitsEnBase] = useState<Produit[]>([]);
  const paginationProduits = usePagination(produitsEnBase);
  const [busyPreview, setBusyPreview] = useState(false);
  const [busyQr, setBusyQr] = useState(false);
  const [busyValidate, setBusyValidate] = useState(false);
  const [busyDelete, setBusyDelete] = useState(false);
  const [loadingDb, setLoadingDb] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [erreursImport, setErreursImport] = useState<ImportParseError[]>([]);
  const produitsSansQr = useMemo(
    () =>
      brouillon.filter((produit) => !produit.code_qr || !produit.payload_qr),
    [brouillon],
  );
  const produitsAvecQr = useMemo(
    () =>
      brouillon.filter(
        (
          produit,
        ): produit is ProduitBrouillon & {
          code_qr: string;
          payload_qr: string;
        } => Boolean(produit.code_qr && produit.payload_qr),
      ),
    [brouillon],
  );
  const lotsBrouillon = useMemo(
    () =>
      Array.from(
        new Set(
          produitsSansQr.map((produit) => produit.numero_lot).filter(Boolean),
        ),
      ),
    [produitsSansQr],
  );
  const produitsDuLot = useMemo(
    () =>
      produitsSansQr.filter((produit) =>
        lotsSelectionnes.includes(produit.numero_lot),
      ),
    [produitsSansQr, lotsSelectionnes],
  );
  const lotsImportesEnBase = useMemo(() => {
    const lots = new Map<
      string,
      {
        id: string;
        nom_fichier: string;
        date_creation?: string;
        nombre_produits: number;
      }
    >();
    for (const produit of produitsEnBase) {
      const lot = produit.lotImport;
      if (!lot?.id) continue;
      const entree = lots.get(lot.id);
      if (entree) {
        entree.nombre_produits += 1;
      } else {
        lots.set(lot.id, {
          id: lot.id,
          nom_fichier: lot.nom_fichier,
          date_creation: lot.date_creation,
          nombre_produits: 1,
        });
      }
    }
    return Array.from(lots.values());
  }, [produitsEnBase]);

  useEffect(() => {
    setLotsSelectionnes((prev) => {
      const filtres = prev.filter((lot) => lotsBrouillon.includes(lot));
      return filtres.length === prev.length ? prev : filtres;
    });
  }, [lotsBrouillon]);

  useEffect(() => {
    if (lotsImportesEnBase.length === 0) {
      if (lotImportSuppression) setLotImportSuppression("");
      return;
    }
    if (!lotsImportesEnBase.some((lot) => lot.id === lotImportSuppression)) {
      setLotImportSuppression(lotsImportesEnBase[0].id);
    }
  }, [lotImportSuppression, lotsImportesEnBase]);

  const chargerProduitsEnBase = async () => {
    setLoadingDb(true);
    try {
      setProduitsEnBase(await produitsApi.lister());
      setError("");
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Erreur lors du chargement des produits.",
      );
    } finally {
      setLoadingDb(false);
    }
  };

  useEffect(() => {
    void chargerProduitsEnBase();
  }, []);

  useQrActivationRealtime(() => {
    void chargerProduitsEnBase();
  });

  useEffect(() => {
    try {
      localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(brouillon));
    } catch {
      // Ignore storage quota errors
    }
  }, [brouillon]);

  const handleImporterBrouillon = async () => {
    if (!file) return;
    setBusyPreview(true);
    setError("");
    setMessage("");
    setErreursImport([]);
    try {
      const res = await previewImportProductsFile(file, codeEntreprise);
      setNomFichier(res.nom_fichier);
      setBrouillon(
        res.produits.map((produit) => ({
          ...produit,
          quantite: produit.quantite ?? produit.unites ?? 1,
        })),
      );
      setLotsSelectionnes([]);
      setErreursImport(res.erreurs);
      setMessage(
        `${res.lignes_valides} ligne(s) valide(s), ${res.lignes_invalides} rejetée(s). ${res.produits.length} produit(s) persisté(s) en brouillon PostgreSQL.`,
      );
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : "Erreur lors du parsing du fichier.",
      );
    } finally {
      setBusyPreview(false);
    }
  };

  const handleViderBrouillon = async () => {
    if (busyDelete) return;
    setBusyDelete(true);
    setError("");
    try {
      const lotsImport = [
        ...new Set(
          brouillon
            .map((produit) => produit.lot_import_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      for (const lotImportId of lotsImport) {
        await produitsApi.supprimerBrouillonImport(lotImportId);
      }
      setBrouillon([]);
      setMessage("");
      await chargerProduitsEnBase();
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Impossible de supprimer le brouillon enregistré.",
      );
    } finally {
      setBusyDelete(false);
    }
  };

  const basculerLotSelection = (numeroLot: string) => {
    setLotsSelectionnes((prev) =>
      prev.includes(numeroLot)
        ? prev.filter((l) => l !== numeroLot)
        : [...prev, numeroLot],
    );
  };

  const handleGenererQrEnMasse = async () => {
    if (lotsSelectionnes.length === 0 || produitsDuLot.length === 0) return;
    setBusyQr(true);
    setError("");
    setMessage("");
    try {
      const qrcodesParSerie = new Map<
        string,
        { numero_serie: string; code: string; payload: string }
      >();
      let totalGeneres = 0;

      for (const numeroLot of lotsSelectionnes) {
        const produitsLotCourant = produitsSansQr.filter(
          (p) => p.numero_lot === numeroLot,
        );
        if (produitsLotCourant.length === 0) continue;

        const result = await qrcodesApi.previsualiserBatch(
          produitsLotCourant.map((p) => p.numero_serie),
          numeroLot,
        );
        if (result.reference_lot !== numeroLot) {
          throw new Error(
            `La réponse QR ne correspond pas au lot sélectionné (${numeroLot}).`,
          );
        }

        const lotMap = new Map(
          result.qrcodes.map((qr) => [qr.numero_serie, qr]),
        );
        const codes = new Set(result.qrcodes.map((qr) => qr.code));
        const payloads = new Set(result.qrcodes.map((qr) => qr.payload));
        if (
          lotMap.size !== produitsLotCourant.length ||
          codes.size !== produitsLotCourant.length ||
          payloads.size !== produitsLotCourant.length ||
          produitsLotCourant.some(
            (produit) => !lotMap.has(produit.numero_serie),
          )
        ) {
          throw new Error(
            `Chaque produit du lot ${numeroLot} doit recevoir un QR code distinct.`,
          );
        }

        for (const [serie, qr] of lotMap.entries()) {
          qrcodesParSerie.set(serie, qr);
        }
        totalGeneres += produitsLotCourant.length;
      }

      setBrouillon((prev) =>
        prev.map((produit) => {
          if (!lotsSelectionnes.includes(produit.numero_lot)) return produit;
          const qr = qrcodesParSerie.get(produit.numero_serie);
          if (!qr) return produit;
          return {
            ...produit,
            code_qr: qr.code,
            payload_qr: qr.payload,
            statut_qr: "genere",
          };
        }),
      );
      setMessage(
        `${totalGeneres} QR code(s) uniques générés pour ${lotsSelectionnes.length} lot(s). Ils sont retirés de l’aperçu et placés dans la file de validation.`,
      );
      setLotsSelectionnes([]);
    } catch (e: unknown) {
      setError(
        e instanceof Error ? e.message : "Échec de la génération des QR codes.",
      );
    } finally {
      setBusyQr(false);
    }
  };

  const handleValider = async () => {
    if (produitsAvecQr.length === 0 || !qrTousGeneres) return;
    setBusyValidate(true);
    setError("");
    setMessage("");
    try {
      const res = await produitsApi.validerImportProduits(
        produitsAvecQr as unknown as Array<Record<string, unknown>>,
        nomFichier,
      );
      const seriesValidees = new Set(
        res.produits.map((produit) => produit.numero_serie),
      );
      setBrouillon((prev) =>
        prev.filter((produit) => !seriesValidees.has(produit.numero_serie)),
      );
      await chargerProduitsEnBase();
      const echecsDolibarr = res.produits.filter(
        (produit) => !produit.dolibarr.dolibarr_synchronise,
      );
      if (echecsDolibarr.length > 0) {
        setMessage(
          `${res.total} produit(s) validé(s) en masse et QR enregistrés. ${echecsDolibarr.length} fiche(s) Dolibarr nécessitent une vérification.`,
        );
        setError(
          echecsDolibarr
            .map(
              (produit) =>
                `${produit.numero_serie} : ${produit.dolibarr.dolibarr_erreur || "synchronisation échouée"}`,
            )
            .join("\n"),
        );
      } else {
        setMessage(
          `${res.total} produit(s) validé(s) en masse : QR codes enregistrés et fiches Dolibarr synchronisées.`,
        );
      }
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Échec de la validation.");
    } finally {
      setBusyValidate(false);
    }
  };

  const handleSupprimerLotImport = async () => {
    const lot = lotsImportesEnBase.find(
      (item) => item.id === lotImportSuppression,
    );
    if (!lot || busyDelete) return;

    const confirmation = window.confirm(
      `Supprimer tous les produits du lot d’import « ${lot.nom_fichier} » de la base PHAOS et de Dolibarr ? Cette action est définitive.`,
    );
    if (!confirmation) return;

    setBusyDelete(true);
    setError("");
    setMessage("");
    try {
      const result = await produitsApi.supprimerProduitsImportes(lot.id);
      await chargerProduitsEnBase();
      setMessage(
        `${result.produits_supprimes} produit(s), ${result.lots_produits_supprimes} lot(s) produit et ${result.lots_imports_supprimes} lot(s) d’import supprimé(s).`,
      );
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : "Échec de la suppression du lot importé.",
      );
    } finally {
      setBusyDelete(false);
    }
  };

  const codesQrLot = produitsAvecQr
    .map((produit) => produit.code_qr)
    .filter(Boolean);
  const payloadsQrLot = produitsAvecQr
    .map((produit) => produit.payload_qr)
    .filter(Boolean);
  const qrTousGeneres =
    produitsAvecQr.length > 0 &&
    payloadsQrLot.length === produitsAvecQr.length &&
    codesQrLot.length === produitsAvecQr.length &&
    new Set(codesQrLot).size === produitsAvecQr.length &&
    new Set(payloadsQrLot).size === produitsAvecQr.length;

  return (
    <WorkspaceLayout tag="· COOKTRACE — Produits">
      <header className="page-heading">
        <div>
          <h1>Produits (Import, QR Codes &amp; Dolibarr)</h1>
          <p className="sub">
            Importez le fichier produits (génération automatique des numéros de
            série et de lot, avec persistance PostgreSQL en brouillon), générez
            les QR codes en masse puis validez pour synchroniser Dolibarr.
          </p>
        </div>
      </header>

      {error && (
        <div role="alert" className="section-error">
          {error}
        </div>
      )}
      {message && (
        <div
          role="status"
          className="card"
          style={{ padding: 12, color: "var(--success-text)", marginBottom: 16 }}
        >
          {message}
        </div>
      )}

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <h2>1. Importer un fichier produits (brouillon)</h2>
        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
            alignItems: "flex-end",
          }}
        >
          <label>
            Fichier (.xlsx, .xls, .csv)
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              style={{ display: "block", marginTop: 4 }}
            />
          </label>
          <label>
            Code entreprise
            <input
              value={codeEntreprise}
              onChange={(e) => setCodeEntreprise(e.target.value)}
              maxLength={10}
              style={{ display: "block", marginTop: 4 }}
            />
          </label>
          <button
            type="button"
            className="btn primary"
            disabled={!file || busyPreview}
            onClick={() => void handleImporterBrouillon()}
          >
            {busyPreview ? "Analyse en cours…" : "Charger les produits"}
          </button>
          {brouillon.length > 0 && (
            <button
              type="button"
              className="btn"
              disabled={busyDelete}
              onClick={() => void handleViderBrouillon()}
            >
              {busyDelete ? "Suppression…" : "Vider le brouillon"}
            </button>
          )}
        </div>
        {erreursImport.length > 0 && (
          <details style={{ marginTop: 16 }}>
            <summary>
              {erreursImport.length} ligne(s) rejetée(s) — afficher les erreurs
            </summary>
            <ul>
              {erreursImport.map((ligne) => (
                <li key={ligne.numero_ligne}>
                  Ligne {ligne.numero_ligne} : {ligne.erreurs.join("; ")}
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <h2 style={{ margin: 0 }}>
            2. Aperçu des produits importés à générer ({produitsSansQr.length})
          </h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: "1 1 320px" }}>
            <span style={{ fontSize: 13, fontWeight: 600 }}>
              Lots ciblés ({lotsSelectionnes.length}/{lotsBrouillon.length})
            </span>
            <div
              style={{
                display: "flex",
                flexWrap: "wrap",
                gap: 8,
                maxHeight: 140,
                overflowY: "auto",
                padding: 8,
                border: "1px solid var(--line)",
                borderRadius: 6,
              }}
            >
              {lotsBrouillon.map((numeroLot) => {
                const count = produitsSansQr.filter(
                  (p) => p.numero_lot === numeroLot,
                ).length;
                return (
                  <label
                    key={numeroLot}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 13,
                      padding: "4px 8px",
                      borderRadius: 6,
                      border: "1px solid var(--line)",
                      cursor: busyQr || busyValidate ? "not-allowed" : "pointer",
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={lotsSelectionnes.includes(numeroLot)}
                      disabled={busyQr || busyValidate}
                      onChange={() => basculerLotSelection(numeroLot)}
                    />
                    <span>
                      {numeroLot} ({count})
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
          <button
            type="button"
            className="btn primary"
            disabled={produitsDuLot.length === 0 || busyValidate || busyQr}
            onClick={() => void handleGenererQrEnMasse()}
          >
            {busyQr ? "Génération en cours…" : "Générer QR code en masse"}
          </button>
        </div>

        {brouillon.length === 0 ? (
          <p className="sub">
            Aucun produit en brouillon. Chargez un fichier Excel/CSV ci-dessus.
          </p>
        ) : produitsSansQr.length === 0 ? (
          <p className="sub">
            Tous les produits ont un QR code. Ils sont prêts dans la file de
            validation ci-dessous.
          </p>
        ) : produitsDuLot.length === 0 ? (
          <p className="sub">Sélectionnez un lot pour afficher ses produits.</p>
        ) : (
          <TableauProduitsImportes produits={produitsDuLot} />
        )}
      </section>

      <section className="card" style={{ padding: 20, marginBottom: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 12,
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <h2 style={{ margin: 0 }}>
            3. QR codes générés, prêts à valider ({produitsAvecQr.length})
          </h2>
          <button
            type="button"
            className="btn primary"
            disabled={busyValidate || busyQr || !qrTousGeneres}
            onClick={() => void handleValider()}
          >
            {busyValidate
              ? "Validation & synchro Dolibarr…"
              : `Valider en masse (${produitsAvecQr.length})`}
          </button>
        </div>
        {produitsAvecQr.length === 0 ? (
          <p className="sub">
            Les produits disparaissent de l’aperçu dès qu’un QR est généré et
            apparaissent ici avant validation.
          </p>
        ) : (
          <TableauProduitsImportes
            produits={produitsAvecQr}
            afficherQr
          />
        )}
      </section>

      <section className="card" style={{ padding: 20 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <h2 style={{ margin: 0 }}>
            4. Produits enregistrés en base ({produitsEnBase.length})
          </h2>
          {lotsImportesEnBase.length > 0 && (
            <div
              style={{
                display: "flex",
                alignItems: "flex-end",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <label>
                Lot d’import à supprimer
                <select
                  value={lotImportSuppression}
                  onChange={(event) =>
                    setLotImportSuppression(event.target.value)
                  }
                  disabled={busyDelete || loadingDb}
                  style={{ display: "block", marginTop: 4, minWidth: 240 }}
                >
                  {lotsImportesEnBase.map((lot) => (
                    <option key={lot.id} value={lot.id}>
                      {lot.nom_fichier} — {lot.nombre_produits} produit(s)
                      {lot.date_creation
                        ? ` — ${new Date(lot.date_creation).toLocaleString("fr-FR")}`
                        : ""}{" "}
                      — ID {lot.id.slice(0, 8)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn"
                disabled={busyDelete || loadingDb || !lotImportSuppression}
                onClick={() => void handleSupprimerLotImport()}
              >
                {busyDelete
                  ? "Suppression…"
                  : "Supprimer le lot de PHAOS et Dolibarr"}
              </button>
            </div>
          )}
        </div>
        {loadingDb ? (
          <p className="sub">Chargement…</p>
        ) : produitsEnBase.length === 0 ? (
          <p className="sub">Aucun produit validé en base.</p>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="table" style={{ width: "100%" }}>
              <thead>
                <tr>
                  <th>Numéro de série</th>
                  <th>Numéro de lot</th>
                  <th>Modèle</th>
                  <th>Combustible</th>
                  <th>Matériau</th>
                  <th>Conformité</th>
                  <th>Unités</th>
                  <th>Code QR (DB)</th>
                  <th>ID Dolibarr</th>
                  <th>Statut QR</th>
                  <th>Statut stock</th>
                  <th>Statut de vente</th>
                </tr>
              </thead>
              <tbody>
                {paginationProduits.pageItems.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <code>{p.numero_serie}</code>
                    </td>
                    <td>
                      <code>
                        {p.numero_lot ||
                          p.lotProduit?.code_lot ||
                          p.reference_lot ||
                          "—"}
                      </code>
                    </td>
                    <td>{p.modele}</td>
                    <td>{p.combustible || "—"}</td>
                    <td>{p.materiau || "—"}</td>
                    <td>
                      <BadgeConformite
                        value={
                          p.conformite ?? p.aspects_techniques?.conformite
                        }
                      />
                    </td>
                    <td>{p.unites ?? 1}</td>
                    <td>
                      <code>{p.codeQr?.code || "—"}</code>
                    </td>
                    <td>
                      <code>{p.id_produit_dolibarr || "—"}</code>
                    </td>
                    <td>{p.codeQr?.statut || "—"}</td>
                    <td>{p.statut_stock || "—"}</td>
                    <td>{p.statut_vente || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <TablePagination {...paginationProduits} onPageChange={paginationProduits.setPage} libelle="produits" />
          </div>
        )}
      </section>
    </WorkspaceLayout>
  );
}
