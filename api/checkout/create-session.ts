import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (payload: unknown) => void;
}

interface CheckoutRequestItem {
  productId: string;
  sizeLabel?: string;
  finishName?: string;
  quantity: number;
}

interface DbProductSize {
  label?: string;
  price?: number;
}

interface DbProductFinish {
  name?: string;
  priceMultiplier?: number;
  extraPrice?: number;
}

interface DbProductRow {
  id: string;
  title: string;
  base_price: number;
  in_stock: boolean;
  sizes?: DbProductSize[];
  finishes?: DbProductFinish[];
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

  const supabaseUrl = (process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const supabaseAnonKey = (process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '').trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return sendJson(res, 503, {
      error: 'Supabase environment variables are not configured on the server.',
    });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return sendJson(res, 401, { error: 'Missing Authorization Bearer token.' });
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

  const rawItems = Array.isArray(body.items) ? (body.items as CheckoutRequestItem[]).slice(0, 100) : [];
  if (rawItems.length === 0) {
    return sendJson(res, 400, { error: 'Cart items are required to create a checkout session.' });
  }

  const couponCode = typeof body.couponCode === 'string' ? body.couponCode.trim().toUpperCase() : '';

  const productIds = Array.from(
    new Set(
      rawItems
        .map((item) => (typeof item.productId === 'string' ? item.productId.trim() : ''))
        .filter((id) => /^[0-9a-fA-F-]{36}$/.test(id))
    )
  );

  if (productIds.length === 0) {
    return sendJson(res, 400, { error: 'Valid product IDs are required for server-side pricing.' });
  }

  let dbProducts: DbProductRow[];
  let authenticatedUserId = '';
  try {
    const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!userResp.ok) {
      return sendJson(res, 401, { error: 'Invalid or expired authentication session.' });
    }

    const user = (await userResp.json()) as { id?: string; email?: string };
    if (!user?.id) {
      return sendJson(res, 401, { error: 'Unable to verify authenticated user.' });
    }
    authenticatedUserId = user.id;

    const queryKey = supabaseServiceKey || supabaseAnonKey;
    const queryBearer = supabaseServiceKey || token;
    const idList = productIds.map(encodeURIComponent).join(',');

    const prodResp = await fetch(
      `${supabaseUrl}/rest/v1/products?id=in.(${idList})&select=id,title,base_price,in_stock,sizes,finishes`,
      {
        headers: {
          apikey: queryKey,
          Authorization: `Bearer ${queryBearer}`,
        },
        signal: AbortSignal.timeout(10000),
      }
    );

    if (!prodResp.ok) {
      return sendJson(res, 502, { error: 'Failed to load authoritative product catalog from Supabase.' });
    }

    dbProducts = (await prodResp.json()) as DbProductRow[];
  } catch {
    return sendJson(res, 504, { error: 'Checkout verification timed out. Please try again.' });
  }

  const productMap = new Map(dbProducts.map((p) => [p.id, p]));

  let subtotal = 0;
  const verifiedItems: Array<{
    productId: string;
    title: string;
    sizeLabel: string;
    finishName: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }> = [];

  for (const item of rawItems) {
    const product = productMap.get(item.productId);
    if (!product) {
      return sendJson(res, 400, { error: `Product ${item.productId} not found in catalog.` });
    }
    if (!product.in_stock) {
      return sendJson(res, 400, { error: `${product.title} is currently out of stock.` });
    }

    const quantity = Math.max(1, Math.min(500, Math.floor(Number(item.quantity) || 1)));
    const sizes = Array.isArray(product.sizes) ? product.sizes : [];
    const matchedSize = sizes.find((s) => s.label === item.sizeLabel) || sizes[0];
    const baseUnitPrice = Number(matchedSize?.price ?? product.base_price ?? 0);

    const finishes = Array.isArray(product.finishes) ? product.finishes : [];
    const matchedFinish = finishes.find((f) => f.name === item.finishName) || finishes[0];
    const multiplier = Number(matchedFinish?.priceMultiplier ?? 1);
    const extra = Number(matchedFinish?.extraPrice ?? 0);

    const unitPrice = Math.max(1, Math.round(baseUnitPrice * multiplier + extra));
    const lineTotal = unitPrice * quantity;
    subtotal += lineTotal;

    verifiedItems.push({
      productId: product.id,
      title: product.title,
      sizeLabel: matchedSize?.label || item.sizeLabel || 'Standard',
      finishName: matchedFinish?.name || item.finishName || 'Velvet Matte',
      quantity,
      unitPrice,
      lineTotal,
    });
  }

  // Server-side promo validation
  let discount = 0;
  let appliedCoupon = '';

  if (couponCode === 'FLASH20' && subtotal >= 299) {
    discount = Math.round(subtotal * 0.2);
    appliedCoupon = 'FLASH20';
  } else if (couponCode === 'PRINT50' && subtotal >= 399) {
    discount = 50;
    appliedCoupon = 'PRINT50';
  } else if (couponCode === 'FREESHIP') {
    appliedCoupon = 'FREESHIP';
  } else if (couponCode === 'BULK60' && subtotal >= 1500) {
    discount = Math.round(subtotal * 0.3);
    appliedCoupon = 'BULK60';
  }

  const discountedSubtotal = Math.max(0, subtotal - discount);
  const deliveryFee = 0;
  const tax = 0;
  const totalAmount = Math.max(1, discountedSubtotal);
  const amountInPaise = Math.round(totalAmount * 100);

  const sessionId = `fp_sess_${crypto.randomBytes(8).toString('hex')}`;
  const merchantVpa = (process.env.UPI_MERCHANT_VPA || 'flashprintz@upi').trim();
  const merchantName = (process.env.UPI_MERCHANT_NAME || 'Flash Printz').trim();
  const upiIntentUrl = `upi://pay?pa=${encodeURIComponent(merchantVpa)}&pn=${encodeURIComponent(
    merchantName
  )}&am=${totalAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Flash Printz ${sessionId}`)}`;

  const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

  let razorpayEnabled = false;
  let razorpayTestMode = false;
  let razorpayOrderId: string | null = null;
  let razorpayPublicKey: string | null = null;
  let razorpayMessage: string | null = null;

  if (razorpayKeyId && razorpayKeySecret) {
    if (!razorpayKeyId.startsWith('rzp_test_')) {
      razorpayMessage =
        'Only Razorpay Test Mode keys (rzp_test_...) are permitted in this checkout.';
    } else {
      try {
        const authBasic = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
        const rzpResp = await fetch('https://api.razorpay.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authBasic}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            amount: amountInPaise,
            currency: 'INR',
            receipt: sessionId,
            notes: {
              user_id: authenticatedUserId,
              session_id: sessionId,
              coupon_code: appliedCoupon,
            },
          }),
          signal: AbortSignal.timeout(10000),
        });

        const rzpData = (await rzpResp.json().catch(() => null)) as {
          id?: string;
          error?: { description?: string };
        } | null;

        if (rzpResp.ok && rzpData?.id) {
          razorpayEnabled = true;
          razorpayTestMode = true;
          razorpayOrderId = rzpData.id;
          razorpayPublicKey = razorpayKeyId;
        } else {
          razorpayMessage =
            rzpData?.error?.description ||
            'Unable to initialize Razorpay Test Mode order. Verify your Razorpay test credentials.';
        }
      } catch {
        razorpayMessage = 'Razorpay API request timed out while creating test checkout order.';
      }
    }
  }

  return sendJson(res, 200, {
    sessionId,
    status: 'payment_pending',
    paymentStatus: 'unverified',
    currency: 'INR',
    subtotal,
    discount,
    couponCode: appliedCoupon,
    deliveryFee,
    tax,
    totalAmount,
    amountInPaise,
    upiIntentUrl,
    qrImagePath: '/images/flash-printz-upi-qr.jpg',
    paymentGateway: razorpayEnabled ? 'razorpay_test' : 'upi_manual',
    razorpayEnabled,
    razorpayTestMode,
    razorpayKeyId: razorpayPublicKey,
    razorpayOrderId,
    razorpayMessage,
    items: verifiedItems,
  });
}
