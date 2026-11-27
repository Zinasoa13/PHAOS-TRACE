import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../components/layout/TopBar';
import Sidebar from '../components/layout/Sidebar';
import Footer from '../components/layout/Footer';
import Modal from '../components/ui/Modal';
import MotDePasseModal from '../components/modals/MotDePasseModal';
import { createUser, listRoles, listUsers, type CreateUserPayload, type UtilisateurDto } from '../services/users.service';

const inputStyle = { width: '100%', padding: '9px 11px', border: '1px solid var(--line)', borderRadius: 7, color: 'var(--ink)', background: 'var(--card-bg)' };

export default function UsersPage() {
  const [users, setUsers] = useState<UtilisateurDto[]>([]);
  const [roles, setRoles] = useState<Array<{ id: string; name: string }>>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [organizationFilter, setOrganizationFilter] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [temporaryPassword, setTemporaryPassword] = useState('');
  const [createdUsername, setCreatedUsername] = useState('');
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [form, setForm] = useState<CreateUserPayload>({ username: '', email: '', firstName: '', lastName: '', roleId: '', subRole: '', dolibarrTiersId: '' });

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await listUsers(); setUsers(result.data); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); void listRoles().then(setRoles); }, [refresh]);

  const visibleUsers = useMemo(() => users.filter(user => {
    const organization = `${user.organization?.name ?? ''} ${user.organization?.id ?? ''} ${user.dolibarrTiersId ?? ''}`.toLowerCase();
    return (!roleFilter || user.role?.name === roleFilter) &&
      (!statusFilter || (statusFilter === 'actif' ? user.isActive : !user.isActive)) &&
      (!organizationFilter || organization.includes(organizationFilter.toLowerCase().trim()));
  }), [users, roleFilter, statusFilter, organizationFilter]);

  const submit = async (event: FormEvent) => {
    event.preventDefault(); setSaving(true); setFormError('');
    try {
      const response = await createUser({ ...form, subRole: form.subRole || undefined, dolibarrTiersId: form.dolibarrTiersId || undefined });
      setTemporaryPassword(response.data.mot_de_passe_temporaire);
      setCreatedUsername(response.data.utilisateur.username);
      setCreateOpen(false); setPasswordOpen(true);
      setForm({ username: '', email: '', firstName: '', lastName: '', roleId: '', subRole: '', dolibarrTiersId: '' });
      await refresh();
    } catch (e) { setFormError(e instanceof Error ? e.message : 'Création du compte impossible.'); }
    finally { setSaving(false); }
  };

  return <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}><TopBar admin /><div className="shell"><Sidebar /><main className="main"><div className="container">
    <header className="page-heading"><div><h1>Utilisateurs</h1><p className="sub">Comptes, rôles, rattachement Dolibarr et état d’accès.</p></div><div className="row"><Link className="btn" to="/admin/users/new">Formulaire détaillé</Link><button className="btn primary" onClick={() => setCreateOpen(true)}>Créer un utilisateur</button></div></header>
    {error && <div role="alert" className="section-error">{error}</div>}
    <section className="card" aria-label="Filtres utilisateurs"><div className="filter-grid">
      <label className="field">Rôle<select style={inputStyle} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="">Tous les rôles</option>{roles.map(role => <option key={role.id} value={role.name}>{role.name}</option>)}</select></label>
      <label className="field">Organisation / tiers Dolibarr<input style={inputStyle} value={organizationFilter} onChange={e => setOrganizationFilter(e.target.value)} placeholder="Nom ou identifiant" /></label>
      <label className="field">Statut<select style={inputStyle} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">Tous</option><option value="actif">Actifs</option><option value="inactif">Inactifs</option></select></label>
    </div></section>
    <section className="card table-card"><div className="section-heading"><h2>Comptes ({visibleUsers.length})</h2><button className="btn" onClick={() => void refresh()} disabled={loading}>Actualiser</button></div><div className="table-scroll"><table><thead><tr><th>Nom d’utilisateur</th><th>Email</th><th>Rôle</th><th>Sous-rôle</th><th>Organisation / tiers</th><th>Statut</th><th>Création</th></tr></thead><tbody>
      {visibleUsers.map(user => <tr key={user.id}><td className="strong-cell">{user.username}</td><td>{user.email}</td><td><span className="status-pill blue">{user.role?.name ?? 'Non défini'}</span></td><td>{user.subRole ?? '—'}</td><td>{user.organization?.name ?? user.organization?.id ?? '—'}{user.dolibarrTiersId && <small className="cell-secondary">Tiers {user.dolibarrTiersId}</small>}</td><td><span className={`status-pill ${user.isActive ? 'green' : 'grey'}`}>{user.isActive ? 'Actif' : 'Inactif'}</span></td><td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString('fr-FR') : '—'}</td></tr>)}
      {!loading && visibleUsers.length === 0 && <tr><td colSpan={7} className="empty-cell">Aucun compte ne correspond aux filtres.</td></tr>}{loading && <tr><td colSpan={7} className="empty-cell">Chargement des comptes…</td></tr>}
    </tbody></table></div></section>
  </div></main></div><Footer />
  {createOpen && <Modal title="Créer un utilisateur" onClose={() => setCreateOpen(false)} size="wide"><p className="sub">Le mot de passe temporaire sera affiché une seule fois après la création.</p>{formError && <div role="alert" className="section-error">{formError}</div>}<form onSubmit={submit} className="form-grid">
    <label className="field">Prénom<input style={inputStyle} required value={form.firstName} onChange={e => setForm({ ...form, firstName: e.target.value })} /></label>
    <label className="field">Nom<input style={inputStyle} required value={form.lastName} onChange={e => setForm({ ...form, lastName: e.target.value })} /></label>
    <label className="field">Nom d’utilisateur<input style={inputStyle} required minLength={3} value={form.username} onChange={e => setForm({ ...form, username: e.target.value })} /></label>
    <label className="field">Email<input style={inputStyle} type="email" required value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></label>
    <label className="field">Rôle<select style={inputStyle} required value={form.roleId} onChange={e => setForm({ ...form, roleId: e.target.value })}><option value="">Choisir un rôle</option>{roles.map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
    <label className="field">Sous-rôle<input style={inputStyle} value={form.subRole ?? ''} onChange={e => setForm({ ...form, subRole: e.target.value })} /></label>
    <label className="field form-grid-wide">ID tiers Dolibarr (facultatif)<input style={inputStyle} value={form.dolibarrTiersId ?? ''} onChange={e => setForm({ ...form, dolibarrTiersId: e.target.value })} /></label>
    <div className="form-actions form-grid-wide"><button type="button" className="btn" onClick={() => setCreateOpen(false)}>Annuler</button><button className="btn primary" disabled={saving}>{saving ? 'Création…' : 'Créer le compte'}</button></div>
  </form></Modal>}
  <MotDePasseModal isOpen={passwordOpen} motDePasse={temporaryPassword} nomUtilisateur={createdUsername} onClose={() => setPasswordOpen(false)} />
  </div>;
}
