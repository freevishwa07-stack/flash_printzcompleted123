import crypto from 'node:crypto';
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
    const target = res.status(statusCode);
    if (typeof target.json === 'function') {
      target.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

class PayloadTooLargeError extends Error {}

async function readJsonBody(
  req: ApiRequest,
  maxBytes = 64 * 1024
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
    return sendJson(res, 405, { verified: false, error: 'Method not allowed.' });
  }

  const configuredKey = process.env.ADMIN_SECURITY_KEY?.trim();
  if (!configuredKey) {
    return sendJson(res, 503, {
      verified: false,
      error: 'ADMIN_SECURITY_KEY is not configured on the server.',
    });
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { verified: false, error: err.message });
    }
    return sendJson(res, 400, { verified: false, error: 'Invalid request body.' });
  }
  const candidate = typeof body.securityKey === 'string' ? body.securityKey.trim() : '';

  if (!candidate) {
    return sendJson(res, 400, {
      verified: false,
      error: 'Security key is required.',
    });
  }

  const expectedDigest = crypto.createHash('sha256').update(configuredKey, 'utf8').digest();
  const actualDigest = crypto.createHash('sha256').update(candidate, 'utf8').digest();

  const verified = crypto.timingSafeEqual(expectedDigest, actualDigest);
  if (!verified) {
    return sendJson(res, 401, {
      verified: false,
      error: 'Invalid admin security key.',
    });
  }

  const payload = Buffer.from(
    JSON.stringify({
      role: 'admin',
      exp: Date.now() + 8 * 60 * 60 * 1000,
    }),
    'utf8'
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', configuredKey)
    .update(payload)
    .digest('base64url');

  return sendJson(res, 200, {
    verified: true,
    adminToken: `${payload}.${signature}`,
  });
}
