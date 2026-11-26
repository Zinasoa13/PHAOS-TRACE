import { useState } from "react";

interface MotDePasseModalProps {
  isOpen: boolean;
  motDePasse: string;
  nomUtilisateur: string;
  onClose: () => void;
}

/**
 * Modale affichant le mot de passe temporaire généré lors de la création d'un compte.
 * Le mot de passe est affiché une seule fois et peut être copié en un clic.
 */
export default function MotDePasseModal({
  isOpen,
  motDePasse,
  nomUtilisateur,
  onClose,
}: MotDePasseModalProps) {
  const [copie, setCopie] = useState(false);

  if (!isOpen) return null;

  const handleCopier = async () => {
    try {
      await navigator.clipboard.writeText(motDePasse);
      setCopie(true);
      setTimeout(() => setCopie(false), 3000);
    } catch {
      // Fallback pour les navigateurs sans API clipboard
      const el = document.createElement("textarea");
      el.value = motDePasse;
      document.body.appendChild(el);
      el.select();
      document.execCommand("copy");
      document.body.removeChild(el);
      setCopie(true);
      setTimeout(() => setCopie(false), 3000);
    }
  };

  return (
    <div
      className="modal-bg"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(0,0,0,0.55)",
        zIndex: 1000,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div
        className="modal"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--surface, #1e2235)",
          borderRadius: 12,
          padding: "32px 28px 24px",
          minWidth: 360,
          maxWidth: 480,
          boxShadow: "0 8px 40px rgba(0,0,0,0.4)",
        }}
      >
        {/* En-tête */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
          <span style={{ fontSize: 28 }}>🔑</span>
          <div>
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "var(--accent, #60a5fa)" }}>
              Compte créé avec succès
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: "var(--muted, #8892a4)" }}>
              {nomUtilisateur}
            </p>
          </div>
        </div>

        {/* Avertissement */}
        <div
          style={{
            background: "rgba(234,179,8,0.1)",
            border: "1px solid rgba(234,179,8,0.35)",
            borderRadius: 8,
            padding: "10px 14px",
            marginBottom: 20,
            fontSize: 13,
            color: "#fbbf24",
            display: "flex",
            gap: 8,
            alignItems: "flex-start",
          }}
        >
          <span>⚠️</span>
          <span>
            Ce mot de passe temporaire ne sera <strong>plus affiché</strong> après
            fermeture de cette fenêtre. Copiez-le et transmettez-le à l'utilisateur.
          </span>
        </div>

        {/* Mot de passe */}
        <div style={{ marginBottom: 20 }}>
          <label
            style={{ fontSize: 11, fontWeight: 700, color: "var(--muted, #8892a4)", letterSpacing: 1, display: "block", marginBottom: 8 }}
          >
            MOT DE PASSE TEMPORAIRE
          </label>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              background: "var(--bg, #131622)",
              border: "1px solid var(--border, #2a2f47)",
              borderRadius: 8,
              padding: "12px 14px",
            }}
          >
            <code
              style={{
                flex: 1,
                fontFamily: "'Courier New', Courier, monospace",
                fontSize: 18,
                fontWeight: 700,
                color: "var(--fg, #e2e8f0)",
                letterSpacing: 2,
                wordBreak: "break-all",
              }}
            >
              {motDePasse}
            </code>
            <button
              onClick={handleCopier}
              title="Copier le mot de passe"
              style={{
                background: copie ? "rgba(34,197,94,0.15)" : "rgba(96,165,250,0.12)",
                border: `1px solid ${copie ? "rgba(34,197,94,0.4)" : "rgba(96,165,250,0.3)"}`,
                borderRadius: 6,
                padding: "7px 12px",
                cursor: "pointer",
                color: copie ? "#4ade80" : "#60a5fa",
                fontSize: 13,
                fontWeight: 600,
                transition: "all 0.2s",
                whiteSpace: "nowrap",
              }}
            >
              {copie ? "✓ Copié !" : "📋 Copier"}
            </button>
          </div>
        </div>

        {/* Fermer */}
        <div style={{ display: "flex", justifyContent: "flex-end" }}>
          <button
            onClick={onClose}
            style={{
              background: "var(--accent, #3b82f6)",
              border: "none",
              borderRadius: 7,
              padding: "9px 22px",
              color: "#fff",
              fontWeight: 600,
              fontSize: 14,
              cursor: "pointer",
            }}
          >
            Fermer et continuer
          </button>
        </div>
      </div>
    </div>
  );
}
