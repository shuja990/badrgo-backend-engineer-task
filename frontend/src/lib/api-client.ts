/**
 * The single place this app talks to the API.
 *
 * Centralising it means the base URL, the error shape and the JSON handling are
 * defined once. Components never call `fetch` directly, so they cannot each
 * invent their own way of reporting a failure.
 */

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000';

/**
 * A failure returned by the API, carrying the backend's machine-readable
 * `code`. The UI branches on `code` — never on the message text, which is
 * written for humans and may be reworded at any time.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: string[],
  ) {
    super(message);
    this.name = 'ApiError';
  }

  /** True when the API is unreachable rather than reporting a problem. */
  get isNetworkError(): boolean {
    return this.status === 0;
  }
}

interface ApiErrorBody {
  statusCode?: number;
  code?: string;
  message?: string;
  details?: string[];
}

async function request<TResponse>(path: string, init?: RequestInit): Promise<TResponse> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
      cache: 'no-store',
    });
  } catch {
    // fetch only rejects when the request never reached the server, so this is
    // always a connectivity problem — worth saying plainly rather than showing
    // a generic "something went wrong".
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      `Cannot reach the API at ${API_BASE_URL}. Check that the backend is running.`,
    );
  }

  if (response.status === 204) {
    return undefined as TResponse;
  }

  const body = (await response.json().catch(() => null)) as ApiErrorBody | TResponse | null;

  if (!response.ok) {
    const errorBody = (body ?? {}) as ApiErrorBody;
    throw new ApiError(
      response.status,
      errorBody.code ?? 'UNKNOWN_ERROR',
      errorBody.message ?? `Request failed with status ${response.status}`,
      errorBody.details,
    );
  }

  return body as TResponse;
}

/** Serialises defined query parameters, skipping empty ones. */
export function buildQueryString(params: Record<string, string | number | undefined>): string {
  const searchParams = new URLSearchParams();

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') {
      searchParams.set(key, String(value));
    }
  }

  const queryString = searchParams.toString();
  return queryString ? `?${queryString}` : '';
}

export const apiClient = {
  get: <TResponse>(path: string) => request<TResponse>(path),
  post: <TResponse>(path: string, body: unknown) =>
    request<TResponse>(path, { method: 'POST', body: JSON.stringify(body) }),
};

export { API_BASE_URL };
