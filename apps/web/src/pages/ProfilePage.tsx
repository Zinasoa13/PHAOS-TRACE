import { useState, type FormEvent } from 'react';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import { useAuthStore } from '../store/auth.store';
import { changerMotDePasseProfil } from '../services/users.service';

export default function ProfilePage() {
  const user = useAuthStore((state) => state.user);
  const role = useAuthStore((state) => state.role)?.toUpperCase();
  const basePath = role === 'MINISTERE' ? '/institution' : role === 'RESPONSABLE_ENTREPRISE' ? '/company' : '/admin';
  const roleName = user?.role?.nom?.toUpperCase();
  const peutChangerMotDePasse =
    roleName === 'MINISTERE' || roleName === 'RESPONSABLE_ENTREPRISE';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (newPassword !== confirmation) {
      setError('La confirmation du nouveau mot de passe ne correspond pas.');
      return;
    }
    setLoading(true);
    try {
      const result = await changerMotDePasseProfil({ currentPassword, newPassword });
      setMessage(result.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmation('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Modification du mot de passe impossible.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <WorkspaceLayout basePath={basePath} tag="· PHAOS TRACE — Profil">
      <header className="page-heading">
        <div>
          <h1>Profil</h1>
          <p className="sub">Informations du compte connecté</p>
        </div>
      </header>

      {user?.doit_changer_mot_de_passe && peutChangerMotDePasse && (
        <div role="status" className="section-error" style={{ background: 'rgba(234,179,8,.12)', color: 'var(--ink)' }}>
          Vous utilisez un mot de passe temporaire. Modifiez-le dès maintenant depuis votre profil.
        </div>
      )}

      <section className="card" style={{ maxWidth: 640, padding: 18 }}>
        <h2 style={{ fontSize: 16, marginTop: 0 }}>Informations</h2>
        <p><strong>Utilisateur :</strong> {user?.nom_utilisateur || '—'}</p>
        <p><strong>Email :</strong> {user?.email || '—'}</p>
        <p><strong>Rôle :</strong> {user?.role?.libelle || roleName || '—'}</p>

        {peutChangerMotDePasse && (
          <form onSubmit={submit} style={{ marginTop: 24 }}>
            <h2 style={{ fontSize: 16 }}>Modifier mon mot de passe</h2>
            {error && <div role="alert" className="section-error">{error}</div>}
            {message && <div role="status" className="section-error" style={{ background: 'rgba(16,185,129,.12)' }}>{message}</div>}
            <label className="field" style={{ display: 'block', marginBottom: 12 }}>
              Mot de passe actuel
              <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} style={{ width: '100%', marginTop: 6 }} />
            </label>
            <label className="field" style={{ display: 'block', marginBottom: 12 }}>
              Nouveau mot de passe
              <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} style={{ width: '100%', marginTop: 6 }} />
            </label>
            <label className="field" style={{ display: 'block', marginBottom: 12 }}>
              Confirmer le nouveau mot de passe
              <input type="password" required minLength={8} value={confirmation} onChange={(e) => setConfirmation(e.target.value)} style={{ width: '100%', marginTop: 6 }} />
            </label>
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? 'Modification…' : 'Modifier le mot de passe'}
            </button>
          </form>
        )}
      </section>
    </WorkspaceLayout>
  );
}
