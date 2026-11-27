import { useState } from 'react';
import Modal from '../ui/Modal';

interface MotDePasseModalProps {
  isOpen: boolean;
  motDePasse: string;
  nomUtilisateur: string;
  onClose: () => void;
}

export default function MotDePasseModal({ isOpen, motDePasse, nomUtilisateur, onClose }: MotDePasseModalProps) {
  const [copie, setCopie] = useState(false);
  if (!isOpen) return null;

  const handleCopier = async () => {
    try {
      await navigator.clipboard.writeText(motDePasse);
    } catch {
      const field = document.createElement('textarea');
      field.value = motDePasse;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      document.execCommand('copy');
      field.remove();
    }
    setCopie(true);
    window.setTimeout(() => setCopie(false), 2500);
  };

  return <Modal title="Compte créé avec succès" onClose={onClose}>
    <p style={{ marginTop: 0, color: 'var(--muted)' }}>Identifiant : <strong>{nomUtilisateur}</strong></p>
    <div role="status" style={{ padding: 12, borderRadius: 8, background: 'rgba(234,179,8,.12)', color: 'var(--ink)', marginBottom: 16 }}>
      Ce mot de passe temporaire ne sera plus affiché après la fermeture. Copiez-le et transmettez-le de façon sécurisée.
    </div>
    <label htmlFor="temporary-password" style={{ display: 'block', marginBottom: 6, fontWeight: 700 }}>Mot de passe temporaire</label>
    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
      <code id="temporary-password" style={{ flex: 1, overflowWrap: 'anywhere', padding: 12, borderRadius: 8, background: 'var(--soft)', color: 'var(--ink)', fontSize: 17 }}>{motDePasse}</code>
      <button type="button" className="btn primary" onClick={() => void handleCopier()}>{copie ? 'Copié !' : 'Copier'}</button>
    </div>
    <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 20 }}><button className="btn" type="button" onClick={onClose}>Fermer et continuer</button></div>
  </Modal>;
}
