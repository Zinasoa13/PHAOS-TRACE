import { useCallback, useEffect, useState } from 'react';
import WorkspaceLayout from '../../components/layout/WorkspaceLayout';
import { UserEditModal } from '../../components/users/UserFormModal';
import { getRevendeurs, updateRevendeur } from '../../services/revendeurs.service';
import type { UpdateUserPayload, UtilisateurDto } from '../../services/users.service';

export default function RevendeursPage() {
  const [revendeurs, setRevendeurs] = useState<UtilisateurDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<UtilisateurDto | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setRevendeurs(await getRevendeurs());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Chargement des revendeurs impossible.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const submitUpdate = async (payload: UpdateUserPayload) => {
    if (!selected) return;
    setSaving(true);
    setEditError('');
    try {
      if (payload.code_pin && !/^\d{6}$/.test(payload.code_pin)) {
        throw new Error('Le nouveau code PIN doit contenir exactement 6 chiffres.');
      }
      await updateRevendeur(selected.id, payload);
      setSelected(null);
      await refresh();
    } catch (e) {
      setEditError(e instanceof Error ? e.message : 'Modification du revendeur impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <WorkspaceLayout tag="· COOKTRACE — Revendeurs">
      <header className="page-heading">
        <div><h1>Revendeurs</h1><p className="sub">Comptes revendeurs associés aux ventes et points de vente.</p></div>
        <button className="btn" onClick={() => void refresh()} disabled={loading}>Actualiser</button>
      </header>
      {error && <div role="alert" className="section-error">{error}</div>}
      <section className="card table-card">
        <div className="section-heading"><h2>Revendeurs ({revendeurs.length})</h2></div>
        <div className="table-scroll">
          <table>
            <thead><tr><th>Nom</th><th>Contact / téléphone</th><th>Adresse / point de vente</th><th>Entreprise rattachée</th><th>Actions</th></tr></thead>
            <tbody>
              {revendeurs.map(revendeur => (
                <tr key={revendeur.id}>
                  <td className="strong-cell">{revendeur.nom}</td>
                  <td>{revendeur.contact ?? revendeur.telephone ?? '—'}</td>
                  <td>{revendeur.adresse ?? '—'}</td>
                  <td>{revendeur.organisation?.nom ?? '—'}</td>
                  <td><button className="btn" onClick={() => { setEditError(''); setSelected(revendeur); }}>Modifier</button></td>
                </tr>
              ))}
              {!loading && revendeurs.length === 0 && <tr><td colSpan={5} className="empty-cell">Aucun revendeur trouvé.</td></tr>}
              {loading && <tr><td colSpan={5} className="empty-cell">Chargement des revendeurs…</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
      {selected && <UserEditModal
        user={selected}
        warehouses={[]}
        mode="revendeur"
        saving={saving}
        error={editError}
        onClose={() => setSelected(null)}
        onSubmit={payload => void submitUpdate(payload)}
      />}
    </WorkspaceLayout>
  );
}
