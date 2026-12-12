import { useCallback, useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import Badge from '../../components/ui/Badge';
import Modal from '../../components/ui/Modal';
import PageHeader from '../../components/ui/PageHeader';
import { fetchAcheteurs, type AcheteurItem, type TypeOperationAcheteur } from '../../services/acheteurs.api';
import { useAuthStore } from '../../store/auth.store';

const LIBELLES_OPERATION: Record<TypeOperationAcheteur, string> = {
  VENTE_REVENDEUR: 'Vente à revendeur',
  VENTE_MENAGE_REVENDEUR: 'Vente finale par revendeur',
};

function formaterDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('fr-FR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

function texteProduits(acheteur: AcheteurItem): string {
  return acheteur.produits
    .map((produit) => produit.numero_serie ?? produit.modele ?? produit.id)
    .join(', ') || '—';
}

function coordonnee(value: number | null): string {
  return value == null ? '—' : value.toFixed(6);
}

export default function AcheteursPage() {
  const role = useAuthStore((state) => state.role)?.toUpperCase();
  const [acheteurs, setAcheteurs] = useState<AcheteurItem[]>([]);
  const [filtre, setFiltre] = useState<'TOUS' | TypeOperationAcheteur>('TOUS');
  const [recherche, setRecherche] = useState('');
  const [selection, setSelection] = useState<AcheteurItem | null>(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState('');

  const chargerAcheteurs = useCallback(async () => {
    setChargement(true);
    setErreur('');
    try {
      setAcheteurs(await fetchAcheteurs());
    } catch (cause: unknown) {
      setErreur(
        cause instanceof Error
          ? cause.message
          : 'Impossible de charger la liste des acheteurs.',
      );
    } finally {
      setChargement(false);
    }
  }, []);

  useEffect(() => {
    void chargerAcheteurs();
  }, [chargerAcheteurs]);

  const acheteursAffiches = useMemo(() => {
    const query = recherche.trim().toLocaleLowerCase('fr');
    return acheteurs.filter((item) => {
      if (filtre !== 'TOUS' && item.type_vente !== filtre) return false;
      if (!query) return true;
      const champs = [
        item.acheteur.nom_complet,
        item.acheteur.raison_sociale,
        item.acheteur.telephone,
        item.acheteur.contact,
        item.acheteur.adresse,
        item.acheteur.identifiant,
        item.region,
        texteProduits(item),
      ];
      return champs.some((champ) =>
        champ?.toLocaleLowerCase('fr').includes(query),
      );
    });
  }, [acheteurs, filtre, recherche]);

  return (
    <WorkspaceLayout
      basePath={role === 'RESPONSABLE_ENTREPRISE' ? '/company' : '/admin'}
      tag="· PHAOS TRACE — Acheteurs"
    >
      <PageHeader
        title="Acheteurs"
        subtitle="Revendeurs ayant acheté des produits et clients finaux servis par le réseau de revente."
      />

      <section
        className="card"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 10,
          marginBottom: 14,
          padding: 14,
        }}
      >
        <label>
          <span className="sr-only">Filtrer par type d’opération</span>
          <select
            value={filtre}
            onChange={(event) =>
              setFiltre(event.target.value as 'TOUS' | TypeOperationAcheteur)
            }
            style={{
              padding: '8px 12px',
              border: '1px solid var(--line)',
              borderRadius: 7,
              background: 'var(--card-bg)',
              color: 'var(--ink)',
            }}
          >
            <option value="TOUS">Tous</option>
            <option value="VENTE_REVENDEUR">Vente à revendeur</option>
            <option value="VENTE_MENAGE_REVENDEUR">
              Vente finale par revendeur
            </option>
          </select>
        </label>

        <div style={{ position: 'relative', flex: '1 1 260px' }}>
          <Search
            size={14}
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 10,
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--muted)',
            }}
          />
          <input
            type="search"
            value={recherche}
            onChange={(event) => setRecherche(event.target.value)}
            placeholder="Rechercher un acheteur, produit, région…"
            aria-label="Rechercher un acheteur"
            style={{
              boxSizing: 'border-box',
              width: '100%',
              padding: '8px 12px 8px 30px',
              border: '1px solid var(--line)',
              borderRadius: 7,
              background: 'var(--card-bg)',
              color: 'var(--ink)',
            }}
          />
        </div>
        <button
          type="button"
          className="btn"
          onClick={() => void chargerAcheteurs()}
          disabled={chargement}
        >
          {chargement ? 'Actualisation…' : 'Actualiser'}
        </button>
      </section>

      {erreur && (
        <p role="alert" className="section-error">
          {erreur}
        </p>
      )}

      <div className="card" style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Acheteur</th>
              <th>Type d’opération</th>
              <th>Téléphone</th>
              <th>Produit / N° série</th>
              <th>Région</th>
              <th>Date</th>
              <th>Détails</th>
            </tr>
          </thead>
          <tbody>
            {acheteursAffiches.map((item) => (
              <tr key={item.id}>
                <td>
                  {item.acheteur.nom_complet ??
                    item.acheteur.raison_sociale ??
                    '—'}
                </td>
                <td>
                  <Badge
                    tone={
                      item.type_vente === 'VENTE_REVENDEUR' ? 'amber' : 'blue'
                    }
                  >
                    {LIBELLES_OPERATION[item.type_vente]}
                  </Badge>
                </td>
                <td className="mono">{item.acheteur.telephone ?? '—'}</td>
                <td>{texteProduits(item)}</td>
                <td>{item.region ?? '—'}</td>
                <td>{formaterDate(item.date_vente)}</td>
                <td>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setSelection(item)}
                  >
                    Voir la fiche
                  </button>
                </td>
              </tr>
            ))}
            {!chargement && acheteursAffiches.length === 0 && (
              <tr>
                <td colSpan={7} className="empty-cell">
                  Aucun acheteur ne correspond aux filtres.
                </td>
              </tr>
            )}
            {chargement && acheteursAffiches.length === 0 && (
              <tr>
                <td colSpan={7} className="empty-cell">
                  Chargement des acheteurs…
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {selection && (
        <Modal
          title={`Fiche acheteur — ${LIBELLES_OPERATION[selection.type_vente]}`}
          onClose={() => setSelection(null)}
          size="wide"
        >
          <div style={{ display: 'grid', gap: 12, fontSize: 14 }}>
            <section>
              <h3 style={{ margin: '0 0 8px' }}>Acheteur</h3>
              <dl
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(130px, auto) 1fr',
                  gap: '6px 12px',
                  margin: 0,
                }}
              >
                <dt>Nom</dt>
                <dd style={{ margin: 0 }}>{selection.acheteur.nom_complet ?? '—'}</dd>
                <dt>Raison sociale</dt>
                <dd style={{ margin: 0 }}>{selection.acheteur.raison_sociale ?? '—'}</dd>
                <dt>Téléphone / contact</dt>
                <dd style={{ margin: 0 }}>
                  {selection.acheteur.telephone ??
                    selection.acheteur.contact ??
                    '—'}
                </dd>
                <dt>Adresse</dt>
                <dd style={{ margin: 0 }}>{selection.acheteur.adresse ?? '—'}</dd>
                <dt>Point de vente</dt>
                <dd style={{ margin: 0 }}>{selection.acheteur.point_vente ?? '—'}</dd>
                <dt>CIN / identifiant</dt>
                <dd style={{ margin: 0 }}>
                  {selection.acheteur.cin ??
                    selection.acheteur.identifiant ??
                    '—'}
                </dd>
                <dt>Région</dt>
                <dd style={{ margin: 0 }}>{selection.acheteur.region ?? selection.region ?? '—'}</dd>
                <dt>Coordonnées GPS</dt>
                <dd style={{ margin: 0 }}>
                  {coordonnee(selection.acheteur.latitude)},{' '}
                  {coordonnee(selection.acheteur.longitude)}
                </dd>
              </dl>
            </section>

            {selection.revendeur_vendeur && (
              <section>
                <h3 style={{ margin: '0 0 8px' }}>Revendeur vendeur</h3>
                <dl
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(130px, auto) 1fr',
                    gap: '6px 12px',
                    margin: 0,
                  }}
                >
                  <dt>Nom</dt>
                  <dd style={{ margin: 0 }}>{selection.revendeur_vendeur.nom_complet ?? '—'}</dd>
                  <dt>Téléphone</dt>
                  <dd style={{ margin: 0 }}>{selection.revendeur_vendeur.telephone ?? '—'}</dd>
                  <dt>Adresse</dt>
                  <dd style={{ margin: 0 }}>{selection.revendeur_vendeur.adresse ?? '—'}</dd>
                  <dt>Identifiant</dt>
                  <dd style={{ margin: 0 }}>{selection.revendeur_vendeur.identifiant ?? '—'}</dd>
                </dl>
              </section>
            )}

            <section>
              <h3 style={{ margin: '0 0 8px' }}>Produits</h3>
              {selection.produits.length ? (
                <ul style={{ margin: 0, paddingLeft: 20 }}>
                  {selection.produits.map((produit) => (
                    <li key={`${selection.id}-${produit.id}`}>
                      {produit.numero_serie ?? 'N° série inconnu'}
                      {produit.modele ? ` — ${produit.modele}` : ''}
                    </li>
                  ))}
                </ul>
              ) : (
                <p style={{ margin: 0 }}>Aucun produit associé.</p>
              )}
            </section>

            <p style={{ margin: 0 }}>
              <strong>Type :</strong>{' '}
              {LIBELLES_OPERATION[selection.type_vente]}
              {' · '}
              <strong>Date :</strong> {formaterDate(selection.date_vente)}
              {' · '}
              <strong>Région :</strong> {selection.region ?? '—'}
            </p>
          </div>
        </Modal>
      )}
    </WorkspaceLayout>
  );
}
