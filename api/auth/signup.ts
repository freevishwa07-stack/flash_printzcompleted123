import type { IncomingMessage, ServerResponse } from 'node:http';

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (payload: unknown) => void;
}

function sendJson(res: ApiResponse, statusCode: number, payload: unknown) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

class PayloadTooLargeError extends Error {}

async function readJsonBody(
  req: ApiRequest,
  maxBytes = 256 * 1024
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      throw new PayloadTooLargeError('Request payload exceeds limit.');
    }
    try {
      return JSON.parse(req.body) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    totalBytes += buf.length;
    if (totalBytes > maxBytes) {
      throw new PayloadTooLargeError('Request payload exceeds limit.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !serviceKey) {
    return sendJson(res, 200, {
      directSignupSupported: false,
    });
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { directSignupSupported: true, error: err.message });
    }
    return sendJson(res, 400, { directSignupSupported: true, error: 'Invalid request body.' });
  }

  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 120) : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase().slice(0, 254) : '';
  const phone = typeof body.phone === 'string' ? body.phone.trim().slice(0, 24) : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (
    !name ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    password.length < 6 ||
    password.length > 128
  ) {
    return sendJson(res, 400, {
      directSignupSupported: true,
      error: 'Valid name, email, and password (6–128 characters) are required.',
    });
  }

  try {
    const createResp = await fetch(`${supabaseUrl}/auth/v1/admin/users`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          name,
          phone,
        },
      }),
      signal: AbortSignal.timeout(10000),
    });

    const payload = (await createResp.json().catch(() => ({}))) as {
      msg?: string;
      message?: string;
      error_description?: string;
      id?: string;
    };

    if (!createResp.ok) {
      const errMsg =
        payload.msg || payload.message || payload.error_description || 'Could not create account.';
      return sendJson(res, createResp.status === 422 ? 409 : 400, {
        directSignupSupported: true,
        error: errMsg,
      });
    }

    return sendJson(res, 200, {
      directSignupSupported: true,
      created: true,
      userId: payload.id || null,
    });
  } catch {
    return sendJson(res, 504, {
      directSignupSupported: true,
      error: 'Signup service timed out. Please try again.',
    });
  }
}
