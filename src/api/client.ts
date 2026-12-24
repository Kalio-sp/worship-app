import type {
  CollectionName,
  DbOp,
  ExportUserRow,
  SyncResponse,
} from '../types/models';

export class ApiError extends Error {
  code: string;
  status: number;
  data: Record<string, unknown>;

  constructor(code: string, status: number, data: Record<string, unknown> = {}) {
    super(code);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.data = data;
  }
}

interface CallOptions {
  method?: 'GET' | 'POST';
  json?: unknown;
  raw?: BodyInit;
}

async function call<T>(path: string, opts: CallOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  const init: RequestInit = {
    method: opts.method ?? 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
  };

  if (opts.json !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.json);
  } else if (opts.raw !== undefined) {
    headers['Content-Type'] = 'application/octet-stream';
    init.body = opts.raw;
  }

  const res = await fetch(path, init);
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    /* non-JSON response */
  }

  if (!res.ok) {
    const code = typeof data.error === 'string' ? data.error : `http_${res.status}`;
    throw new ApiError(code, res.status, data);
  }
  return data as T;
}

export const apiClient = {
  sync(rev: number): Promise<SyncResponse> {
    return call<SyncResponse>(`/api/sync?rev=${rev}`);
  },
  login(login: string, password: string): Promise<{ ok: true }> {
    return call<{ ok: true }>('/api/login', {
      method: 'POST',
      json: { login, password },
    });
  },
  logout(): Promise<{ ok: true }> {
    return call<{ ok: true }>('/api/logout', {
      method: 'POST',
      json: {},
    });
  },
  db(op: DbOp, c: CollectionName, id: string, data?: unknown): Promise<{ ok: true }> {
    return call<{ ok: true }>('/api/db', {
      method: 'POST',
      json: { op, c, id, data },
    });
  },
  uploadMp3(file: File): Promise<{ id: string; url: string }> {
    return call<{ id: string; url: string }>('/api/upload', {
      method: 'POST',
      raw: file,
    });
  },
  exportUsers(): Promise<{ rows: ExportUserRow[] }> {
    return call<{ rows: ExportUserRow[] }>('/api/export-users');
  },
};
