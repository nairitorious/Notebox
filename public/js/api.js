// Thin wrapper around fetch for the OMS REST API.
export class ApiError extends Error {
  constructor(status, message, field, code) {
    super(message);
    this.status = status;
    this.field = field;
    this.code = code;
  }
}

let onSessionLost = () => {};
export function setSessionLostHandler(fn) { onSessionLost = fn; }

export async function api(method, url, body) {
  const opts = { method, headers: {}, credentials: 'same-origin' };
  if (body instanceof FormData) {
    opts.body = body;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + url, opts);
  } catch {
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  let data = null;
  if ((res.headers.get('content-type') || '').includes('json')) data = await res.json();
  if (!res.ok) {
    const err = new ApiError(res.status, (data && data.error) || 'Something went wrong. Try again.', data && data.field, data && data.code);
    if (res.status === 401 && (err.code === 'SESSION_EXPIRED' || err.code === 'LOGIN_REQUIRED')) onSessionLost(err);
    throw err;
  }
  return data;
}

export const get = (u) => api('GET', u);
export const post = (u, b) => api('POST', u, b ?? {});
export const put = (u, b) => api('PUT', u, b ?? {});
export const patch = (u, b) => api('PATCH', u, b ?? {});
export const del = (u) => api('DELETE', u);

export function qs(params) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') p.set(k, v);
  const s = p.toString();
  return s ? '?' + s : '';
}
