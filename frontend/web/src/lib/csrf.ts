'use client';

export async function api(path: string, init: RequestInit = {}) {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new Error(
      response.status === 401
        ? 'Please sign in again.'
        : response.status === 403
          ? 'Access is not approved.'
          : 'Request failed. Please try again.',
    );
  }
  return response.json();
}

export async function csrf() {
  return (await api('/sessions/csrf')).csrfToken as string;
}
