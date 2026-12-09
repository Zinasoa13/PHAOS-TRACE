import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import WorkspaceLayout from '../components/layout/WorkspaceLayout';
import Modal from '../components/ui/Modal';
import MotDePasseModal from '../components/modals/MotDePasseModal';
import {
  createUser,
  listRoles,
  listUsers,
  validerCompteInstitutionnel,
  type AgentType,
  type CreateUserPayload,
  type StatutValidationCompte,
  type UtilisateurDto,
} from '../services/users.service';
import { listOrganizations, type OrganisationDto } from '../services/entreprises.service';
import { produitsApi } from '../services/produits.api';
import ProjetsInstitutionSelector from '../components/institutions/ProjetsInstitutionSelector';

const inputStyle = { width: '100%', padding: '9px 11px', border: '1px solid var(--line)', borderRadius: 7, color: 'var(--ink)', background: 'var(--card-bg)' };

const formulaireVide: CreateUserPayload = {
  username: '', email: '', firstName: '', lastName: '', roleId: '',
  phoneNumber: '', address: '', subRole: '', organizationId: '', dolibarrTiersId: '',
};

type MiseAJour = <K extends keyof CreateUserPayload>(cle: K, valeur: CreateUserPayload[K]) => void;

/** Formulaire dédié au responsable d'entreprise (rattachement obligatoire). */
function FormulaireResponsableEntreprise({
  form, maj, organizations, lots,
}: {
  form: CreateUserPayload;
  maj: MiseAJour;
  organizations: OrganisationDto[];
  lots: Array<{ id: string; code_lot: string; nombre_produits: number }>;
}) {
  const entreprises = organizations.filter(o => o.type === 'ENTREPRISE');
  const entreprise = entreprises.find(o => o.id === form.organizationId);
  return <div className="form-grid">
    <label className="field">Nom du responsable<input style={inputStyle} required value={form.lastName} onChange={e => maj('lastName', e.target.value)} /></label>
    <label className="field">Prénom du responsable<input style={inputStyle} required value={form.firstName} onChange={e => maj('firstName', e.target.value)} /></label>
    <label className="field">Contact<input style={inputStyle} required value={form.phoneNumber ?? ''} onChange={e => maj('phoneNumber', e.target.value)} /></label>
    <label className="field">Email<input style={inputStyle} type="email" required value={form.email} onChange={e => {
      maj('email', e.target.value);
      if (!form.username) maj('username', e.target.value.split('@')[0]);
    }} /></label>
    <label className="field">Identifiant entreprise (obligatoire)<select style={inputStyle} required value={form.organizationId ?? ''} onChange={e => maj('organizationId', e.target.value)}>
      <option value="">Choisir une entreprise</option>
      {entreprises.map(o => <option key={o.id} value={o.id}>{o.name} — {o.id}</option>)}
    </select></label>
    <label className="field">Nom entreprise (repris automatiquement)<input style={inputStyle} readOnly value={entreprise?.name ?? ''} /></label>
    <label className="field form-grid-wide">Lot de produits à rattacher (facultatif)<select style={inputStyle} value={form.lotProduitId ?? ''} onChange={e => maj('lotProduitId', e.target.value)}>
      <option value="">— Aucun lot —</option>
      {lots.map(l => <option key={l.id} value={l.id}>{l.code_lot} ({l.nombre_produits} produit(s))</option>)}
    </select></label>
    <label className="field form-grid-wide">Adresse<input style={inputStyle} required value={form.address ?? ''} onChange={e => maj('address', e.target.value)} placeholder={entreprise?.address ?? ''} /></label>
    <p className="sub form-grid-wide">Un responsable d’entreprise ne peut être créé sans rattachement à une entreprise existante. Pour créer l’entreprise en même temps, utilisez la section « Entreprises ».</p>
  </div>;
}

/** Formulaire pour tous les autres rôles (champs adaptés au rôle). */
function FormulaireStandard({
  form, maj, organizations, roleName,
}: {
  form: CreateUserPayload;
  maj: MiseAJour;
  organizations: OrganisationDto[];
  roleName: string;
}) {
  const orgRequise = ['RESPONSABLE_STOCK', 'MINISTERE', 'BAILLEUR'].includes(roleName);
  const estInstitution = roleName === 'MINISTERE' || roleName === 'BAILLEUR';
  const typeAttendu =
    roleName === 'RESPONSABLE_STOCK' ? 'PHAOS'
      : roleName === 'MINISTERE' ? 'MINISTERE'
        : roleName === 'BAILLEUR' ? 'BAILLEUR'
          : undefined;
  const organisationsDisponibles = typeAttendu
    ? organizations.filter(o => o.type === typeAttendu)
    : organizations;
  return <div className="form-grid">
    <label className="field">Prénom<input style={inputStyle} required value={form.firstName} onChange={e => maj('firstName', e.target.value)} /></label>
    <label className="field">Nom<input style={inputStyle} required value={form.lastName} onChange={e => maj('lastName', e.target.value)} /></label>
    <label className="field">Nom d’utilisateur<input style={inputStyle} required minLength={3} value={form.username} onChange={e => maj('username', e.target.value)} /></label>
    <label className="field">Email<input style={inputStyle} type="email" required value={form.email} onChange={e => maj('email', e.target.value)} /></label>
    <label className="field">Contact<input style={inputStyle} value={form.phoneNumber ?? ''} onChange={e => maj('phoneNumber', e.target.value)} /></label>
    <label className="field">Sous-rôle<input style={inputStyle} value={form.subRole ?? ''} onChange={e => maj('subRole', e.target.value)} /></label>
    {(orgRequise || roleName === 'AGENT_TERRAIN') && (
      <label className="field">Organisation {orgRequise ? '(obligatoire)' : '(facultatif — « Aucune » autorisée)'}
        <select style={inputStyle} required={orgRequise} value={form.organizationId ?? ''} onChange={e => maj('organizationId', e.target.value)}>
          <option value="">Aucune</option>
          {organisationsDisponibles.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      </label>
    )}
    {roleName === 'AGENT_TERRAIN' && (
      <label className="field">Type d’agent<select style={inputStyle} required value={form.agentType ?? ''} onChange={e => maj('agentType', e.target.value as AgentType)}>
        <option value="">Choisir</option>
        <option value="INTERNE">INTERNE</option>
        <option value="REVENDEUR">REVENDEUR</option>
        <option value="DISTRIBUTEUR">DISTRIBUTEUR</option>
      </select></label>
    )}
    {estInstitution && (
      <div className="form-grid-wide">
        <ProjetsInstitutionSelector
          institution={roleName === 'MINISTERE' ? 'MINISTERE' : 'BAILLEUR'}
          selection={form.projet_ids ?? []}
          onChange={ids => maj('projet_ids', ids)}
        />
      </div>
    )}
    {roleName !== 'AGENT_TERRAIN' && (
      <label className="field form-grid-wide">ID tiers Dolibarr (facultatif)<input style={inputStyle} value={form.dolibarrTiersId ?? ''} onChange={e => maj('dolibarrTiersId', e.target.value)} /></label>
    )}
  </div>;
}

export default function UsersPage() {
  const [users, setUsers] = useState<UtilisateurDto[]>([]);
  const [roles, setRoles] = useState<Array<{ id: string; name: string }>>([]);
  const [organizations, setOrganizations] = useState<OrganisationDto[]>([]);
  const [lots, setLots] = useState<Array<{ id: string; code_lot: string; nombre_produits: number }>>([]);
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
  const [form, setForm] = useState<CreateUserPayload>(formulaireVide);
  const [validationEnCours, setValidationEnCours] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [result, orgs] = await Promise.all([
        listUsers(),
        listOrganizations().catch(() => null),
      ]);
      setUsers(result.data);
      // Les organisations sont rechargées pour refléter les projets
      // nouvellement rattachés (pré-remplissage du formulaire).
      if (orgs) setOrganizations(orgs.data);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Chargement impossible'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    void refresh();
    void listRoles().then(setRoles);
    void produitsApi.listerLots().then(setLots).catch(() => undefined);
  }, [refresh]);

  const visibleUsers = useMemo(() => users.filter(user => {
    const organisation = `${user.organization?.name ?? ''} ${user.organization?.id ?? ''} ${user.dolibarrTiersId ?? ''}`.toLowerCase();
    return (!roleFilter || user.role?.name === roleFilter) &&
      (!statusFilter || (statusFilter === 'actif' ? user.isActive : !user.isActive)) &&
      (!organizationFilter || organisation.includes(organizationFilter.toLowerCase().trim()));
  }), [users, roleFilter, statusFilter, organizationFilter]);

  const roleName = roles.find(role => role.id === form.roleId)?.name ?? '';
  const estResponsable = roleName === 'RESPONSABLE_ENTREPRISE';
  const estInstitution = roleName === 'MINISTERE' || roleName === 'BAILLEUR';
  const maj: MiseAJour = (cle, valeur) => setForm(ancien => ({ ...ancien, [cle]: valeur }));

  // Reprend les projets déjà portés par l'organisation choisie pour ne pas les
  // détacher involontairement lors de la création du compte.
  useEffect(() => {
    if (!estInstitution) return;
    const organisation = organizations.find(o => o.id === form.organizationId);
    setForm(ancien => ({ ...ancien, projet_ids: organisation?.projet_ids ?? [] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estInstitution, form.organizationId, organizations]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true); setFormError('');
    try {
      if (estResponsable && !form.organizationId) {
        throw new Error("Un responsable d'entreprise doit être rattaché à une entreprise (ID entreprise obligatoire).");
      }
      const payload: CreateUserPayload = roleName === 'AGENT_TERRAIN'
        ? { ...form, dolibarrTiersId: undefined }
        : form;
      const response = await createUser(payload);
      setTemporaryPassword(response.data.mot_de_passe_temporaire);
      setCreatedUsername(response.data.utilisateur.username);
      setCreateOpen(false); setPasswordOpen(true);
      setForm(formulaireVide);
      await refresh();
    } catch (e) {
      // ApiError porte le message exact du body.message de l'API.
      setFormError(e instanceof Error ? e.message : 'Création du compte impossible.');
    } finally { setSaving(false); }
  };

  const deciderValidation = async (
    user: UtilisateurDto,
    statut: StatutValidationCompte,
  ) => {
    const organizationId = user.organization?.id;
    if (!organizationId) return;
    setValidationEnCours(user.id);
    setError('');
    try {
      await validerCompteInstitutionnel(
        organizationId,
        statut,
        statut === 'REJETE' ? 'Compte rejeté par le Superadmin.' : undefined,
      );
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Mise à jour de la validation impossible.');
    } finally {
      setValidationEnCours('');
    }
  };

  const estCompteInstitutionnel = (user: UtilisateurDto) =>
    user.role?.name === 'MINISTERE' || user.role?.name === 'BAILLEUR';

  const libelleValidation: Record<StatutValidationCompte, string> = {
    EN_ATTENTE: 'En attente',
    VALIDE: 'Validé',
    REJETE: 'Rejeté',
  };

  const classeValidation: Record<StatutValidationCompte, string> = {
    EN_ATTENTE: 'amber',
    VALIDE: 'green',
    REJETE: 'red',
  };

  return <WorkspaceLayout tag="· COOKTRACE — Utilisateurs">
    <header className="page-heading"><div><h1>Utilisateurs</h1><p className="sub">Comptes, rôles, rattachement Dolibarr et état d’accès.</p></div><div className="row"><Link className="btn" to="/admin/users/new">Formulaire détaillé</Link><button className="btn primary" onClick={() => setCreateOpen(true)}>Créer un utilisateur</button></div></header>
    {error && <div role="alert" className="section-error">{error}</div>}
    <section className="card" aria-label="Filtres utilisateurs"><div className="filter-grid">
      <label className="field">Rôle<select style={inputStyle} value={roleFilter} onChange={e => setRoleFilter(e.target.value)}><option value="">Tous les rôles</option>{roles.map(role => <option key={role.id} value={role.name}>{role.name}</option>)}</select></label>
      <label className="field">Organisation / tiers Dolibarr<input style={inputStyle} value={organizationFilter} onChange={e => setOrganizationFilter(e.target.value)} placeholder="Nom ou identifiant" /></label>
      <label className="field">Statut<select style={inputStyle} value={statusFilter} onChange={e => setStatusFilter(e.target.value)}><option value="">Tous</option><option value="actif">Actifs</option><option value="inactif">Inactifs</option></select></label>
    </div></section>
    <section className="card table-card"><div className="section-heading"><h2>Comptes ({visibleUsers.length})</h2><button className="btn" onClick={() => void refresh()} disabled={loading}>Actualiser</button></div><div className="table-scroll"><table><thead><tr><th>Nom d’utilisateur</th><th>Email</th><th>Rôle</th><th>Sous-rôle</th><th>Organisation / tiers</th><th>Projets / régions</th><th>Validation</th><th>Statut</th><th>Création</th></tr></thead><tbody>
      {visibleUsers.map(user => {
        const institution = estCompteInstitutionnel(user);
        const statut = user.statut_validation ?? 'EN_ATTENTE';
        const regions = user.regions ?? user.organization?.regions ?? [];
        const projets = user.projet_ids ?? user.organization?.projet_ids ?? [];
        return <tr key={user.id}>
          <td className="strong-cell">{user.username}</td>
          <td>{user.email}</td>
          <td><span className="status-pill blue">{user.role?.name ?? 'Non défini'}</span></td>
          <td>{user.subRole ?? '—'}</td>
          <td>{user.organization?.name ?? user.organization?.id ?? '—'}{user.dolibarrTiersId && <small className="cell-secondary">Tiers {user.dolibarrTiersId}</small>}</td>
          <td>{institution
            ? <>{projets.length} projet(s){regions.length > 0 && <small className="cell-secondary">{regions.join(', ')}</small>}</>
            : '—'}</td>
          <td>{institution
            ? <div>
                <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                  <span className={`status-pill ${classeValidation[statut]}`}>{libelleValidation[statut]}</span>
                  <button className="btn" type="button" disabled={validationEnCours === user.id || statut === 'VALIDE'} onClick={() => void deciderValidation(user, 'VALIDE')}>Valider</button>
                  <button className="btn" type="button" disabled={validationEnCours === user.id || statut === 'REJETE'} onClick={() => void deciderValidation(user, 'REJETE')}>Rejeter</button>
                </div>
                {user.date_validation && <small className="cell-secondary">Décision : {new Date(user.date_validation).toLocaleDateString('fr-FR')}</small>}
                {statut === 'REJETE' && user.motif_rejet && <small className="cell-secondary">Motif : {user.motif_rejet}</small>}
              </div>
            : '—'}</td>
          <td><span className={`status-pill ${user.isActive ? 'green' : 'grey'}`}>{user.isActive ? 'Actif' : 'Inactif'}</span></td>
          <td>{user.createdAt ? new Date(user.createdAt).toLocaleDateString('fr-FR') : '—'}</td>
        </tr>;
      })}
      {!loading && visibleUsers.length === 0 && <tr><td colSpan={9} className="empty-cell">Aucun compte ne correspond aux filtres.</td></tr>}{loading && <tr><td colSpan={9} className="empty-cell">Chargement des comptes…</td></tr>}
    </tbody></table></div></section>
  {createOpen && <Modal title={estResponsable ? 'Créer un responsable d’entreprise' : 'Créer un utilisateur'} onClose={() => setCreateOpen(false)} size="wide">
    <p className="sub">Le mot de passe temporaire sera affiché une seule fois après la création.</p>
    {formError && <div role="alert" className="section-error">{formError}</div>}
    <form onSubmit={submit} className="form-grid">
      <label className="field form-grid-wide">Rôle<select style={inputStyle} required value={form.roleId} onChange={e => maj('roleId', e.target.value)}><option value="">Choisir un rôle</option>{roles.filter(role => role.name !== 'MINISTERE' && role.name !== 'BAILLEUR').map(role => <option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
      {!form.roleId && <p className="sub form-grid-wide">Sélectionnez d’abord un rôle : le formulaire s’adapte (responsable d’entreprise, agent terrain, etc.).</p>}
      {estResponsable && <FormulaireResponsableEntreprise form={form} maj={maj} organizations={organizations} lots={lots} />}
      {form.roleId && !estResponsable && <FormulaireStandard form={form} maj={maj} organizations={organizations} roleName={roleName} />}
      {form.roleId && <div className="form-actions form-grid-wide"><button type="button" className="btn" onClick={() => setCreateOpen(false)}>Annuler</button><button className="btn primary" disabled={saving}>{saving ? 'Création…' : 'Créer le compte'}</button></div>}
    </form>
  </Modal>}
  <MotDePasseModal isOpen={passwordOpen} motDePasse={temporaryPassword} nomUtilisateur={createdUsername} onClose={() => setPasswordOpen(false)} />
  </WorkspaceLayout>;
}
