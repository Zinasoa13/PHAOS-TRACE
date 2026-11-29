import React, { useState } from 'react';
import {
  Camera,
  FileText,
  Maximize2,
  X,
  ExternalLink,
  ImageIcon,
} from 'lucide-react';
import type { TransfertItem } from '../../services/transfers.service';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

interface TransferEvidenceCompareProps {
  transfert: TransfertItem;
}

export const TransferEvidenceCompare: React.FC<TransferEvidenceCompareProps> = ({
  transfert,
}) => {
  const [photoAgrandie, setPhotoAgrandie] = useState<{
    url: string;
    titre: string;
    contexte: string;
  } | null>(null);

  // Normalisation des URLs photos
  const normaliserUrl = (url: string) => {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    const path = url.startsWith('/') ? url : `/${url}`;
    return `${API_BASE}${path}`;
  };

  const photosChargement = transfert.photos_chargement || [];
  const photosDechargement = transfert.photos_dechargement || [];
  const photoBon = transfert.photo_bon_enlevement;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Camera size={16} className="text-slate-600" />
            <h3 className="text-sm font-bold text-slate-800">
              Contrôle visuel comparatif des pièces de preuve
            </h3>
          </div>
          <span className="text-xs text-slate-500">
            Cliquez sur un cliché pour l'agrandir en haute résolution
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
          {/* ── COLONNE EXPÉDITION (DÉPART) ── */}
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Preuves d’expédition ({photosChargement.length + (photoBon ? 1 : 0)})
                </h4>
              </div>
              <span className="text-xs text-blue-700 bg-blue-50 px-2 py-0.5 rounded-full font-medium">
                Départ
              </span>
            </div>

            {/* Photos du chargement */}
            <div>
              <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                <Camera size={13} className="text-slate-400" />
                Photos du chargement ({photosChargement.length})
              </p>

              {photosChargement.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                  <ImageIcon size={24} className="mx-auto mb-1 text-slate-300" />
                  Aucune photo de chargement enregistrée
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {photosChargement.map((url, idx) => {
                    const fullUrl = normaliserUrl(url);
                    return (
                      <div
                        key={idx}
                        onClick={() =>
                          setPhotoAgrandie({
                            url: fullUrl,
                            titre: `Chargement #${idx + 1}`,
                            contexte: `Expédition depuis ${transfert.entrepotSource?.nom || 'l’entrepôt source'}`,
                          })
                        }
                        className="group relative aspect-4/3 cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-100 hover:border-blue-400 transition"
                      >
                        <img
                          src={fullUrl}
                          alt={`Chargement ${idx + 1}`}
                          className="h-full w-full object-cover group-hover:scale-105 transition duration-200"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 flex items-center justify-center transition">
                          <Maximize2
                            size={16}
                            className="text-white opacity-0 group-hover:opacity-100 transition"
                          />
                        </div>
                        <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[10px] text-white">
                          #{idx + 1}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Bon d'enlèvement */}
            <div className="pt-2 border-t border-slate-100">
              <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                <FileText size={13} className="text-slate-400" />
                Bon d'enlèvement signé
              </p>

              {photoBon ? (
                <div
                  onClick={() =>
                    setPhotoAgrandie({
                      url: normaliserUrl(photoBon),
                      titre: "Bon d'enlèvement",
                      contexte: `Document signé de l'entrepôt expéditeur`,
                    })
                  }
                  className="group relative aspect-16/9 max-w-xs cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-100 hover:border-blue-400 transition"
                >
                  <img
                    src={normaliserUrl(photoBon)}
                    alt="Bon d'enlèvement"
                    className="h-full w-full object-cover group-hover:scale-105 transition duration-200"
                  />
                  <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 flex items-center justify-center transition">
                    <Maximize2
                      size={18}
                      className="text-white opacity-0 group-hover:opacity-100 transition"
                    />
                  </div>
                  <span className="absolute bottom-1.5 left-1.5 rounded bg-blue-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                    Bon d’enlèvement
                  </span>
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic">
                  Aucun bon d'enlèvement papier téléversé
                </p>
              )}
            </div>
          </div>

          {/* ── COLONNE RÉCEPTION (ARRIVÉE) ── */}
          <div className="p-5 space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                  Preuves de déchargement ({photosDechargement.length})
                </h4>
              </div>
              <span className="text-xs text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full font-medium">
                Arrivée
              </span>
            </div>

            <div>
              <p className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                <Camera size={13} className="text-slate-400" />
                Photos du déchargement à l’arrivée ({photosDechargement.length})
              </p>

              {photosDechargement.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
                  <ImageIcon size={24} className="mx-auto mb-1 text-slate-300" />
                  Aucune photo de déchargement fournie
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {photosDechargement.map((url, idx) => {
                    const fullUrl = normaliserUrl(url);
                    return (
                      <div
                        key={idx}
                        onClick={() =>
                          setPhotoAgrandie({
                            url: fullUrl,
                            titre: `Déchargement #${idx + 1}`,
                            contexte: `Réception à ${transfert.entrepotDestination?.nom || 'l’entrepôt cible'}`,
                          })
                        }
                        className="group relative aspect-4/3 cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-100 hover:border-emerald-400 transition"
                      >
                        <img
                          src={fullUrl}
                          alt={`Déchargement ${idx + 1}`}
                          className="h-full w-full object-cover group-hover:scale-105 transition duration-200"
                          onError={(e) => {
                            (e.target as HTMLElement).style.display = 'none';
                          }}
                        />
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 flex items-center justify-center transition">
                          <Maximize2
                            size={16}
                            className="text-white opacity-0 group-hover:opacity-100 transition"
                          />
                        </div>
                        <span className="absolute bottom-1 right-1 rounded bg-black/60 px-1 text-[10px] text-white">
                          #{idx + 1}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-2 border-t border-slate-100 text-xs text-slate-500">
              <p>
                💡 <strong className="text-slate-700">Contrôle visuel :</strong> Comparez l'intégrité des emballages, le cerclage des palettes et la cohérence visuelle entre les photos du départ et les photos prises lors du déchargement.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* ── Modale de zoom d'une photo en plein écran ── */}
      {photoAgrandie && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4"
          onClick={() => setPhotoAgrandie(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-xl bg-slate-900 border border-slate-700 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950 px-4 py-2.5 text-white">
              <div>
                <h4 className="text-sm font-bold">{photoAgrandie.titre}</h4>
                <p className="text-xs text-slate-400">{photoAgrandie.contexte}</p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={photoAgrandie.url}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                  title="Ouvrir dans un nouvel onglet"
                >
                  <ExternalLink size={16} />
                </a>
                <button
                  type="button"
                  onClick={() => setPhotoAgrandie(null)}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white transition"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex max-h-[75vh] items-center justify-center bg-black/40 p-2">
              <img
                src={photoAgrandie.url}
                alt={photoAgrandie.titre}
                className="max-h-[70vh] w-auto max-w-full rounded object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
