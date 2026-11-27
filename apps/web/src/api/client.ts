import { getAccessToken, supabase } from "../lib/supabase";

const BASE = "/api";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = res.statusText;
    try {
      const body = await res.json();
      message = body?.error ? JSON.stringify(body.error) : message;
    } catch {
      /* ignore parse errors */
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/** Every request carries the user's login token. An expired login sends the user back to the login page. */
async function request<T>(path: string, method: string, body?: unknown): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && supabase) {
    await supabase.auth.signOut({ scope: "local" });
  }
  return handle<T>(res);
}

export const apiGet = <T>(path: string) => request<T>(path, "GET");
export const apiPost = <T>(path: string, body?: unknown) => request<T>(path, "POST", body);
export const apiPatch = <T>(path: string, body?: unknown) => request<T>(path, "PATCH", body);
export const apiPut = <T>(path: string, body?: unknown) => request<T>(path, "PUT", body);
export const apiDelete = <T>(path: string) => request<T>(path, "DELETE");
