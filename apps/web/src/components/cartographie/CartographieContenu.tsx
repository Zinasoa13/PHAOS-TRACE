import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CarteCartographie from './CarteCartographie';
import FicheTerritorialePanel from './FicheTerritorialePanel';
import { listEnterprises, type OrganisationDto } from '../../services/entreprises.service';
import { cartographieService } from '../../services/cartographie.service';
import type {
  DonneesCartographie,
  FiltresCartographie,
  MouvementCartographie,
  TypeMouvementFiltre,
} from '../../types/cartographie.types';
import { cleRegion } from './CarteCartographie';

export type CartographieScope = 'superadmin' | 'entreprise' | 'ministere';

interface CartographieContenuProps {
  scope: CartographieScope;
}

function dateIlYA(jours: number): string {
  // L'API interprète une date ISO complète comme une borne basse (« depuis »).
  return new Date(Date.now() - jours * 24 * 60 * 60 * 1000).toISOString();
}

function moisCourant(): string {
  return new Date().toISOString().slice(0, 7);
}

const PERIODES: Array<{ value: string; label: string }> = [
  { value: '', label: 'Toutes les périodes' },
  { value: moisCourant(), label: 'Mois en cours' },
  { value: dateIlYA(30), label: '30 derniers jours' },
  { value: dateIlYA(90), label: '90 derniers jours' },
  { value: dateIlYA(365), label: '12 derniers mois' },
];

const TYPES_MOUVEMENT: Array<{ value: TypeMouvementFiltre; label: string }> = [
  { value: 'TOUS', label: 'Tous les mouvements' },
  { value: 'VENTE', label: 'Ventes finales' },
  { value: 'DISTRIBUTION', label: 'Distributions' },
  { value: 'REVENDEUR', label: 'Revendeurs' },
];

export default function CartographieContenu({
  scope,
}: CartographieContenuProps) {
  const [filtres, setFiltres] = useState<FiltresCartographie>({
    typeMouvement: 'TOUS',
  });
  const [donnees, setDonnees] = useState<DonneesCartographie | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');
  const [regionsDisponibles, setRegionsDisponibles] = useState<string[]>([]);
  const [entreprises, setEntreprises] = useState<OrganisationDto[]>([]);
  const [regionSelectionnee, setRegionSelectionnee] = useState('');
  const [mouvementSelectionne, setMouvementSelectionne] =
    useState<MouvementCartographie | null>(null);
  const requeteId = useRef(0);

  const estSuperadmin = scope === 'superadmin';

  useEffect(() => {
    if (!estSuperadmin) return;
    let actif = true;
    void listEnterprises()
      .then((result) => {
        if (actif) setEntreprises(result.data ?? []);
      })
      .catch(() => {
        if (actif) setEntreprises([]);
      });
    return () => {
      actif = false;
    };
  }, [estSuperadmin]);

  const charger = useCallback(async () => {
    const id = ++requeteId.current;
    setChargement(true);
    setErreur('');
    try {
      const resultat = await cartographieService.obtenirDonnees(filtres);
      if (id !== requeteId.current) return;
      setDonnees(resultat);
      setRegionsDisponibles((anciennes) => {
        const reunion = new Set(anciennes);
        for (const region of resultat.regions) reunion.add(region.region);
        return Array.from(reunion).sort((a, b) => a.localeCompare(b, 'fr'));
      });
    } catch (cause: unknown) {
      if (id !== requeteId.current) return;
      setErreur(
        cause instanceof Error
          ? cause.message
          : 'Impossible de charger les données cartographiques.',
      );
    } finally {
      if (id === requeteId.current) setChargement(false);
    }
  }, [filtres]);

  useEffect(() => {
    void charger();
  }, [charger]);

  const majFiltre = <K extends keyof FiltresCartographie>(
    cle: K,
    valeur: FiltresCartographie[K],
  ) => {
    setFiltres((actuels) => ({ ...actuels, [cle]: valeur }));
    if (cle === 'region') {
      setRegionSelectionnee((valeur as string) || '');
      setMouvementSelectionne(null);
    }
  };

  const regionNormalisee = regionSelectionnee.trim().toLowerCase();
  const agregatSelectionne = useMemo(
    () =>
      donnees?.regions.find(
        (region) => region.region.trim().toLowerCase() === regionNormalisee,
      ),
    [donnees, regionNormalisee],
  );

  const mouvementsRegion = useMemo(() => {
    if (!donnees) return [];
    if (!regionSelectionnee.trim()) return donnees.mouvements;
    return donnees.mouvements.filter(
      (mouvement) =>
        cleRegion(mouvement.region).toLowerCase() === regionNormalisee,
    );
  }, [donnees, regionSelectionnee, regionNormalisee]);

  const reinitialiser = () => {
    setFiltres({ typeMouvement: 'TOUS' });
    setRegionSelectionnee('');
    setMouvementSelectionne(null);
  };

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section className="card" aria-label="Filtres de la cartographie">
        <div
          className="filter-grid"
          style={{
            display: 'grid',
            gridTemplateColumns: estSuperadmin
              ? 'repeat(auto-fit, minmax(180px, 1fr))'
              : 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: 12,
          }}
        >
          <label className="field">
            Région
            <select
              value={filtres.region ?? ''}
              onChange={(event) => majFiltre('region', event.target.value)}
            >
              <option value="">Toutes les régions</option>
              {regionsDisponibles.map((region) => (
                <option key={region} value={region}>
                  {region}
                </option>
              ))}
            </select>
          </label>

          {estSuperadmin && (
            <label className="field">
              Entreprise
              <select
                value={filtres.entrepriseId ?? ''}
                onChange={(event) =>
                  majFiltre('entrepriseId', event.target.value)
                }
              >
                <option value="">Toutes les entreprises</option>
                {entreprises.map((entreprise) => (
                  <option key={entreprise.id} value={entreprise.id}>
                    {entreprise.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <label className="field">
            Type de mouvement
            <select
              value={filtres.typeMouvement ?? 'TOUS'}
              onChange={(event) =>
                majFiltre(
                  'typeMouvement',
                  event.target.value as TypeMouvementFiltre,
                )
              }
            >
              {TYPES_MOUVEMENT.map((type) => (
                <option key={type.value} value={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            Période
            <select
              value={filtres.periode ?? ''}
              onChange={(event) => majFiltre('periode', event.target.value)}
            >
              {PERIODES.map((periode) => (
                <option key={periode.label} value={periode.value}>
                  {periode.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="row" style={{ gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn primary"
            onClick={() => void charger()}
            disabled={chargement}
          >
            {chargement ? 'Actualisation…' : 'Actualiser'}
          </button>
          <button type="button" className="btn" onClick={reinitialiser}>
            Réinitialiser les filtres
          </button>
          {donnees && (
            <span className="cell-secondary" style={{ alignSelf: 'center' }}>
              {donnees.total_menages.toLocaleString('fr-FR')} ménage(s) ·{' '}
              {donnees.total_mouvements.toLocaleString('fr-FR')} mouvement(s)
            </span>
          )}
        </div>
      </section>

      {erreur && (
        <div role="alert" className="section-error">
          {erreur}
        </div>
      )}

      {donnees && !erreur ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(0, 2.2fr) minmax(280px, 1fr)',
            gap: 14,
            alignItems: 'start',
          }}
        >
          <CarteCartographie
            donnees={donnees}
            regionSelectionnee={regionSelectionnee}
            onSelectRegion={(region) => {
              setRegionSelectionnee(region);
              setMouvementSelectionne(null);
            }}
            onSelectMouvement={(mouvement) => {
              setMouvementSelectionne(mouvement);
            }}
          />
          <FicheTerritorialePanel
            regionSelectionnee={regionSelectionnee}
            agregat={agregatSelectionne}
            mouvements={mouvementsRegion}
            mouvementSelectionne={mouvementSelectionne}
            onSelectMouvement={setMouvementSelectionne}
          />
        </div>
      ) : (
        !erreur &&
        chargement && (
          <p role="status" className="cell-secondary">
            Chargement des données cartographiques réelles…
          </p>
        )
      )}
    </div>
  );
}
