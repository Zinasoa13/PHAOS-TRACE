import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import Modal from '../components/ui/Modal';
import {
  deleteImportedClientsInstitutionnels,
  exportClientsInstitutionnelsExcel,
  fetchClientsInstitutionnels,
  type ClientInstitutionnelItem,
  type TypeClientInstitutionnel,
} from '../services/imports.api';
import {
  generateInstitutionalPasswordsBulk,
  type BulkInstitutionalPasswordResult,
} from '../services/users.service';

type FiltreType = 'ALL' | TypeClientInstitutionnel;

export default function BailleursMinisteresPage() {
  const [filtre, setFiltre] = useState<FiltreType>('ALL');
  const [search, setSearch] = useState('');
  const [clients, setClients] = useState<ClientInstitutionnelItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [generating, setGenerating] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [purging, setPurging] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [bulkReport, setBulkReport] = useState<BulkInstitutionalPasswordResult | null>(null);

  const chargerClients = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchClientsInstitutionnels(filtre);
      setClients(data);
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : 'Impossible de charger les bailleurs et ministères.',
      );
    } finally {
      setLoading(false);
    }
  }, [filtre]);

  useEffect(() => {
    void chargerClients();
  }, [chargerClients]);

  const clientsFiltres = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) =>
      [c.id_ministere, c.nom, c.nom_responsable, c.email, c.contact, c.adresse, c.nom_projet, c.regions.join(' ')]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [clients, search]);

  const handleGenererMotsDePasseEnMasse = async () => {
    setGenerating(true);
    setError('');
    try {
      const rapport = await generateInstitutionalPasswordsBulk(filtre);
      setBulkReport(rapport);
      await chargerClients();
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : 'Échec de la génération des mots de passe en masse.',
      );
    } finally {
      setGenerating(false);
    }
  };

  const handleSupprimerDonnees = async () => {
    setPurging(true);
    setError('');
    setStatusMessage('');
    try {
      const res = await deleteImportedClientsInstitutionnels();
      setConfirmDeleteOpen(false);
      setBulkReport(null);
      setStatusMessage(`${res.elements_supprimes} entité(s) Bailleur / Ministère supprimée(s) en base.`);
      await chargerClients();
    } catch (e: unknown) {
      setError(
        e instanceof Error
          ? e.message
          : 'Impossible de supprimer les données Bailleurs / Ministères.',
      );
    } finally {
      setPurging(false);
    }
  };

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
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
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
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher par nom, email, responsable…"
            style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid var(--line)', minWidth: 240 }}
          />
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn primary"
            disabled={generating || loading || clients.length === 0}
            onClick={() => void handleGenererMotsDePasseEnMasse()}
          >
            {generating ? 'Génération & envoi en cours…' : 'Générer mot de passe en masse'}
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => void exportClientsInstitutionnelsExcel(filtre).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Export impossible'))}
          >
            Exporter Excel
          </button>
          <button
            type="button"
            className="btn"
            style={{ color: '#dc2626', borderColor: '#fecaca' }}
            disabled={purging || loading || clients.length === 0}
            onClick={() => setConfirmDeleteOpen(true)}
          >
            Supprimer les données
          </button>
          <Link className="btn ghost" to="/admin/imports">
            Importer des clients (Bailleur / Ministère)
          </Link>
        </div>
      </div>

      {statusMessage && (
        <div role="status" className="card" style={{ padding: 12, color: '#15803d', marginBottom: 16 }}>
          {statusMessage}
        </div>
      )}

      {confirmDeleteOpen && (
        <Modal title="Confirmer la suppression des données" onClose={() => !purging && setConfirmDeleteOpen(false)}>
          <p style={{ marginTop: 0 }}>
            Voulez-vous vraiment supprimer toutes les données Bailleurs / Ministères importées (comptes, organisations et abonnements associés) ?
          </p>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button type="button" className="btn" disabled={purging} onClick={() => setConfirmDeleteOpen(false)}>
              Annuler
            </button>
            <button
              type="button"
              className="btn primary"
              style={{ background: '#dc2626', borderColor: '#dc2626' }}
              disabled={purging}
              onClick={() => void handleSupprimerDonnees()}
            >
              {purging ? 'Suppression…' : 'Confirmer la suppression'}
            </button>
          </div>
        </Modal>
      )}

      {bulkReport && (
        <section className="card" style={{ padding: 16, marginBottom: 16, overflowX: 'auto' }} aria-label="Rapport de génération des mots de passe">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <h2 style={{ margin: 0, fontSize: 16 }}>Rapport d&apos;envoi des accès</h2>
            <span className="sub">
              {bulkReport.succes_generation} généré(s) · {bulkReport.succes_envoi_email} e-mail(s) envoyé(s) · {bulkReport.echecs_envoi_email} échec(s)
            </span>
          </div>
          {bulkReport.resultats.length > 0 && (
            <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th>Organisation</th>
                  <th>Type</th>
                  <th>Email</th>
                  <th>Identifiant</th>
                  <th>Mot de passe généré</th>
                  <th>Statut e-mail</th>
                </tr>
              </thead>
              <tbody>
                {bulkReport.resultats.map((r) => (
                  <tr key={r.id_utilisateur}>
                    <td>{r.nom_organisation}</td>
                    <td>{r.type}</td>
                    <td>{r.email}</td>
                    <td><code>{r.nom_utilisateur}</code></td>
                    <td><code>{r.mot_de_passe_genere}</code></td>
                    <td style={{ color: r.email_envoye ? '#15803d' : '#dc2626' }}>
                      {r.email_envoye ? 'Envoyé' : `Échec (${r.erreur_email || 'SMTP'})`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {error && (
        <div role="alert" className="card" style={{ padding: 14, color: '#dc2626', marginBottom: 16 }}>
          {error}
        </div>
      )}

      <section className="card" style={{ padding: 16, overflowX: 'auto' }}>
        {loading ? (
          <p className="sub">Chargement de la liste…</p>
        ) : clientsFiltres.length === 0 ? (
          <p className="sub">Aucun bailleur ou ministère enregistré pour ce filtre.</p>
        ) : (
          <table className="table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th>id_ministère / Dolibarr</th>
                <th>Type</th>
                <th>nom</th>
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
              {clientsFiltres.map((client) => (
                <tr key={client.id}>
                  <td>
                    <code>{client.id_ministere}</code>
                  </td>
                  <td>{client.type === 'BAILLEUR' ? 'Bailleur' : 'Ministère'}</td>
                  <td>{client.nom}</td>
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
