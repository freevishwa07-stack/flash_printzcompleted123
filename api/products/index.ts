import type { IncomingMessage, ServerResponse } from 'node:http';

interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (payload: unknown) => void;
}

function sendJson(res: ApiResponse, statusCode: number, payload: unknown) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json?.(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const supabaseAnonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();

  const apiKey = supabaseServiceKey || supabaseAnonKey;
  if (!supabaseUrl || !apiKey) {
    return sendJson(res, 200, { products: [] });
  }

  const headers = {
    apikey: apiKey,
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };

  try {
    let resp = await fetch(`${supabaseUrl}/rest/v1/products?select=*&order=created_at.desc`, {
      headers,
      signal: AbortSignal.timeout(8000),
    });

    if (!resp.ok) {
      const errData = (await resp.clone().json().catch(() => null)) as { message?: string } | null;
      if (errData?.message && /created_at/i.test(errData.message)) {
        resp = await fetch(`${supabaseUrl}/rest/v1/products?select=*`, {
          headers,
          signal: AbortSignal.timeout(8000),
        });
      }
    }

    if (!resp.ok) {
      res.setHeader('Cache-Control', 'no-store');
      return sendJson(res, 200, { products: [] });
    }

    const rawProducts = (await resp.json().catch(() => [])) as Record<string, unknown>[];
    const products = Array.isArray(rawProducts)
      ? rawProducts.filter((row) => {
          const id = typeof row?.id === 'string' ? row.id : '';
          if (/^11111111-1111-4111-8111-11111111110[1-8]$/.test(id)) return false;
          const images = Array.isArray(row?.images) ? row.images : [];
          if (images.some((img) => typeof img === 'string' && img.startsWith('/src/assets/images/'))) {
            return false;
          }
          return true;
        })
      : [];
    res.setHeader('Cache-Control', 'no-store');
    return sendJson(res, 200, { products });
  } catch {
    res.setHeader('Cache-Control', 'no-store');
    return sendJson(res, 200, { products: [] });
  }
}
