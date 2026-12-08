import { authStorage } from './auth.storage';

const API_BASE =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '') ||
  'http://192.168.42.75:3000';

export async function activerQrPhysique(payload: {
  qrCode?: string;
  produitId?: string;
  numeroSerie: string;
  photoUri: string;
  photoName?: string;
  photoType?: string;
}): Promise<Record<string, unknown>> {
  const token = await authStorage.getAccessToken();
  const form = new FormData();
  if (payload.qrCode) form.append('qr_code', payload.qrCode);
  if (payload.produitId) form.append('produit_id', payload.produitId);
  form.append('numero_serie', payload.numeroSerie);
  form.append('photo', {
    uri: payload.photoUri,
    name: payload.photoName || 'activation-qr.jpg',
    type: payload.photoType || 'image/jpeg',
  } as never);

  const response = await fetch(`${API_BASE}/api/v1/qr-codes/activate`, {
    method: 'POST',
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      'x-channel': 'MOBILE',
    },
    body: form,
  });

  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = Array.isArray(body.message)
      ? body.message.join(', ')
      : body.message;
    throw new Error(message || 'Échec de l’activation du QR code.');
  }
  return body.data ?? body;
}
