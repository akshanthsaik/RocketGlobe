const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000/api";

/** Admin routes live at the server root, not under the `/api` prefix. */
const API_ORIGIN = new URL(API_BASE_URL).origin;
const ADMIN_TOKEN = import.meta.env.VITE_ADMIN_TOKEN?.trim();

export async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, { method: "GET" });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `API Error ${response.status}: ${errorText || response.statusText}`,
    );
  }
  return (await response.json()) as T;
}

/**
 * Returns the raw Response instead of throwing, because callers branch on
 * 409 and 429 as meaningful outcomes.
 */
export function adminFetch(path: string, init?: RequestInit) {
  const auth: HeadersInit = ADMIN_TOKEN ? { "X-Admin-Token": ADMIN_TOKEN } : {};
  return fetch(`${API_ORIGIN}${path}`, {
    ...init,
    headers: { ...auth, ...init?.headers },
  });
}
