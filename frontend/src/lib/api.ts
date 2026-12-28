const ENV_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
// When accessed over LAN or an HTTPS tunnel (phone testing), route `/api` through the Vite proxy
const API_BASE =
  typeof window !== 'undefined' &&
  window.location.hostname !== 'localhost' &&
  window.location.hostname !== '127.0.0.1' &&
  !ENV_API_BASE.startsWith('https://')
    ? ''
    : ENV_API_BASE || 'http://localhost:8000';
const PROFILE_STORAGE_KEY = 'doit_user_profile_v1';

function getStoredProfile(): { id: string; name: string } | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { id?: string; name?: string };
    if (parsed.id && parsed.name) return { id: parsed.id, name: parsed.name };
  } catch {
    // ignore
  }
  return null;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const profile = getStoredProfile();
  if (profile) {
    headers.set('X-User-Id', profile.id);
    headers.set('X-User-Name', encodeURIComponent(profile.name));
  }

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) detail = errBody.detail;
    } catch {
      // ignore non-json error body
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function apiFetchBlob(path: string, init: RequestInit = {}): Promise<Blob> {
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  const profile = getStoredProfile();
  if (profile) {
    headers.set('X-User-Id', profile.id);
    headers.set('X-User-Name', encodeURIComponent(profile.name));
  }
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  return res.blob();
}
