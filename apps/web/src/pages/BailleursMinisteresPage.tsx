import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import {
  exportClientsInstitutionnelsExcel,
  fetchClientsInstitutionnels,
  type ClientInstitutionnelItem,
  type TypeClientInstitutionnel,
} from '../services/imports.api';

type FiltreType = 'ALL' | TypeClientInstitutionnel;

export default function BailleursMinisteresPage() {
  const [filtre, setFiltre] = useState<FiltreType>('ALL');
  const [clients, setClients] = useState<ClientInstitutionnelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let actif = true;
    setLoading(true);
    setError('');
    fetchClientsInstitutionnels(filtre)
      .then((data) => {
        if (actif) setClients(data);
      })
      .catch((e: unknown) => {
        if (actif) {
          setError(
            e instanceof Error
              ? e.message
              : 'Impossible de charger les bailleurs et ministères.',
          );
        }
      })
      .finally(() => {
        if (actif) setLoading(false);
      });
    return () => {
      actif = false;
    };
  }, [filtre]);

  return (
    <WorkspaceLayout tag="· COOKTRACE — Bailleurs / Ministères">
      <h1>Bailleurs / Ministères</h1>
      <p className="sub">
        Liste des comptes institutionnels synchronisés avec Dolibarr. Les champs projet et régions restent libres tant qu&apos;aucun projet n&apos;est rattaché.
      </p>
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
          marginBottom: 16,
        }}
      >
        <div style={{ display: 'flex', gap: 8 }} role="group" aria-label="Filtrer par type">
          {(
            [
              ['ALL', 'Tout'],
              ['BAILLEUR', 'Bailleur'],
              ['MINISTERE', 'Ministère'],
            ] as const
          ).map(([valeur, libelle]) => (
            <button
              key={valeur}
              type="button"
              className={`btn ${filtre === valeur ? '' : 'ghost'}`}
              onClick={() => setFiltre(valeur)}
            >
              {libelle}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            className="btn"
            onClick={() => void exportClientsInstitutionnelsExcel(filtre).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Export impossible'))}
          >
            Exporter Excel
          </button>
          <Link className="btn ghost" to="/admin/imports">
            Importer des clients (Bailleur / Ministère)
          </Link>
        </div>
      </div>

      {error && (
        <div role="alert" className="card" style={{ padding: 14, color: '#dc2626', marginBottom: 16 }}>
          {error}
        </div>
      )}

      <section className="card" style={{ padding: 16, overflowX: 'auto' }}>
        {loading ? (
          <p className="sub">Chargement de la liste…</p>
        ) : clients.length === 0 ? (
          <p className="sub">Aucun bailleur ou ministère enregistré pour ce filtre.</p>
        ) : (
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>id_ministère / Dolibarr</th>
                <th>Type</th>
                <th>Nom responsable</th>
                <th>Contact</th>
                <th>Adresse</th>
                <th>Email</th>
                <th>nom_projet</th>
                <th>Description</th>
                <th>Régions concernées</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((client) => (
                <tr key={client.id}>
                  <td>
                    <code>{client.id_ministere}</code>
                  </td>
                  <td>{client.type === 'BAILLEUR' ? 'Bailleur' : 'Ministère'}</td>
                  <td>{client.nom_responsable}</td>
                  <td>{client.contact || '—'}</td>
                  <td>{client.adresse || '—'}</td>
                  <td>{client.email || '—'}</td>
                  <td>{client.nom_projet || '—'}</td>
                  <td>{client.descriptions_projets || '—'}</td>
                  <td>{client.regions.length > 0 ? client.regions.join(', ') : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </WorkspaceLayout>
  );
}
