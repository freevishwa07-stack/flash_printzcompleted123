import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

interface ApiResponse extends ServerResponse {
  status?: (code: number) => ApiResponse;
  json?: (payload: unknown) => void;
}

interface CheckoutVerifyItem {
  productId: string;
  sizeLabel?: string;
  finishName?: string;
  quantity: number;
  customArtworkUrl?: string;
  customNotes?: string;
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
  images?: string[];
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
  if (req.body && typeof req.body === 'object' && !Array.isArray(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string') {
    if (Buffer.byteLength(req.body, 'utf8') > maxBytes) {
      throw new PayloadTooLargeError('Request payload exceeds limit.');
    }
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
        ? (parsed as Record<string, unknown>)
        : {};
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
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function sanitizeSafeHttpUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1000);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

const PROTECTED_ORDER_COLUMNS = new Set([
  'order_number',
  'user_id',
  'status',
  'payment_method',
  'payment_status',
  'total_amount',
  'razorpay_order_id',
  'razorpay_payment_id',
  'razorpay_signature',
  'items',
  'shipping_address',
]);

async function insertVerifiedOrder(
  supabaseUrl: string,
  serviceKey: string,
  initialPayload: Record<string, unknown>
): Promise<{ ok: boolean; order?: Record<string, unknown>; error?: string }> {
  let payload = { ...initialPayload };
  const strippedColumns: string[] = [];

  for (let attempt = 0; attempt < 10; attempt++) {
    const resp = await fetch(`${supabaseUrl}/rest/v1/orders`, {
      method: 'POST',
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        'Content-Type': 'application/json',
        Prefer: 'return=representation',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10000),
    });

    const data = await resp.json().catch(() => null);
    if (resp.ok) {
      const row = Array.isArray(data) ? data[0] : data;
      return { ok: true, order: (row || payload) as Record<string, unknown> };
    }

    const msg = String((data as { message?: string } | null)?.message || '');
    const missingMatch = msg.match(/Could not find the '([a-zA-Z0-9_]+)' column of 'orders'/i);
    if (
      missingMatch &&
      !PROTECTED_ORDER_COLUMNS.has(missingMatch[1]) &&
      !strippedColumns.includes(missingMatch[1])
    ) {
      strippedColumns.push(missingMatch[1]);
      const next = { ...payload };
      delete next[missingMatch[1]];
      payload = next;
      continue;
    }

    return { ok: false, error: msg || 'Failed to record verified order in Supabase.' };
  }

  return { ok: false, error: 'Database schema mismatch while saving verified order.' };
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
  const supabaseAnonKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  const supabaseServiceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return sendJson(res, 503, {
      verified: false,
      status: 'payment_pending',
      paymentStatus: 'unverified',
      error: 'Supabase environment variables are not configured on the server.',
    });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return sendJson(res, 401, { verified: false, error: 'Missing Authorization Bearer token.' });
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

  let user: { id?: string; email?: string };
  try {
    const userResp = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
      },
      signal: AbortSignal.timeout(10000),
    });

    if (!userResp.ok) {
      return sendJson(res, 401, {
        verified: false,
        error: 'Invalid or expired authentication session.',
      });
    }
    user = (await userResp.json()) as { id?: string; email?: string };
    if (!user?.id) {
      return sendJson(res, 401, { verified: false, error: 'Unable to verify authenticated user.' });
    }
  } catch {
    return sendJson(res, 504, { verified: false, error: 'Verification request timed out.' });
  }

  const razorpayOrderId =
    typeof body.razorpay_order_id === 'string' ? body.razorpay_order_id.trim() : '';
  const razorpayPaymentId =
    typeof body.razorpay_payment_id === 'string' ? body.razorpay_payment_id.trim() : '';
  const razorpaySignature =
    typeof body.razorpay_signature === 'string' ? body.razorpay_signature.trim() : '';

  // Razorpay Test Mode verification flow
  if (razorpayOrderId || razorpayPaymentId || razorpaySignature) {
    const razorpayKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
    const razorpayKeySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();

    if (!razorpayKeyId || !razorpayKeySecret) {
      return sendJson(res, 503, {
        verified: false,
        error: 'Razorpay credentials are not configured on the server.',
      });
    }

    if (!razorpayKeyId.startsWith('rzp_test_')) {
      return sendJson(res, 403, {
        verified: false,
        error: 'Only Razorpay Test Mode keys (rzp_test_...) are permitted.',
      });
    }

    if (
      !/^order_[A-Za-z0-9]{10,40}$/.test(razorpayOrderId) ||
      !/^pay_[A-Za-z0-9]{10,40}$/.test(razorpayPaymentId) ||
      !/^[0-9a-f]{64}$/i.test(razorpaySignature)
    ) {
      return sendJson(res, 400, {
        verified: false,
        error: 'Invalid Razorpay payment confirmation payload.',
      });
    }

    const expectedSignature = crypto
      .createHmac('sha256', razorpayKeySecret)
      .update(`${razorpayOrderId}|${razorpayPaymentId}`)
      .digest('hex');

    const sigMatches =
      expectedSignature.length === razorpaySignature.length &&
      crypto.timingSafeEqual(
        Buffer.from(expectedSignature, 'hex'),
        Buffer.from(razorpaySignature.toLowerCase(), 'hex')
      );

    if (!sigMatches) {
      return sendJson(res, 400, {
        verified: false,
        error: 'Razorpay payment signature verification failed.',
      });
    }

    if (!supabaseServiceKey) {
      return sendJson(res, 503, {
        verified: false,
        error:
          'SUPABASE_SERVICE_ROLE_KEY must be configured on the server to record verified Razorpay payments.',
      });
    }

    const rawItems = Array.isArray(body.items)
      ? (body.items as CheckoutVerifyItem[]).slice(0, 100)
      : [];
    if (rawItems.length === 0) {
      return sendJson(res, 400, { verified: false, error: 'Order items are required.' });
    }

    const rawAddress =
      body.shippingAddress && typeof body.shippingAddress === 'object' && !Array.isArray(body.shippingAddress)
        ? (body.shippingAddress as Record<string, unknown>)
        : {};
    const fullName = typeof rawAddress.fullName === 'string' ? rawAddress.fullName.trim() : '';
    const phone = typeof rawAddress.phone === 'string' ? rawAddress.phone.trim() : '';
    const line1 = typeof rawAddress.line1 === 'string' ? rawAddress.line1.trim() : '';
    const city = typeof rawAddress.city === 'string' ? rawAddress.city.trim() : '';
    const state = typeof rawAddress.state === 'string' ? rawAddress.state.trim() : '';
    const postalCode = typeof rawAddress.postalCode === 'string' ? rawAddress.postalCode.trim() : '';

    if (
      !fullName ||
      phone.replace(/\D/g, '').length < 10 ||
      !line1 ||
      !city ||
      !state ||
      !/^\d{6}$/.test(postalCode)
    ) {
      return sendJson(res, 400, {
        verified: false,
        error: 'Complete customer name, 10-digit phone, street address, city, state, and 6-digit PIN are required.',
      });
    }

    const couponCode =
      typeof body.couponCode === 'string' ? body.couponCode.trim().toUpperCase() : '';
    const deliverySpeed = body.deliverySpeed === 'express' ? 'express' : 'standard';

    const productIds = Array.from(
      new Set(
        rawItems
          .map((item) => (typeof item.productId === 'string' ? item.productId.trim() : ''))
          .filter((id) => /^[0-9a-fA-F-]{36}$/.test(id))
      )
    );

    if (productIds.length === 0) {
      return sendJson(res, 400, { verified: false, error: 'Valid product IDs are required.' });
    }

    try {
      // Idempotency check: return existing verified order if already stored for this payment
      const existingResp = await fetch(
        `${supabaseUrl}/rest/v1/orders?razorpay_payment_id=eq.${encodeURIComponent(
          razorpayPaymentId
        )}&select=*&limit=1`,
        {
          headers: {
            apikey: supabaseServiceKey,
            Authorization: `Bearer ${supabaseServiceKey}`,
          },
          signal: AbortSignal.timeout(10000),
        }
      );

      if (existingResp.ok) {
        const existingRows = (await existingResp.json().catch(() => [])) as Array<
          Record<string, unknown>
        >;
        if (existingRows[0]) {
          if (existingRows[0].user_id === user.id) {
            return sendJson(res, 200, {
              verified: true,
              status: 'order_placed',
              paymentStatus: 'paid',
              order: existingRows[0],
            });
          }
          return sendJson(res, 403, {
            verified: false,
            error: 'This payment reference belongs to another account.',
          });
        }
      }

      // Fetch authoritative products & verify Razorpay order + payment via Razorpay REST API
      const authBasic = Buffer.from(`${razorpayKeyId}:${razorpayKeySecret}`).toString('base64');
      const idList = productIds.map(encodeURIComponent).join(',');

      const [prodResp, rzpOrderResp, rzpPaymentResp] = await Promise.all([
        fetch(
          `${supabaseUrl}/rest/v1/products?id=in.(${idList})&select=id,title,images,base_price,in_stock,sizes,finishes`,
          {
            headers: {
              apikey: supabaseServiceKey,
              Authorization: `Bearer ${supabaseServiceKey}`,
            },
            signal: AbortSignal.timeout(10000),
          }
        ),
        fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(razorpayOrderId)}`, {
          headers: { Authorization: `Basic ${authBasic}` },
          signal: AbortSignal.timeout(10000),
        }),
        fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpayPaymentId)}`, {
          headers: { Authorization: `Basic ${authBasic}` },
          signal: AbortSignal.timeout(10000),
        }),
      ]);

      if (!prodResp.ok) {
        return sendJson(res, 502, {
          verified: false,
          error: 'Failed to load authoritative product catalog from Supabase.',
        });
      }

      if (!rzpOrderResp.ok || !rzpPaymentResp.ok) {
        return sendJson(res, 502, {
          verified: false,
          error: 'Unable to confirm payment details with Razorpay Test Mode API.',
        });
      }

      const dbProducts = (await prodResp.json()) as DbProductRow[];
      const rzpOrder = (await rzpOrderResp.json()) as {
        id?: string;
        amount?: number;
        currency?: string;
        notes?: { user_id?: string };
      };
      const rzpPayment = (await rzpPaymentResp.json()) as {
        id?: string;
        order_id?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };

      if (rzpOrder.notes?.user_id && rzpOrder.notes.user_id !== user.id) {
        return sendJson(res, 403, {
          verified: false,
          error: 'Razorpay order ownership mismatch.',
        });
      }

      if (
        rzpPayment.order_id !== razorpayOrderId ||
        !['authorized', 'captured'].includes(String(rzpPayment.status || ''))
      ) {
        return sendJson(res, 400, {
          verified: false,
          error: 'Razorpay test payment has not been authorized or captured.',
        });
      }

      const productMap = new Map(dbProducts.map((p) => [p.id, p]));
      let subtotal = 0;
      const verifiedItems: Array<{
        productId: string;
        title: string;
        image: string;
        sizeLabel: string;
        finishName: string;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
        customArtworkUrl?: string;
        customNotes?: string;
      }> = [];

      for (const item of rawItems) {
        const product = productMap.get(item.productId);
        if (!product) {
          return sendJson(res, 400, {
            verified: false,
            error: `Product ${item.productId} not found in catalog.`,
          });
        }
        if (!product.in_stock) {
          return sendJson(res, 400, {
            verified: false,
            error: `${product.title} is currently out of stock.`,
          });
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
          image: Array.isArray(product.images) && product.images[0] ? String(product.images[0]) : '',
          sizeLabel: matchedSize?.label || item.sizeLabel || 'Standard',
          finishName: matchedFinish?.name || item.finishName || 'Velvet Matte',
          quantity,
          unitPrice,
          lineTotal,
          customArtworkUrl: sanitizeSafeHttpUrl(item.customArtworkUrl),
          customNotes:
            typeof item.customNotes === 'string' && item.customNotes.trim()
              ? item.customNotes.trim().slice(0, 500)
              : undefined,
        });
      }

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
      const totalAmount = Math.max(1, discountedSubtotal);
      const expectedPaise = Math.round(totalAmount * 100);

      if (
        Number(rzpOrder.amount) !== expectedPaise ||
        Number(rzpPayment.amount) !== expectedPaise ||
        rzpOrder.currency !== 'INR'
      ) {
        return sendJson(res, 400, {
          verified: false,
          error: 'Paid Razorpay amount does not match server-calculated order total.',
        });
      }

      const orderNumber = `FP-${Date.now().toString().slice(-6)}`;
      const insertResult = await insertVerifiedOrder(supabaseUrl, supabaseServiceKey, {
        order_number: orderNumber,
        user_id: user.id,
        customer_email: user.email || '',
        status: 'order_placed',
        payment_method: 'razorpay_test',
        payment_status: 'paid',
        delivery_speed: deliverySpeed,
        subtotal,
        discount,
        coupon_code: appliedCoupon,
        delivery_fee: 0,
        tax: 0,
        total_amount: totalAmount,
        upi_transaction_id: '',
        payment_proof_url: '',
        razorpay_order_id: razorpayOrderId,
        razorpay_payment_id: razorpayPaymentId,
        razorpay_signature: razorpaySignature,
        shipping_address: {
          id: `addr-${Date.now()}`,
          label: 'Checkout Delivery',
          fullName,
          phone,
          line1,
          city,
          state,
          postalCode,
        },
        items: verifiedItems,
      });

      if (!insertResult.ok || !insertResult.order) {
        return sendJson(res, 500, {
          verified: false,
          error: insertResult.error || 'Failed to save verified order.',
        });
      }

      return sendJson(res, 200, {
        verified: true,
        status: 'order_placed',
        paymentStatus: 'paid',
        order: insertResult.order,
      });
    } catch {
      return sendJson(res, 504, {
        verified: false,
        error: 'Razorpay verification timed out. Please try again.',
      });
    }
  }

  // Fallback: manual UPI verification status check
  const provider = (process.env.UPI_VERIFICATION_PROVIDER || 'none').trim().toLowerCase();

  if (provider === 'none' || !provider) {
    return sendJson(res, 200, {
      verified: false,
      status: 'payment_pending',
      paymentStatus: 'unverified',
      provider: 'none',
      message:
        'Automated UPI merchant verification is not connected. Payment remains unverified until an administrator confirms the UTR reference.',
    });
  }

  return sendJson(res, 200, {
    verified: false,
    status: 'payment_pending',
    paymentStatus: 'unverified',
    provider,
    message: 'Awaiting merchant payment webhook confirmation.',
  });
}
