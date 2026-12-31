export class ApiError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`API error ${status}`);
    this.status = status;
    this.body = body;
  }
}

/** The generated client calls this: a 4xx or a 5xx must throw. */
export const fetcher = async <T>(
  url: string,
  init?: RequestInit,
): Promise<T> => {
  const res = await fetch(url, init);
  const text = await res.text();
  const isJson = res.headers.get('content-type')?.includes('json');
  const data: unknown = text && isJson ? JSON.parse(text) : text || undefined;
  if (!res.ok) throw new ApiError(res.status, data);
  return { data, status: res.status, headers: res.headers } as T;
};

export const isStatus = (error: unknown, status: number): boolean =>
  error instanceof ApiError && error.status === status;
