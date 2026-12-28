'use client';

export class IdentityRequestError extends Error {
  constructor(readonly status: number) {
    super(status === 401 ? 'Please sign in again.' : status === 403 ? 'Access is not approved.' : 'Request failed. Please try again.');
  }
}

export async function api(path: string, init: RequestInit = {}) {
  const response = await fetch(`/api/v1${path}`, {
    ...init,
    // The account guard rejects a bearer credential mixed with a session cookie.
    credentials: init.credentials === 'omit' ? 'omit' : 'same-origin',
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new IdentityRequestError(response.status);
  }
  return response.json();
}

export async function csrf() {
  return (await api('/sessions/csrf')).csrfToken as string;
}
