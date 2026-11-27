import React, { useMemo } from 'react';

interface CoordonneesGps {
  latitude?: number | null;
  longitude?: number | null;
  libelle?: string;
}

interface CarteComparaisonGpsProps {
  positionCapture: CoordonneesGps;
  positionEntrepot: CoordonneesGps;
}

function calculerDistanceMetres(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export const CarteComparaisonGps: React.FC<CarteComparaisonGpsProps> = ({
  positionCapture,
  positionEntrepot,
}) => {
  const coordsValides =
    typeof positionCapture.latitude === 'number' &&
    typeof positionCapture.longitude === 'number' &&
    typeof positionEntrepot.latitude === 'number' &&
    typeof positionEntrepot.longitude === 'number';

  const distanceMetres = useMemo(() => {
    if (!coordsValides) return null;
    return calculerDistanceMetres(
      positionCapture.latitude!,
      positionCapture.longitude!,
      positionEntrepot.latitude!,
      positionEntrepot.longitude!,
    );
  }, [coordsValides, positionCapture, positionEntrepot]);

  const osmEmbedUrl = useMemo(() => {
    if (!coordsValides) return null;
    const latC = positionCapture.latitude!;
    const lonC = positionCapture.longitude!;
    const latE = positionEntrepot.latitude!;
    const lonE = positionEntrepot.longitude!;

    const minLat = Math.min(latC, latE) - 0.01;
    const maxLat = Math.max(latC, latE) + 0.01;
    const minLon = Math.min(lonC, lonE) - 0.01;
    const maxLon = Math.max(lonC, lonE) + 0.01;

    return `https://www.openstreetmap.org/export/embed.html?bbox=${minLon}%2C${minLat}%2C${maxLon}%2C${maxLat}&layer=mapnik&marker=${latE}%2C${lonE}`;
  }, [coordsValides, positionCapture, positionEntrepot]);

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-gray-900">
          Comparaison Géolocalisation (Capture vs Entrepôt)
        </h3>
        {distanceMetres !== null && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              distanceMetres > 1000
                ? 'bg-red-100 text-red-800'
                : distanceMetres > 200
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            Écart : {distanceMetres} m
          </span>
        )}
      </div>

      {/* Coordonnées comparées */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg border border-red-200 bg-red-50/50 p-3">
          <p className="font-bold text-red-900">Position GPS de capture</p>
          <p className="mt-1 font-mono text-gray-800">
            {typeof positionCapture.latitude === 'number' &&
            typeof positionCapture.longitude === 'number'
              ? `${positionCapture.latitude.toFixed(6)}, ${positionCapture.longitude.toFixed(6)}`
              : 'Coordonnées indisponibles'}
          </p>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
          <p className="font-bold text-emerald-900">
            Entrepôt théorique ({positionEntrepot.libelle || 'Site de référence'})
          </p>
          <p className="mt-1 font-mono text-gray-800">
            {typeof positionEntrepot.latitude === 'number' &&
            typeof positionEntrepot.longitude === 'number'
              ? `${positionEntrepot.latitude.toFixed(6)}, ${positionEntrepot.longitude.toFixed(6)}`
              : 'Coordonnées indisponibles'}
          </p>
        </div>
      </div>

      {/* Carte OpenStreetMap */}
      {osmEmbedUrl ? (
        <div className="h-64 w-full overflow-hidden rounded-lg border border-gray-200">
          <iframe
            title="Carte de comparaison GPS"
            src={osmEmbedUrl}
            className="h-full w-full border-0"
            loading="lazy"
          />
        </div>
      ) : (
        <div className="flex h-48 items-center justify-center rounded-lg border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
          Coordonnées GPS insuffisantes pour afficher la carte comparative.
        </div>
      )}
    </div>
  );
};