import { authenticatedFetch, readApiError } from './api-client';
import { nettoyerPayload, type UpdateUserPayload, type UtilisateurDto } from './users.service';

const API_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

const headers: HeadersInit = {
  'Content-Type': 'application/json',
  'x-channel': 'WEB',
};

export async function getRevendeurs(): Promise<UtilisateurDto[]> {
  const response = await authenticatedFetch(`${API_BASE}/api/v1/revendeurs`, {
    method: 'GET',
    headers,
  });
  if (!response.ok) throw await readApiError(response);
  const body = (await response.json()) as { data: UtilisateurDto[] };
  return body.data;
}

export async function updateRevendeur(
  id: string,
  payload: UpdateUserPayload,
): Promise<UtilisateurDto> {
  const response = await authenticatedFetch(
    `${API_BASE}/api/v1/revendeurs/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      headers,
      body: JSON.stringify(nettoyerPayload(payload as unknown as Record<string, unknown>)),
    },
  );
  if (!response.ok) throw await readApiError(response);
  const body = (await response.json()) as { data: UtilisateurDto };
  return body.data;
}
