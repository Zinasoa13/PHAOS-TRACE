import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { LogIn, AlertCircle, Eye, EyeOff, Lock, User as UserIcon } from 'lucide-react';
import { useAuthStore } from '../store/auth.store';
import TopBar from '../components/layout/TopBar';
import Footer from '../components/layout/Footer';

type EspaceRole = 'RESPONSABLE_ENTREPRISE' | 'MINISTERE' | 'SUPERADMIN';
interface LoginNavigationState {
  from?: { pathname?: string };
  authSpace?: { expectedRole: EspaceRole };
  sessionExpired?: boolean;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { login, isLoading, error, clearError } = useAuthStore();
  const navigationState = location.state as LoginNavigationState | null;
  const authSpace = navigationState?.authSpace;
  const fromLocation = navigationState?.from?.pathname;
  const spacePaths: Record<EspaceRole, string> = {
    RESPONSABLE_ENTREPRISE: '/company',
    MINISTERE: '/institution',
    SUPERADMIN: '/admin',
  };
  const emailRequired = authSpace?.expectedRole === 'RESPONSABLE_ENTREPRISE' ||
    authSpace?.expectedRole === 'MINISTERE';
  const spaceTitle = authSpace?.expectedRole === 'RESPONSABLE_ENTREPRISE'
    ? 'Connexion Responsable Entreprise'
    : authSpace?.expectedRole === 'MINISTERE'
      ? 'Connexion Ministère'
      : authSpace?.expectedRole === 'SUPERADMIN'
        ? 'Connexion Superadmin'
        : 'Connexion sécurisée';

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearError();

    if (!identifier.trim()) {
      setLocalError(emailRequired ? 'Veuillez saisir votre adresse e-mail.' : "Veuillez saisir votre email ou votre nom d'utilisateur.");
      return;
    }
    if (emailRequired && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identifier.trim())) {
      setLocalError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    if (!password) {
      setLocalError('Veuillez saisir votre mot de passe.');
      return;
    }

    try {
      const defaultRedirect = await login({
        identifier: identifier.trim(),
        password,
      }, authSpace?.expectedRole);
      navigate(
        (authSpace && spacePaths[authSpace.expectedRole]) ||
          (fromLocation && fromLocation !== '/' ? fromLocation : defaultRedirect),
        { replace: true },
      );
    } catch (err: unknown) {
      // L'erreur est gérée dans le store et affichée dans la bannière
      setLocalError(err instanceof Error ? err.message : 'Échec de connexion.');
    }
  };

  const displayedError = localError || error;

  return (
    <>
      <TopBar tag="· Connexion sécurisée" />
      <div
        style={{
          minHeight: 'calc(100vh - 140px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px 16px',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: 420,
            background: 'var(--surface, #1e2235)',
            border: '1px solid var(--border, #2a2f47)',
            borderRadius: 14,
            padding: '36px 30px',
            boxShadow: '0 12px 40px rgba(0,0,0,0.3)',
          }}
        >
          {/* Logo et titre */}
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 12,
                background: 'rgba(249,115,22,0.12)',
                border: '1px solid rgba(249,115,22,0.3)',
                color: 'var(--orange, #f97316)',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14,
              }}
            >
              <LogIn size={26} />
            </div>
            <h1 style={{ fontSize: 22, fontWeight: 800, margin: '0 0 6px 0', letterSpacing: '-0.02em' }}>
              PHAOS COOK<b style={{ color: 'var(--orange, #f97316)' }}>TRACE</b>
            </h1>
            <p style={{ margin: 0, fontSize: 13, color: 'var(--muted, #8892a4)' }}>
              {spaceTitle}
            </p>
          </div>

          {navigationState?.sessionExpired && (
            <div
              role="status"
              style={{
                background: 'rgba(234,179,8,0.12)',
                border: '1px solid rgba(234,179,8,0.35)',
                borderRadius: 8,
                padding: '11px 13px',
                marginBottom: 18,
                color: 'var(--fg, #e2e8f0)',
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              Votre session a expiré après 30 minutes de validité et n’a pas pu être renouvelée. Reconnectez-vous pour reprendre votre navigation.
            </div>
          )}

          {emailRequired && (
            <div
              role="note"
              style={{
                background: 'rgba(249,115,22,0.08)',
                border: '1px solid rgba(249,115,22,0.2)',
                borderRadius: 8,
                padding: '11px 13px',
                marginBottom: 18,
                color: 'var(--muted, #aab2c0)',
                fontSize: 12,
                lineHeight: 1.5,
              }}
            >
              Lors de votre première connexion, utilisez le mot de passe reçu par e-mail. Vous pourrez ensuite le personnaliser dans votre section Profil.
            </div>
          )}

          {/* Bannière d'erreur explicite sans blocage UI */}
          {displayedError && (
            <div
              style={{
                background: 'rgba(239,68,68,0.1)',
                border: '1px solid rgba(239,68,68,0.35)',
                borderRadius: 8,
                padding: '12px 14px',
                marginBottom: 20,
                color: '#f87171',
                fontSize: 13,
                display: 'flex',
                alignItems: 'flex-start',
                gap: 10,
              }}
            >
              <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
              <div style={{ flex: 1, lineHeight: 1.4 }}>
                {displayedError}
              </div>
            </div>
          )}

          {/* Formulaire */}
          <form onSubmit={handleSubmit}>
            {/* Identifiant */}
            <div style={{ marginBottom: 18 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--muted, #8892a4)',
                  marginBottom: 6,
                }}
              >
                {emailRequired ? 'Adresse e-mail' : 'Identifiant (Email ou Nom d’utilisateur)'}
              </label>
              <div style={{ position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--muted, #8892a4)',
                    display: 'flex',
                  }}
                >
                  <UserIcon size={16} />
                </span>
                <input
                  type={emailRequired ? 'email' : 'text'}
                  required
                  autoFocus
                  autoComplete={emailRequired ? 'email' : 'username'}
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    if (displayedError) {
                      setLocalError(null);
                      clearError();
                    }
                  }}
                  placeholder={emailRequired ? 'nom@organisation.mg' : 'admin@phaos-trace.org ou superadmin'}
                  style={{
                    width: '100%',
                    padding: '10px 12px 10px 38px',
                    borderRadius: 8,
                    border: '1px solid var(--border, #2a2f47)',
                    background: 'var(--bg, #131622)',
                    color: 'var(--fg, #e2e8f0)',
                    fontSize: 14,
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>
            </div>

            {/* Mot de passe */}
            <div style={{ marginBottom: 24 }}>
              <label
                style={{
                  display: 'block',
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--muted, #8892a4)',
                  marginBottom: 6,
                }}
              >
                Mot de passe
              </label>
              <div style={{ position: 'relative' }}>
                <span
                  style={{
                    position: 'absolute',
                    left: 12,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    color: 'var(--muted, #8892a4)',
                    display: 'flex',
                  }}
                >
                  <Lock size={16} />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (displayedError) {
                      setLocalError(null);
                      clearError();
                    }
                  }}
                  placeholder="••••••••"
                  style={{
                    width: '100%',
                    padding: '10px 40px 10px 38px',
                    borderRadius: 8,
                    border: '1px solid var(--border, #2a2f47)',
                    background: 'var(--bg, #131622)',
                    color: 'var(--fg, #e2e8f0)',
                    fontSize: 14,
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  style={{
                    position: 'absolute',
                    right: 10,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: 'var(--muted, #8892a4)',
                    display: 'flex',
                    padding: 4,
                  }}
                  title={showPassword ? 'Masquer' : 'Afficher'}
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            {/* Bouton de soumission */}
            <button
              type="submit"
              disabled={isLoading}
              style={{
                width: '100%',
                padding: '11px',
                borderRadius: 8,
                border: 'none',
                background: isLoading ? 'rgba(249,115,22,0.6)' : 'var(--orange, #f97316)',
                color: '#fff',
                fontSize: 14,
                fontWeight: 700,
                cursor: isLoading ? 'not-allowed' : 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                transition: 'background 0.2s',
              }}
            >
              {isLoading ? (
                <>Connexion en cours...</>
              ) : (
                <>
                  <LogIn size={16} /> Se connecter
                </>
              )}
            </button>
          </form>

          {/* Lien retour / information */}
          <div style={{ marginTop: 20, textAlign: 'center' }}>
            <button
              type="button"
              onClick={() => navigate('/')}
              style={{
                background: 'none',
                border: 'none',
                cursor: 'pointer',
                color: 'var(--muted, #8892a4)',
                fontSize: 12,
                textDecoration: 'underline',
              }}
            >
              Retour à l'accueil
            </button>
          </div>
        </div>
      </div>
      <Footer />
    </>
  );
}
