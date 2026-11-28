import { useMemo, useState } from 'react';

type FluxKind = 'commandes' | 'ventes';

interface FluxImportRecord {
  id: string;
  nom_fichier: string;
  date_import: string;
  lignes: number;
  colonnes: string[];
  apercu: Record<string, string>[];
}

const CONFIG: Record<FluxKind, {
  titre: string;
  description: string;
  colonnes: string[];
  exemple: string[][];
}> = {
  commandes: {
    titre: 'Commandes',
    description:
      'Importez et exportez les commandes fournisseurs ou partenaires. Les colonnes attendues couvrent la référence, le client, le produit, la quantité, la date et le statut.',
    colonnes: ['reference', 'client', 'numero_serie', 'quantite', 'date_commande', 'statut'],
    exemple: [
      ['CMD-2026-001', 'Entreprise Foyer Plus', 'PHS-2026-PHAOS-000001', '10', '2026-11-20', 'validee'],
      ['CMD-2026-002', 'Coopérative Nord', 'PHS-2026-PHAOS-000002', '5', '2026-11-21', 'en_attente'],
    ],
  },
  ventes: {
    titre: 'Ventes',
    description:
      'Importez et exportez les ventes réalisées. Chaque ligne relie un produit identifié par son numéro de série à un point de vente et à un montant.',
    colonnes: ['reference_vente', 'point_de_vente', 'numero_serie', 'montant', 'date_vente', 'mode_paiement'],
    exemple: [
      ['VTE-2026-001', 'Boutique Antananarivo', 'PHS-2026-PHAOS-000003', '450000', '2026-11-22', 'espèces'],
      ['VTE-2026-002', 'Marché Toamasina', 'PHS-2026-PHAOS-000004', '380000', '2026-11-23', 'mobile_money'],
    ],
  },
};

function detecterSeparateur(ligne: string): string {
  const candidats = [';', ',', '\t'];
  return candidats
    .map((separateur) => ({ separateur, nombre: ligne.split(separateur).length }))
    .sort((a, b) => b.nombre - a.nombre)[0]?.separateur ?? ';';
}

function parserCsv(contenu: string): { colonnes: string[]; lignes: Record<string, string>[] } {
  const lignes = contenu
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((ligne) => ligne.trim().length > 0);
  if (lignes.length === 0) return { colonnes: [], lignes: [] };

  const separateur = detecterSeparateur(lignes[0]);
  const decouper = (ligne: string) => {
    const valeurs: string[] = [];
    let courant = '';
    let entreGuillemets = false;
    for (let index = 0; index < ligne.length; index += 1) {
      const caractere = ligne[index];
      if (caractere === '"') {
        if (entreGuillemets && ligne[index + 1] === '"') {
          courant += '"';
          index += 1;
        } else {
          entreGuillemets = !entreGuillemets;
        }
      } else if (caractere === separateur && !entreGuillemets) {
        valeurs.push(courant.trim());
        courant = '';
      } else {
        courant += caractere;
      }
    }
    valeurs.push(courant.trim());
    return valeurs;
  };

  const colonnes = decouper(lignes[0]);
  const donnees = lignes.slice(1).map((ligne) => {
    const valeurs = decouper(ligne);
    return Object.fromEntries(colonnes.map((colonne, index) => [colonne, valeurs[index] ?? '']));
  });
  return { colonnes, lignes: donnees };
}

const STORAGE_KEY = 'phaos_import_export_flux';

function chargerHistorique(): Record<FluxKind, FluxImportRecord[]> {
  try {
    const brut = localStorage.getItem(STORAGE_KEY);
    if (!brut) return { commandes: [], ventes: [] };
    const parse = JSON.parse(brut) as Partial<Record<FluxKind, FluxImportRecord[]>>;
    return { commandes: parse.commandes ?? [], ventes: parse.ventes ?? [] };
  } catch {
    return { commandes: [], ventes: [] };
  }
}

export default function FluxImportTab({ type }: { type: FluxKind }) {
  const config = CONFIG[type];
  const [historique, setHistorique] = useState<Record<FluxKind, FluxImportRecord[]>>(chargerHistorique);
  const [apercu, setApercu] = useState<{ nom: string; colonnes: string[]; lignes: Record<string, string>[] } | null>(null);
  const [erreur, setErreur] = useState('');
  const [message, setMessage] = useState('');

  const imports = historique[type];

  const telechargerModele = () => {
    const contenu = [config.colonnes.join(';'), ...config.exemple.map((ligne) => ligne.join(';'))].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', contenu], { type: 'text/csv;charset=utf-8' }));
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = `modele_${type}.csv`;
    lien.click();
    URL.revokeObjectURL(url);
  };

  const importer = async (fichier: File) => {
    setErreur('');
    setMessage('');
    try {
      const contenu = await fichier.text();
      const resultat = parserCsv(contenu);
      if (resultat.colonnes.length === 0) {
        throw new Error('Le fichier ne contient aucune colonne exploitable.');
      }
      setApercu({ nom: fichier.name, colonnes: resultat.colonnes, lignes: resultat.lignes });

      const enregistrement: FluxImportRecord = {
        id: `${type}-${Date.now()}`,
        nom_fichier: fichier.name,
        date_import: new Date().toISOString(),
        lignes: resultat.lignes.length,
        colonnes: resultat.colonnes,
        apercu: resultat.lignes.slice(0, 5),
      };
      const misAJour = { ...historique, [type]: [enregistrement, ...historique[type]].slice(0, 20) };
      setHistorique(misAJour);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(misAJour));
      setMessage(`${resultat.lignes.length} ligne(s) lue(s) dans « ${fichier.name} ».`);
    } catch (e) {
      setErreur(e instanceof Error ? e.message : 'Impossible de lire le fichier.');
    }
  };

  const exporterApercu = () => {
    if (!apercu) return;
    const contenu = [
      apercu.colonnes.join(';'),
      ...apercu.lignes.map((ligne) => apercu.colonnes.map((colonne) => `"${(ligne[colonne] ?? '').replaceAll('"', '""')}"`).join(';')),
    ].join('\r\n');
    const url = URL.createObjectURL(new Blob(['\uFEFF', contenu], { type: 'text/csv;charset=utf-8' }));
    const lien = document.createElement('a');
    lien.href = url;
    lien.download = `${type}_export.csv`;
    lien.click();
    URL.revokeObjectURL(url);
  };

  const colonnesAffichees = useMemo(
    () => (apercu ? apercu.colonnes.slice(0, 8) : []),
    [apercu],
  );

  return (
    <div className="space-y-5">
      <section className="card" style={{ padding: 20 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2>{config.titre}</h2>
            <p className="sub" style={{ marginTop: 4 }}>{config.description}</p>
          </div>
          <button className="btn" onClick={telechargerModele}>Télécharger le modèle CSV</button>
        </div>
        <label className="mt-4 block" style={{ maxWidth: 420 }}>
          Fichier CSV à importer
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const fichier = e.target.files?.[0];
              if (fichier) void importer(fichier);
              e.currentTarget.value = '';
            }}
          />
        </label>
        {erreur && <p role="alert" className="section-error mt-3">{erreur}</p>}
        {message && <p role="status" className="callout mt-3">{message}</p>}
      </section>

      {apercu && (
        <section className="card" style={{ padding: 20 }}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2>Aperçu · {apercu.nom}</h2>
            <button className="btn" onClick={exporterApercu}>Exporter l’aperçu</button>
          </div>
          <div style={{ overflowX: 'auto', marginTop: 12 }}>
            <table>
              <thead><tr>{colonnesAffichees.map((colonne) => <th key={colonne}>{colonne}</th>)}</tr></thead>
              <tbody>
                {apercu.lignes.slice(0, 50).map((ligne, index) => (
                  <tr key={index}>{colonnesAffichees.map((colonne) => <td key={colonne}>{ligne[colonne] || '—'}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card" style={{ padding: 20 }}>
        <h2>Historique local des imports {config.titre.toLowerCase()}</h2>
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table>
            <thead><tr><th>Fichier</th><th>Lignes</th><th>Colonnes</th><th>Date</th></tr></thead>
            <tbody>
              {imports.map((item) => (
                <tr key={item.id}>
                  <td>{item.nom_fichier}</td>
                  <td>{item.lignes}</td>
                  <td style={{ maxWidth: 320, overflowWrap: 'anywhere' }}>{item.colonnes.join(', ')}</td>
                  <td>{new Date(item.date_import).toLocaleString('fr-FR')}</td>
                </tr>
              ))}
              {!imports.length && <tr><td colSpan={4} className="empty-cell">Aucun import {config.titre.toLowerCase()} enregistré.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
