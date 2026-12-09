import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import {
  createUser,
  listRoles,
  type CreateUserPayload,
  type AgentType,
} from "../services/users.service";
import { listOrganizations, type OrganisationDto } from "../services/entreprises.service";
import MotDePasseModal from "../components/modals/MotDePasseModal";
import WorkspaceLayout from "../components/layout/WorkspaceLayout";
import ProjetsInstitutionSelector from "../components/institutions/ProjetsInstitutionSelector";

type RoleOption = { id: string; name: string };

const ROLES_LABEL: Record<string, string> = {
  SUPERADMIN: "Superadmin",
  RESPONSABLE_ENTREPRISE: "Responsable d'entreprise",
  RESPONSABLE_STOCK: "Responsable de stock",
  AGENT_TERRAIN: "Agent terrain simple",
  MINISTERE: "Ministère",
  BAILLEUR: "Bailleur de fonds",
  REVENDEUR: "Revendeur",
};

const AGENT_TYPES: { value: AgentType; label: string }[] = [
  { value: "INTERNE", label: "Interne (PHAOS)" },
  { value: "DISTRIBUTEUR", label: "Distributeur" },
];

const TYPE_CLIENT_OPTIONS = [
  { value: "client", label: "Client" },
  { value: "fournisseur", label: "Fournisseur" },
  { value: "prospect", label: "Prospect" },
];

export default function CreateUserPage() {
  const navigate = useNavigate();

  // ── Formulaire principal ──
  const [form, setForm] = useState<CreateUserPayload>({
    username: "",
    email: "",
    firstName: "",
    lastName: "",
    roleId: "",
    phoneNumber: "",
    telephone: "",
    code_pin: "",
    subRole: "",
    organizationId: "",
    projet_ids: [],
    agentType: undefined,
    nomTiers: "",
    dolibarrTiersId: "",
    typeClient: "client",
    adresse: "",
    codePostal: "",
    ville: "",
    emailTiers: "",
    phoneTiers: "",
  });

  // ── UI state ──
  const [roles, setRoles] = useState<RoleOption[]>([]);
  const [organizations, setOrganizations] = useState<OrganisationDto[]>([]);
  const [showDolibarr, setShowDolibarr] = useState(false);
  const [loading, setLoading] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  // ── Modale mot de passe / identifiants ──
  const [modalOuverte, setModalOuverte] = useState(false);
  const [motDePasseGenere, setMotDePasseGenere] = useState("");
  const [usernameCreated, setUsernameCreated] = useState("");
  const [telephoneCreated, setTelephoneCreated] = useState<string | undefined>(undefined);
  const [codePinCreated, setCodePinCreated] = useState<string | undefined>(undefined);

  // Charger les rôles au montage
  useEffect(() => {
    listRoles().then(setRoles).catch(() => setRoles([]));
    listOrganizations().then(result => setOrganizations(result.data)).catch(() => setOrganizations([]));
  }, []);

  const roleName = roles.find(r => r.id === form.roleId)?.name ?? "";
  const orgObligatoire = ["RESPONSABLE_ENTREPRISE", "RESPONSABLE_STOCK", "MINISTERE", "BAILLEUR"].includes(roleName);
  const estInstitution = roleName === "MINISTERE" || roleName === "BAILLEUR";
  const typeOrganisationAttendu =
    roleName === "RESPONSABLE_ENTREPRISE" ? "ENTREPRISE"
      : roleName === "RESPONSABLE_STOCK" ? "PHAOS"
        : roleName === "MINISTERE" ? "MINISTERE"
          : roleName === "BAILLEUR" ? "BAILLEUR"
            : undefined;
  const organisationsDisponibles = typeOrganisationAttendu
    ? organizations.filter((o) => o.type === typeOrganisationAttendu)
    : organizations;
  const entrepriseChoisie = organizations.find(o => o.id === form.organizationId);

  // Pré-remplit les projets déjà portés par l'organisation sélectionnée afin
  // de ne pas les détacher involontairement à la création du compte.
  useEffect(() => {
    if (!estInstitution) return;
    const organisation = organizations.find((o) => o.id === form.organizationId);
    setForm((prev) => ({
      ...prev,
      projet_ids: organisation?.projet_ids ?? [],
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estInstitution, form.organizationId, organizations]);

  const updateForm = (key: keyof CreateUserPayload, value: string | undefined) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErreur(null);
    setLoading(true);

    if (orgObligatoire && !form.organizationId) {
      setErreur(
        roleName === "RESPONSABLE_ENTREPRISE"
          ? "Un responsable d'entreprise doit obligatoirement être rattaché à une entreprise."
          : `Le rôle ${roleName} nécessite un rattachement à une organisation.`,
      );
      setLoading(false);
      return;
    }

    const estFieldAgent = roleName === "AGENT_TERRAIN";
    const telephoneSaisi = (form.telephone || form.phoneNumber || "").trim();
    const codePinSaisi = (form.code_pin || "").trim();

    if (estFieldAgent && !telephoneSaisi) {
      setErreur("Le numéro de téléphone est obligatoire pour un Agent terrain simple.");
      setLoading(false);
      return;
    }
    if (estFieldAgent && !/^\d{4,8}$/.test(codePinSaisi)) {
      setErreur("Le code PIN doit contenir entre 4 et 8 chiffres.");
      setLoading(false);
      return;
    }

    // Les champs vides (« ») sont supprimés avant l'envoi à l'API.
    const payload: CreateUserPayload = {
      ...form,
      telephone: telephoneSaisi || undefined,
      phoneNumber: telephoneSaisi || undefined,
      code_pin: estFieldAgent ? codePinSaisi : undefined,
      agentType: estFieldAgent ? (form.agentType || "INTERNE") : form.agentType,
      dolibarrTiersId: estFieldAgent ? undefined : form.dolibarrTiersId,
      nomTiers: !estFieldAgent && showDolibarr ? form.nomTiers : undefined,
      typeClient: !estFieldAgent && showDolibarr ? form.typeClient : undefined,
      adresse: !estFieldAgent && showDolibarr ? form.adresse : undefined,
      codePostal: !estFieldAgent && showDolibarr ? form.codePostal : undefined,
      ville: !estFieldAgent && showDolibarr ? form.ville : undefined,
      emailTiers: !estFieldAgent && showDolibarr ? form.emailTiers : undefined,
      phoneTiers: !estFieldAgent && showDolibarr ? form.phoneTiers : undefined,
    };

    try {
      const res = await createUser(payload);
      setMotDePasseGenere(res.data.mot_de_passe_temporaire);
      setUsernameCreated(res.data.utilisateur.username);
      setTelephoneCreated(estFieldAgent ? telephoneSaisi : undefined);
      setCodePinCreated(estFieldAgent ? codePinSaisi : undefined);
      setModalOuverte(true);

      // Réinitialiser le formulaire
      setForm({
        username: "", email: "", firstName: "", lastName: "",
        roleId: "", phoneNumber: "", telephone: "", code_pin: "", subRole: "", organizationId: "",
        projet_ids: [],
        agentType: undefined, nomTiers: "", dolibarrTiersId: "", typeClient: "client",
        adresse: "", codePostal: "", ville: "", emailTiers: "", phoneTiers: "",
      });
      setShowDolibarr(false);
      // Recharge les organisations pour pré-remplir les projets à jour lors
      // d'une création ultérieure pour la même institution.
      void listOrganizations()
        .then((result) => setOrganizations(result.data))
        .catch(() => undefined);
    } catch (err: unknown) {
      // ApiError contient le message exact renvoyé par l'API (body.message).
      setErreur(err instanceof Error ? err.message : "Une erreur inattendue s'est produite.");
    } finally {
      setLoading(false);
    }
  };

  const fieldStyle: React.CSSProperties = {
    width: "100%",
    padding: "9px 12px",
    borderRadius: 7,
    border: "1px solid var(--line)",
    background: "var(--card-bg)",
    color: "var(--ink)",
    fontSize: 14,
    boxSizing: "border-box",
  };

  const labelStyle: React.CSSProperties = {
    display: "block",
    fontSize: 12,
    fontWeight: 600,
    color: "var(--muted)",
    marginBottom: 5,
  };

  const sectionTitle: React.CSSProperties = {
    fontSize: 11,
    fontWeight: 700,
    color: "var(--muted)",
    letterSpacing: 1,
    textTransform: "uppercase",
    marginBottom: 14,
    marginTop: 24,
  };

  return (
    <WorkspaceLayout tag="· COOKTRACE — Création utilisateur">
    <div className="create-user-page">
      {/* En-tête */}
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 28 }}>
        <button
          onClick={() => navigate('/admin/users')}
          style={{
            background: "none",
            border: "1px solid var(--line)",
            borderRadius: 7,
            padding: "6px 12px",
            cursor: "pointer",
            color: "var(--muted)",
            fontSize: 13,
          }}
        >
          ← Retour
        </button>
        <div>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Créer un utilisateur</h1>
          <p style={{ margin: 0, fontSize: 13, color: "var(--muted)" }}>
            Un mot de passe temporaire sera généré automatiquement.
          </p>
        </div>
      </div>

      {/* Message d'erreur global */}
      {erreur && (
        <div
          style={{
            background: "rgba(239,68,68,0.1)",
            border: "1px solid rgba(239,68,68,0.35)",
            borderRadius: 8,
            padding: "10px 14px",
            marginBottom: 20,
            color: "#f87171",
            fontSize: 13,
          }}
        >
          ⚠️ {erreur}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        {/* ── Informations de base ── */}
        <div style={sectionTitle}>Informations de base</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>Prénom *</label>
            <input
              style={fieldStyle}
              required
              value={form.firstName}
              onChange={(e) => updateForm("firstName", e.target.value)}
              placeholder="ex: Jean"
            />
          </div>
          <div>
            <label style={labelStyle}>Nom *</label>
            <input
              style={fieldStyle}
              required
              value={form.lastName}
              onChange={(e) => updateForm("lastName", e.target.value)}
              placeholder="ex: Dupont"
            />
          </div>
        </div>

        {roleName !== "AGENT_TERRAIN" && (
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>Nom d'utilisateur *</label>
            <input
              style={fieldStyle}
              required
              value={form.username ?? ""}
              onChange={(e) => updateForm("username", e.target.value)}
              placeholder="ex: jean.dupont"
              minLength={3}
            />
          </div>
          <div>
            <label style={labelStyle}>Email *</label>
            <input
              style={fieldStyle}
              type="email"
              required
              value={form.email ?? ""}
              onChange={(e) => updateForm("email", e.target.value)}
              placeholder="ex: jean@example.com"
            />
          </div>
        </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>
              Numéro de téléphone {roleName === "AGENT_TERRAIN" ? "*" : ""}
            </label>
            <input
              style={fieldStyle}
              required={roleName === "AGENT_TERRAIN"}
              value={form.phoneNumber ?? ""}
              onChange={(e) => {
                updateForm("phoneNumber", e.target.value);
                updateForm("telephone", e.target.value);
              }}
              placeholder="0341234567"
            />
          </div>
          {roleName === "AGENT_TERRAIN" ? (
            <div>
              <label style={labelStyle}>Code PIN (4 à 8 chiffres) *</label>
              <input
                style={fieldStyle}
                type="password"
                inputMode="numeric"
                pattern="\d{4,8}"
                required
                value={form.code_pin ?? ""}
                onChange={(e) => updateForm("code_pin", e.target.value)}
                placeholder="ex: 2584"
                maxLength={8}
              />
            </div>
          ) : (
            <div>
              <label style={labelStyle}>Sous-rôle / Spécialité</label>
              <input
                style={fieldStyle}
                value={form.subRole ?? ""}
                onChange={(e) => updateForm("subRole", e.target.value)}
                placeholder="ex: Comptabilité"
              />
            </div>
          )}
        </div>

        {/* ── Rôle & organisation ── */}
        <div style={sectionTitle}>Rôle & organisation</div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Rôle *</label>
          <select
            style={fieldStyle}
            required
            value={form.roleId}
            onChange={(e) => updateForm("roleId", e.target.value)}
          >
            <option value="">— Sélectionner un rôle —</option>
            {roles
              .filter((r) => r.name !== "MINISTERE" && r.name !== "BAILLEUR" && r.name !== "REVENDEUR")
              .map((r) => (
              <option key={r.id} value={r.id}>
                {ROLES_LABEL[r.name] ?? r.name}
              </option>
            ))}
          </select>
        </div>

        {roleName === "RESPONSABLE_ENTREPRISE" && (
          <div style={{ marginBottom: 14, fontSize: 13, color: "var(--muted)" }}>
            Le responsable d'entreprise doit être rattaché à une entreprise existante.
            Pour créer l'entreprise et son responsable en une seule action, utilisez la section « Entreprises ».
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
          <div>
            <label style={labelStyle}>
              ID Organisation {orgObligatoire
                ? "*"
                : roleName === "AGENT_TERRAIN"
                  ? "(facultatif — « Aucune » autorisée)"
                  : "(optionnel)"}
            </label>
            <select
              style={fieldStyle}
              required={orgObligatoire}
              value={form.organizationId ?? ""}
              onChange={(e) => updateForm("organizationId", e.target.value)}
            >
              <option value="">— Aucune —</option>
              {organisationsDisponibles.map((o) => (
                <option key={o.id} value={o.id}>{o.name} — {o.id}</option>
              ))}
            </select>
            {roleName === "AGENT_TERRAIN" && (
              <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>
                Facultatif pour un agent terrain, y compris de type DISTRIBUTEUR.
              </div>
            )}
            {entrepriseChoisie && (
              <div style={{ marginTop: 6, fontSize: 12, color: "var(--muted)" }}>
                Nom entreprise repris : {entrepriseChoisie.name}
              </div>
            )}
          </div>
          {roleName === "AGENT_TERRAIN" && (
            <div>
              <label style={labelStyle}>Type d'agent terrain *</label>
              <select
                style={fieldStyle}
                required
                value={form.agentType ?? ""}
                onChange={(e) => updateForm("agentType", e.target.value as AgentType | "")}
              >
                <option value="">— Sélectionner —</option>
                {AGENT_TYPES.map((a) => (
                  <option key={a.value} value={a.value}>
                    {a.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* ── Projets & régions (comptes institutionnels) ── */}
        {estInstitution && (
          <div style={{ marginBottom: 20 }}>
            <ProjetsInstitutionSelector
              institution={roleName === "MINISTERE" ? "MINISTERE" : "BAILLEUR"}
              selection={form.projet_ids ?? []}
              onChange={(projetIds) =>
                setForm((prev) => ({ ...prev, projet_ids: projetIds }))
              }
            />
          </div>
        )}

        {/* ── Synchronisation Dolibarr (masquée pour AGENT_TERRAIN) ── */}
        {roleName !== "AGENT_TERRAIN" && (
        <div
          style={{
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: "14px 16px",
            marginBottom: 24,
          }}
        >
          <button
            type="button"
            onClick={() => setShowDolibarr((v) => !v)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--accent, #60a5fa)",
              fontWeight: 600,
              fontSize: 14,
              padding: 0,
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span>{showDolibarr ? "▾" : "▸"}</span>
            Synchronisation Dolibarr (optionnel)
          </button>

          {showDolibarr && (
            <div style={{ marginTop: 16 }}>
              <div style={{ marginBottom: 14 }}>
                <label style={labelStyle}>ID d’un tiers Dolibarr existant (facultatif)</label>
                <input style={fieldStyle} value={form.dolibarrTiersId ?? ""} onChange={(e) => updateForm("dolibarrTiersId", e.target.value)} placeholder="Identifiant du tiers" />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, marginBottom: 14 }}>
                <div>
                  <label style={labelStyle}>Raison sociale (nom du tiers)</label>
                  <input
                    style={fieldStyle}
                    value={form.nomTiers ?? ""}
                    onChange={(e) => updateForm("nomTiers", e.target.value)}
                    placeholder="ex: Entreprise ABC"
                  />
                </div>
                <div>
                  <label style={labelStyle}>Type de tiers</label>
                  <select
                    style={fieldStyle}
                    value={form.typeClient ?? "client"}
                    onChange={(e) => updateForm("typeClient", e.target.value)}
                  >
                    {TYPE_CLIENT_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: 14 }}>
                <label style={labelStyle}>Adresse</label>
                <input
                  style={fieldStyle}
                  value={form.adresse ?? ""}
                  onChange={(e) => updateForm("adresse", e.target.value)}
                  placeholder="ex: 12 rue de la Paix"
                />
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 2fr", gap: 14, marginBottom: 14 }}>
                <div>
                  <label style={labelStyle}>Code postal</label>
                  <input
                    style={fieldStyle}
                    value={form.codePostal ?? ""}
                    onChange={(e) => updateForm("codePostal", e.target.value)}
                    placeholder="ex: 101"
                  />
                </div>
                <div>
                  <label style={labelStyle}>Ville</label>
                  <input
                    style={fieldStyle}
                    value={form.ville ?? ""}
                    onChange={(e) => updateForm("ville", e.target.value)}
                    placeholder="ex: Antananarivo"
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <div>
                  <label style={labelStyle}>Email du tiers</label>
                  <input
                    style={fieldStyle}
                    type="email"
                    value={form.emailTiers ?? ""}
                    onChange={(e) => updateForm("emailTiers", e.target.value)}
                    placeholder="ex: contact@abc.mg"
                  />
                </div>
                <div>
                  <label style={labelStyle}>Téléphone du tiers</label>
                  <input
                    style={fieldStyle}
                    value={form.phoneTiers ?? ""}
                    onChange={(e) => updateForm("phoneTiers", e.target.value)}
                    placeholder="+261 20 22 000 00"
                  />
                </div>
              </div>
            </div>
          )}
        </div>
        )}

        {/* ── Boutons ── */}
        <div style={{ display: "flex", gap: 12, justifyContent: "flex-end" }}>
          <button
            type="button"
            onClick={() => navigate('/admin/users')}
            style={{
              padding: "10px 20px",
              borderRadius: 7,
              border: "1px solid var(--line)",
              background: "none",
              color: "var(--muted)",
              cursor: "pointer",
              fontSize: 14,
            }}
          >
            Annuler
          </button>
          <button
            type="submit"
            disabled={loading}
            style={{
              padding: "10px 24px",
              borderRadius: 7,
              border: "none",
              background: loading ? "rgba(59,130,246,0.5)" : "var(--accent, #3b82f6)",
              color: "#fff",
              fontWeight: 700,
              fontSize: 14,
              cursor: loading ? "not-allowed" : "pointer",
            }}
          >
            {loading ? "Création en cours…" : "Créer le compte"}
          </button>
        </div>
      </form>

      {/* Modale mot de passe / identifiants */}
      <MotDePasseModal
        isOpen={modalOuverte}
        motDePasse={motDePasseGenere}
        nomUtilisateur={usernameCreated}
        telephone={telephoneCreated}
        codePin={codePinCreated}
        onClose={() => setModalOuverte(false)}
      />
    </div>
    </WorkspaceLayout>
  );
}
