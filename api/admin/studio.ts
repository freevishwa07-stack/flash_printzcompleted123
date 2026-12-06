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
  maxBytes = 8 * 1024 * 1024
): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      throw new PayloadTooLargeError('Request payload exceeds maximum allowed size.');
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
      throw new PayloadTooLargeError('Request payload exceeds maximum allowed size.');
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

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 10000
): Promise<Response> {
  return fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
}

function verifyAdminToken(token: string, secret: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto.createHmac('sha256', secret).update(payloadB64).digest('base64url');
  const a = Buffer.from(sigB64, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return parsed.role === 'admin' && typeof parsed.exp === 'number' && parsed.exp > Date.now();
  } catch {
    return false;
  }
}

function extractMissingProductColumn(message: string | undefined): string | null {
  if (!message) return null;
  const match = message.match(/Could not find the '([a-zA-Z0-9_]+)' column of 'products'/i);
  return match ? match[1] : null;
}

function extractNullConstraintProductColumn(message: string | undefined): string | null {
  if (!message) return null;
  const match = message.match(
    /null value in column "([a-zA-Z0-9_]+)" of relation "products" violates not-null constraint/i
  );
  return match ? match[1] : null;
}

function resolveLegacyProductColumnValue(row: Record<string, unknown>, column: string): unknown {
  const lower = column.toLowerCase();
  const title = typeof row.title === 'string' && row.title ? row.title : 'Flash Printz Sticker';
  const basePrice = Number(row.base_price ?? 199) || 199;
  const baseMrp = Number(row.base_mrp ?? basePrice) || basePrice;
  const firstImage =
    Array.isArray(row.images) && typeof row.images[0] === 'string' ? row.images[0] : '';

  if (lower === 'name' || lower === 'product_name') return title;
  if (lower === 'price' || lower === 'selling_price' || lower === 'amount') return basePrice;
  if (lower === 'mrp' || lower === 'original_price' || lower === 'compare_at_price') return baseMrp;
  if (lower === 'image' || lower === 'image_url' || lower === 'thumbnail' || lower === 'img') {
    return firstImage;
  }
  if (lower === 'stock' || lower === 'stock_count' || lower === 'quantity' || lower === 'qty') {
    return 100;
  }
  if (lower === 'sku' || lower === 'code') {
    return typeof row.slug === 'string' && row.slug ? row.slug : `FP-${Date.now()}`;
  }
  if (lower === 'is_active' || lower === 'active' || lower === 'published') {
    return true;
  }
  return '';
}

function fillColumnInPayload(
  input: Record<string, unknown> | Record<string, unknown>[],
  column: string
): Record<string, unknown> | Record<string, unknown>[] {
  if (Array.isArray(input)) {
    return input.map((row) => ({
      ...row,
      [column]: resolveLegacyProductColumnValue(row, column),
    }));
  }
  return {
    ...input,
    [column]: resolveLegacyProductColumnValue(input, column),
  };
}

function stripColumnFromPayload(
  input: Record<string, unknown> | Record<string, unknown>[],
  column: string
): Record<string, unknown> | Record<string, unknown>[] {
  if (Array.isArray(input)) {
    return input.map((row) => {
      const next = { ...row };
      delete next[column];
      return next;
    });
  }
  const next = { ...input };
  delete next[column];
  return next;
}

async function postgrestProductWrite(
  url: string,
  method: 'POST' | 'PATCH',
  headers: Record<string, string>,
  payload: Record<string, unknown> | Record<string, unknown>[]
): Promise<{
  ok: boolean;
  data: unknown;
  strippedColumns: string[];
}> {
  let currentPayload = payload;
  const strippedColumns: string[] = [];
  const filledColumns: string[] = [];

  for (let attempt = 0; attempt < 30; attempt++) {
    const resp = await fetchWithTimeout(url, {
      method,
      headers,
      body: JSON.stringify(currentPayload),
    });
    const data = await resp.json().catch(() => null);
    if (resp.ok) {
      return { ok: true, data, strippedColumns };
    }

    const message = (data as { message?: string } | null)?.message;
    const missingCol = extractMissingProductColumn(message);
    if (missingCol && !strippedColumns.includes(missingCol)) {
      strippedColumns.push(missingCol);
      currentPayload = stripColumnFromPayload(currentPayload, missingCol);
      continue;
    }

    const nullCol = extractNullConstraintProductColumn(message);
    if (nullCol && !filledColumns.includes(nullCol)) {
      filledColumns.push(nullCol);
      currentPayload = fillColumnInPayload(currentPayload, nullCol);
      continue;
    }

    return { ok: false, data, strippedColumns };
  }

  return {
    ok: false,
    data: { message: 'Products table schema is out of sync. Please run supabase/schema.sql.' },
    strippedColumns,
  };
}

function getServiceRoleKeyIssue(serviceKey: string): string | null {
  if (serviceKey.startsWith('sb_publishable_')) {
    return 'SUPABASE_SERVICE_ROLE_KEY is set to a public sb_publishable_ key. Replace it with your Supabase service_role or sb_secret_ key.';
  }
  const parts = serviceKey.split('.');
  if (parts.length === 3 && parts[1]) {
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
        role?: string;
      };
      if (payload.role && payload.role !== 'service_role') {
        return `SUPABASE_SERVICE_ROLE_KEY is currently set to a "${payload.role}" key instead of "service_role". Copy the service_role key from Supabase Dashboard → Project Settings → API.`;
      }
    } catch {
      // ignore non-JSON payloads
    }
  }
  return null;
}

function formatDbError(rawMessage: string | undefined, fallback: string): string {
  const msg = (rawMessage || '').trim();
  if (!msg) return fallback;
  if (/permission denied for table/i.test(msg)) {
    return `${msg}. Run the updated supabase/schema.sql (including Section 6 GRANTs) in Supabase SQL Editor and verify SUPABASE_SERVICE_ROLE_KEY is your project's service_role key.`;
  }
  return msg;
}

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader('Cache-Control', 'no-store');
  const adminKey = (process.env.ADMIN_SECURITY_KEY || '').trim();
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '')
    .trim()
    .replace(/\/$/, '');
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!token || !adminKey || !verifyAdminToken(token, adminKey)) {
    return sendJson(res, 401, { error: 'Unauthorized administrator token.' });
  }

  if (!supabaseUrl || !serviceKey) {
    if (req.method === 'GET') {
      return sendJson(res, 200, {
        serviceKeyConfigured: false,
        products: [],
        orders: [],
        customerCount: 0,
      });
    }
    return sendJson(res, 503, {
      error:
        'SUPABASE_SERVICE_ROLE_KEY is required on the server for direct security-key database writes.',
    });
  }

  const keyIssue = getServiceRoleKeyIssue(serviceKey);
  if (keyIssue) {
    if (req.method === 'GET') {
      return sendJson(res, 200, {
        serviceKeyConfigured: true,
        dbError: keyIssue,
        products: [],
        orders: [],
        customerCount: 0,
      });
    }
    return sendJson(res, 403, { error: keyIssue });
  }

  const headers = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  if (req.method === 'GET') {
    try {
      let prodResp = await fetchWithTimeout(
        `${supabaseUrl}/rest/v1/products?select=*&order=created_at.desc`,
        { headers }
      );
      if (!prodResp.ok) {
        const errData = (await prodResp.clone().json().catch(() => null)) as {
          message?: string;
        } | null;
        if (errData?.message && /created_at/i.test(errData.message)) {
          prodResp = await fetchWithTimeout(`${supabaseUrl}/rest/v1/products?select=*`, { headers });
        }
      }

      const [usersRespPrimary, ordResp] = await Promise.all([
        fetchWithTimeout(`${supabaseUrl}/rest/v1/users?select=id,name,phone,email`, { headers }),
        fetchWithTimeout(`${supabaseUrl}/rest/v1/orders?select=*&order=created_at.desc`, {
          headers,
        }),
      ]);

      let usersResp = usersRespPrimary;
      if (!usersResp.ok) {
        usersResp = await fetchWithTimeout(`${supabaseUrl}/rest/v1/users?select=id`, { headers });
      }

      let dbError: string | null = null;
      let products: unknown[] = [];
      if (prodResp.ok) {
        const rawProducts = (await prodResp.json().catch(() => [])) as Record<string, unknown>[];
        const legacyIds = rawProducts
          .map((row) => (typeof row?.id === 'string' ? row.id : ''))
          .filter((id) => /^11111111-1111-4111-8111-11111111110[1-8]$/.test(id));
        if (legacyIds.length > 0) {
          await fetchWithTimeout(
            `${supabaseUrl}/rest/v1/products?id=in.(${legacyIds.map(encodeURIComponent).join(',')})`,
            {
              method: 'DELETE',
              headers,
            }
          ).catch(() => null);
        }
        products = rawProducts.filter((row) => {
          const id = typeof row?.id === 'string' ? row.id : '';
          return !/^11111111-1111-4111-8111-11111111110[1-8]$/.test(id);
        });
      } else {
        const prodErr = (await prodResp.json().catch(() => null)) as { message?: string } | null;
        dbError = formatDbError(prodErr?.message, 'Failed to read products table.');
      }

    const rawOrders = ordResp.ok
      ? ((await ordResp.json().catch(() => [])) as Record<string, unknown>[])
      : [];
    const users = usersResp.ok
      ? ((await usersResp.json().catch(() => [])) as Array<{
          id?: string;
          name?: string;
          phone?: string;
          email?: string;
        }>)
      : [];

    const usersById = new Map<string, { name: string; phone: string; email: string }>();
    for (const u of users) {
      if (typeof u?.id === 'string' && u.id) {
        usersById.set(u.id, {
          name: typeof u.name === 'string' ? u.name : '',
          phone: typeof u.phone === 'string' ? u.phone : '',
          email: typeof u.email === 'string' ? u.email : '',
        });
      }
    }

    const orders = rawOrders.map((row) => {
      const userId = typeof row.user_id === 'string' ? row.user_id : '';
      const matchedUser = usersById.get(userId);
      const shipping =
        row.shipping_address && typeof row.shipping_address === 'object'
          ? (row.shipping_address as Record<string, unknown>)
          : {};

      const resolvedName = String(
        shipping.fullName ||
          row.customer_name ||
          row.full_name ||
          row.name ||
          matchedUser?.name ||
          ''
      );
      const resolvedPhone = String(
        shipping.phone ||
          row.phone ||
          row.customer_phone ||
          row.mobile ||
          matchedUser?.phone ||
          ''
      );
      const resolvedWhatsapp = String(
        row.whatsapp_number ||
          row.whatsapp ||
          shipping.whatsapp ||
          shipping.whatsappNumber ||
          resolvedPhone
      );

      return {
        ...row,
        customer_email: String(row.customer_email || row.email || matchedUser?.email || ''),
        customer_name: resolvedName,
        customer_phone: resolvedPhone,
        whatsapp_number: resolvedWhatsapp,
        shipping_address: {
          ...shipping,
          fullName: String(shipping.fullName || resolvedName),
          phone: String(shipping.phone || resolvedPhone),
        },
      };
    });

    return sendJson(res, 200, {
      serviceKeyConfigured: true,
      dbError,
      products,
      orders,
      customerCount: Array.isArray(users) ? users.length : 0,
    });
    } catch {
      return sendJson(res, 504, {
        error: 'Timed out while loading admin studio data from Supabase.',
      });
    }
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { error: 'Method not allowed.' });
  }

  let body: Record<string, unknown>;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    if (err instanceof PayloadTooLargeError) {
      return sendJson(res, 413, { error: err.message });
    }
    return sendJson(res, 400, { error: 'Invalid request body.' });
  }
  const action = typeof body.action === 'string' ? body.action : '';

  try {
  if (action === 'createProduct') {
    if (!body.product || typeof body.product !== 'object' || Array.isArray(body.product)) {
      return sendJson(res, 400, { error: 'Product payload is required.' });
    }
    const cleanProduct = { ...(body.product as Record<string, unknown>) };
    delete cleanProduct.id;
    delete cleanProduct.created_at;
    delete cleanProduct.updated_at;
    if (typeof cleanProduct.title !== 'string' || !cleanProduct.title.trim()) {
      return sendJson(res, 400, { error: 'Product title is required.' });
    }
    const result = await postgrestProductWrite(
      `${supabaseUrl}/rest/v1/products`,
      'POST',
      { ...headers, Prefer: 'return=representation' },
      cleanProduct
    );
    if (!result.ok) {
      return sendJson(res, 400, {
        error: formatDbError(
          (result.data as { message?: string } | null)?.message,
          'Failed to create product.'
        ),
      });
    }
    return sendJson(res, 200, {
      product: Array.isArray(result.data) ? result.data[0] : result.data,
      strippedColumns: result.strippedColumns,
    });
  }

  if (action === 'updateProduct') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
      return sendJson(res, 400, { error: 'Valid product ID required.' });
    }
    if (!body.updates || typeof body.updates !== 'object' || Array.isArray(body.updates)) {
      return sendJson(res, 400, { error: 'Product updates payload is required.' });
    }
    const cleanUpdates = { ...(body.updates as Record<string, unknown>) };
    delete cleanUpdates.id;
    delete cleanUpdates.created_at;
    const result = await postgrestProductWrite(
      `${supabaseUrl}/rest/v1/products?id=eq.${encodeURIComponent(id)}`,
      'PATCH',
      { ...headers, Prefer: 'return=representation' },
      cleanUpdates
    );
    if (!result.ok) {
      return sendJson(res, 400, {
        error: formatDbError(
          (result.data as { message?: string } | null)?.message,
          'Failed to update product.'
        ),
      });
    }
    return sendJson(res, 200, {
      product: Array.isArray(result.data) ? result.data[0] : result.data,
      strippedColumns: result.strippedColumns,
    });
  }

  if (action === 'deleteProduct') {
    const id = typeof body.id === 'string' ? body.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
      return sendJson(res, 400, { error: 'Valid product ID required.' });
    }
    const resp = await fetchWithTimeout(`${supabaseUrl}/rest/v1/products?id=eq.${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    if (!resp.ok) {
      const data = (await resp.json().catch(() => null)) as { message?: string } | null;
      return sendJson(res, 400, { error: formatDbError(data?.message, 'Failed to delete product.') });
    }
    return sendJson(res, 200, { deleted: true });
  }

  if (action === 'deleteProducts') {
    const rawIds = Array.isArray(body.ids) ? body.ids : [];
    const ids = Array.from(
      new Set(
        rawIds
          .map((item) => (typeof item === 'string' ? item.trim() : ''))
          .filter((id) => /^[a-zA-Z0-9_-]{1,64}$/.test(id))
      )
    );
    if (ids.length === 0) {
      return sendJson(res, 400, { error: 'At least one valid product ID is required.' });
    }
    const resp = await fetchWithTimeout(
      `${supabaseUrl}/rest/v1/products?id=in.(${ids.map(encodeURIComponent).join(',')})`,
      {
        method: 'DELETE',
        headers,
      }
    );
    if (!resp.ok) {
      const data = (await resp.json().catch(() => null)) as { message?: string } | null;
      return sendJson(res, 400, { error: formatDbError(data?.message, 'Failed to delete products.') });
    }
    return sendJson(res, 200, { deletedCount: ids.length });
  }

  if (action === 'updateOrderStatus') {
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!/^[0-9a-fA-F-]{36}$/.test(orderId)) {
      return sendJson(res, 400, { error: 'Valid order ID required.' });
    }
    if (!body.updates || typeof body.updates !== 'object' || Array.isArray(body.updates)) {
      return sendJson(res, 400, { error: 'Order updates payload is required.' });
    }
    const allowedOrderFields = new Set([
      'status',
      'payment_status',
      'tracking_number',
      'courier_name',
      'estimated_delivery',
      'cancelled_at',
      'cancellation_reason',
      'cancelled_by',
    ]);
    const sanitizedUpdates: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body.updates as Record<string, unknown>)) {
      if (allowedOrderFields.has(k) && v !== undefined) {
        sanitizedUpdates[k] = v;
      }
    }
    if (Object.keys(sanitizedUpdates).length === 0) {
      return sendJson(res, 400, { error: 'No valid order update fields provided.' });
    }
    const resp = await fetchWithTimeout(`${supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'PATCH',
      headers: { ...headers, Prefer: 'return=representation' },
      body: JSON.stringify(sanitizedUpdates),
    });
    const data = await resp.json().catch(() => null);
    if (!resp.ok) {
      return sendJson(res, 400, {
        error: (data as { message?: string } | null)?.message || 'Failed to update order.',
      });
    }
    return sendJson(res, 200, { order: Array.isArray(data) ? data[0] : data });
  }

  if (action === 'deleteOrder') {
    const orderId = typeof body.orderId === 'string' ? body.orderId.trim() : '';
    if (!/^[0-9a-fA-F-]{36}$/.test(orderId)) {
      return sendJson(res, 400, { error: 'Valid order ID required.' });
    }
    const resp = await fetchWithTimeout(`${supabaseUrl}/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}`, {
      method: 'DELETE',
      headers,
    });
    if (!resp.ok) {
      const data = (await resp.json().catch(() => null)) as { message?: string } | null;
      return sendJson(res, 400, { error: data?.message || 'Failed to delete order.' });
    }
    return sendJson(res, 200, { deleted: true });
  }

  if (action === 'uploadProductImage') {
    const rawName = typeof body.filename === 'string' ? body.filename : 'sticker';
    const contentType = typeof body.contentType === 'string' ? body.contentType.trim() : '';
    const base64Data = typeof body.base64Data === 'string' ? body.base64Data.trim() : '';

    const allowedMimeTypes: Record<string, string> = {
      'image/webp': 'webp',
      'image/png': 'png',
      'image/jpeg': 'jpg',
    };
    const ext = allowedMimeTypes[contentType];
    if (!ext || !base64Data) {
      return sendJson(res, 400, { error: 'Valid image type (WebP/PNG/JPEG) and data required.' });
    }

    const buffer = Buffer.from(base64Data, 'base64');
    if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
      return sendJson(res, 400, { error: 'Image size must be between 1 byte and 5 MB.' });
    }

    const safeBase =
      rawName
        .toLowerCase()
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-z0-9._-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'sticker';

    const objectPath = `products/${Date.now()}-${safeBase}.${ext}`;
    const uploadResp = await fetchWithTimeout(
      `${supabaseUrl}/storage/v1/object/product-images/${objectPath}`,
      {
        method: 'POST',
        headers: {
          apikey: serviceKey,
          Authorization: `Bearer ${serviceKey}`,
          'Content-Type': contentType,
          'x-upsert': 'true',
        },
        body: buffer,
      },
      15000
    );

    if (!uploadResp.ok) {
      const errData = (await uploadResp.json().catch(() => null)) as { message?: string } | null;
      return sendJson(res, 400, {
        error: errData?.message || 'Failed to upload product image to Supabase Storage.',
      });
    }

    return sendJson(res, 200, {
      publicUrl: `${supabaseUrl}/storage/v1/object/public/product-images/${objectPath}`,
    });
  }

  return sendJson(res, 400, { error: 'Unknown admin studio action.' });
  } catch {
    return sendJson(res, 504, {
      error: 'Admin studio upstream service timed out or is temporarily unavailable.',
    });
  }
}
