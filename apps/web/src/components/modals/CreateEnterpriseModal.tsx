import { useMemo, useState, type FormEvent } from 'react';
import Modal from '../ui/Modal';
import {
  createEnterprise,
  genererCodeEntreprise,
  type CreateEnterpriseResponse,
} from '../../services/entreprises.service';

const inputStyle = {
  width: '100%', padding: '9px 11px', border: '1px solid var(--line)',
  borderRadius: 7, color: 'var(--ink)', background: 'var(--card-bg)',
};

interface Props {
  onClose: () => void;
  onCreated: (response: CreateEnterpriseResponse) => void;
}

/** Création couplée : entreprise + synchronisation Dolibarr + responsable. */
export default function CreateEnterpriseModal({ onClose, onCreated }: Props) {
  const [nom, setNom] = useState('');
  const [formeJuridique, setFormeJuridique] = useState('SARLU');
  const [siegeSocial, setSiegeSocial] = useState('');
  const [activite, setActivite] = useState('');
  const [responsableNom, setResponsableNom] = useState('');
  const [contactResponsable, setContactResponsable] = useState('');
  const [prenomResponsable, setPrenomResponsable] = useState('');
  const [nomResponsable, setNomResponsable] = useState('');
  const [emailResponsable, setEmailResponsable] = useState('');
  const [contactResponsableCompte, setContactResponsableCompte] = useState('');
  const [adresseResponsable, setAdresseResponsable] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const code = useMemo(() => genererCodeEntreprise(nom || 'ENTREPRISE'), [nom]);
  const nomCompletResponsable = `${prenomResponsable} ${nomResponsable}`.trim();
  const identifiantResponsable = useMemo(() => {
    const base = emailResponsable.split('@')[0].replace(/[^a-zA-Z0-9._-]/g, '');
    return base.length >= 3 ? base : `${base || 'responsable'}01`;
  }, [emailResponsable]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      const response = await createEnterprise({
        name: nom,
        code,
        type: 'COMPANY',
        email: emailResponsable,
        address: siegeSocial,
        formeJuridique,
        activite,
        responsableNom: responsableNom || nomCompletResponsable,
        contactResponsable: contactResponsable || contactResponsableCompte,
        synchroniserDolibarr: true,
        responsable: {
          username: identifiantResponsable,
          email: emailResponsable,
          firstName: prenomResponsable,
          lastName: nomResponsable,
          phoneNumber: contactResponsableCompte || contactResponsable,
          address: adresseResponsable || siegeSocial,
        },
      });
      onCreated(response);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Création de l’entreprise impossible.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Créer une entreprise et son responsable" onClose={onClose} size="wide">
      <p className="sub">L’entreprise est synchronisée avec le module Tiers Dolibarr (/thirdparties) et le compte du responsable est créé en une seule action.</p>
      {error && <div role="alert" className="section-error">{error}</div>}
      <form onSubmit={submit} className="form-grid">
        <fieldset className="form-grid-wide">
          <legend>Entreprise</legend>
          <div className="form-grid">
            <label className="field">Nom de l’entreprise<input style={inputStyle} required value={nom} onChange={e => setNom(e.target.value)} placeholder="Raison sociale" /></label>
            <label className="field">Forme juridique<input style={inputStyle} value={formeJuridique} onChange={e => setFormeJuridique(e.target.value)} /></label>
            <label className="field">Siège social<input style={inputStyle} value={siegeSocial} onChange={e => setSiegeSocial(e.target.value)} /></label>
            <label className="field">Activité<input style={inputStyle} value={activite} onChange={e => setActivite(e.target.value)} /></label>
            <label className="field">Responsable entreprise — nom<input style={inputStyle} value={responsableNom} onChange={e => setResponsableNom(e.target.value)} placeholder={nomCompletResponsable || 'Repris du responsable'} /></label>
            <label className="field">Contact responsable<input style={inputStyle} value={contactResponsable} onChange={e => setContactResponsable(e.target.value)} placeholder={contactResponsableCompte || 'Repris du contact du compte'} /></label>
          </div>
        </fieldset>

        <fieldset className="form-grid-wide">
          <legend>Compte du responsable entreprise</legend>
          <div className="form-grid">
            <label className="field">Prénom<input style={inputStyle} required value={prenomResponsable} onChange={e => setPrenomResponsable(e.target.value)} /></label>
            <label className="field">Nom<input style={inputStyle} required value={nomResponsable} onChange={e => setNomResponsable(e.target.value)} /></label>
            <label className="field">Contact<input style={inputStyle} required value={contactResponsableCompte} onChange={e => setContactResponsableCompte(e.target.value)} /></label>
            <label className="field">Email<input style={inputStyle} type="email" required value={emailResponsable} onChange={e => setEmailResponsable(e.target.value)} /></label>
            <label className="field">Nom entreprise (repris automatiquement)<input style={inputStyle} readOnly value={nom} placeholder="Nom de l’entreprise" /></label>
            <label className="field">Adresse<input style={inputStyle} value={adresseResponsable} onChange={e => setAdresseResponsable(e.target.value)} placeholder={siegeSocial || 'Siège social'} /></label>
            <label className="field form-grid-wide">Identifiant entreprise (généré après création)<input style={inputStyle} readOnly value={code} /></label>
          </div>
        </fieldset>

        <div className="form-actions form-grid-wide">
          <button type="button" className="btn" onClick={onClose}>Annuler</button>
          <button className="btn primary" disabled={saving}>{saving ? 'Création…' : 'Créer l’entreprise et le responsable'}</button>
        </div>
      </form>
    </Modal>
  );
}
