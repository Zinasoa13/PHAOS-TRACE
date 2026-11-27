import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import TopBar from '../components/layout/TopBar';
import Sidebar from '../components/layout/Sidebar';
import Footer from '../components/layout/Footer';
import { listUsers, type UtilisateurDto } from '../services/users.service';

export default function UsersPage() {
  const [users, setUsers] = useState<UtilisateurDto[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try { const result = await listUsers(); setUsers(result.data); }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}><TopBar admin /><div className="shell"><Sidebar /><main className="main"><div className="container">
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}><div><h1>Utilisateurs</h1><p className="sub">Comptes, rôles, rattachement Dolibarr et état d’accès.</p></div><Link className="btn" to="/admin/users/new">Créer un utilisateur</Link></div>
    {error && <p role="alert" style={{ color: '#dc2626' }}>{error}</p>}
    <div className="card" style={{ padding: 16, overflowX: 'auto' }}><table><thead><tr><th>Nom d’utilisateur</th><th>Email</th><th>Rôle</th><th>Sous-rôle</th><th>Tiers Dolibarr</th><th>Statut</th><th>Création</th></tr></thead><tbody>
      {users.map(user => <tr key={user.id}><td>{user.username}</td><td>{user.email}</td><td>{user.role?.name ?? '—'}</td><td>{user.subRole ?? '—'}</td><td>{user.dolibarrTiersId ?? '—'}</td><td>{user.isActive ? 'Actif' : 'Inactif'}</td><td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}</td></tr>)}
      {!loading && users.length === 0 && <tr><td colSpan={7}>Aucun compte utilisateur.</td></tr>}{loading && <tr><td colSpan={7}>Chargement…</td></tr>}
    </tbody></table><button className="btn" style={{ marginTop: 12 }} onClick={() => void refresh()}>Actualiser</button></div>
  </div></main></div><Footer /></div>;
}
