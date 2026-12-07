/** Browser-side client for our own JSON API (`{ data }` / `{ error: { code, message, details } }`). */

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiClientError";
  }
}

export async function api<T>(
  path: string,
  opts: { method?: "GET" | "POST" | "PUT" | "DELETE"; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method: opts.method ?? (opts.body === undefined ? "GET" : "POST"),
      headers: opts.body === undefined ? undefined : { "content-type": "application/json" },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      credentials: "same-origin",
      signal: opts.signal,
    });
  } catch {
    throw new ApiClientError(0, "NETWORK_ERROR", "Network error");
  }

  let json: { data?: T; error?: { code: string; message: string; details?: unknown } } | null = null;
  try {
    json = await res.json();
  } catch {
    /* empty or non-JSON body */
  }
  if (!res.ok || json?.error) {
    throw new ApiClientError(res.status, json?.error?.code ?? "UNKNOWN", json?.error?.message ?? res.statusText, json?.error?.details);
  }
  return json?.data as T;
}

/** Upload a file straight to private storage with a URL from /api/uploads/presign. */
export async function putToStorage(slot: { url: string; method: string; headers: Record<string, string> }, blob: Blob): Promise<void> {
  let res: Response;
  try {
    res = await fetch(slot.url, { method: slot.method, headers: slot.headers, body: blob });
  } catch {
    throw new ApiClientError(0, "UPLOAD_FAILED", "Upload failed");
  }
  if (!res.ok) throw new ApiClientError(res.status, "UPLOAD_FAILED", "Upload failed");
}
