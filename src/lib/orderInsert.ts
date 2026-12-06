import { supabase } from './supabase';
import type { Order } from '../types';

function extractMissingOrderColumn(message: string | undefined): string | null {
  if (!message) return null;
  const match = message.match(/Could not find the '([a-zA-Z0-9_]+)' column of 'orders'/i);
  return match ? match[1] : null;
}

function extractNullConstraintOrderColumn(message: string | undefined): string | null {
  if (!message) return null;
  const match = message.match(
    /null value in column "([a-zA-Z0-9_]+)" of relation "orders" violates not-null constraint/i
  );
  return match ? match[1] : null;
}

function resolveLegacyOrderColumnValue(payload: Record<string, unknown>, column: string): unknown {
  const lower = column.toLowerCase();
  const shipping =
    payload.shipping_address && typeof payload.shipping_address === 'object'
      ? (payload.shipping_address as Record<string, unknown>)
      : {};
  const firstItem =
    Array.isArray(payload.items) && payload.items[0] && typeof payload.items[0] === 'object'
      ? (payload.items[0] as Record<string, unknown>)
      : {};

  const fullName = String(shipping.fullName || 'Customer');
  const phone = String(shipping.phone || '');
  const addressLine = String(shipping.line1 || '');
  const total = Number(payload.total_amount ?? payload.subtotal ?? 0) || 0;

  if (lower === 'customer_name' || lower === 'name' || lower === 'full_name') return fullName;
  if (lower === 'phone' || lower === 'customer_phone' || lower === 'mobile') return phone;
  if (lower === 'email') return String(payload.customer_email || '');
  if (lower === 'address' || lower === 'delivery_address') return addressLine;
  if (lower === 'total' || lower === 'amount' || lower === 'total_price' || lower === 'price') {
    return total;
  }
  if (lower === 'product_name' || lower === 'title' || lower === 'product_title') {
    return String(firstItem.title || 'Custom Print Order');
  }
  if (lower === 'product_id') return String(firstItem.productId || '');
  if (lower === 'quantity' || lower === 'qty') return Number(firstItem.quantity ?? 1) || 1;
  if (lower === 'image_url' || lower === 'artwork_url' || lower === 'image') {
    return String(firstItem.customArtworkUrl || firstItem.image || '');
  }
  if (lower === 'size' || lower === 'print_size') return String(firstItem.sizeLabel || '');
  if (lower === 'finish' || lower === 'print_type') return String(firstItem.finishName || '');
  return '';
}

export async function insertOrderResiliently(initialPayload: Record<string, unknown>): Promise<Order> {
  if (!supabase) {
    throw new Error('Supabase is not configured.');
  }

  let payload: Record<string, unknown> = {
    ...initialPayload,
    payment_status: initialPayload.payment_status || 'pending',
  };

  const strippedColumns: string[] = [];
  const filledColumns: string[] = [];
  const paymentStatusQueue: Array<string | null> = ['pending', 'unverified', 'unpaid', null];
  const orderStatusQueue: Array<string | null> = [
    'payment_pending',
    'pending',
    'order_placed',
    null,
  ];
  let paymentStatusIdx = paymentStatusQueue.indexOf(String(payload.payment_status));
  if (paymentStatusIdx < 0) paymentStatusIdx = 0;
  let orderStatusIdx = orderStatusQueue.indexOf(String(payload.status));
  if (orderStatusIdx < 0) orderStatusIdx = 0;

  for (let attempt = 0; attempt < 25; attempt++) {
    const { data, error } = await supabase
      .from('orders')
      .insert(payload)
      .select('*')
      .single();

    if (!error && data) {
      return data as Order;
    }

    const msg = error?.message || '';

    if (/orders_payment_status_check/i.test(msg)) {
      paymentStatusIdx += 1;
      if (paymentStatusIdx < paymentStatusQueue.length) {
        const nextVal = paymentStatusQueue[paymentStatusIdx];
        const nextPayload = { ...payload };
        if (nextVal === null) {
          delete nextPayload.payment_status;
        } else {
          nextPayload.payment_status = nextVal;
        }
        payload = nextPayload;
        continue;
      }
    }

    if (/orders_status_check/i.test(msg)) {
      orderStatusIdx += 1;
      if (orderStatusIdx < orderStatusQueue.length) {
        const nextVal = orderStatusQueue[orderStatusIdx];
        const nextPayload = { ...payload };
        if (nextVal === null) {
          delete nextPayload.status;
        } else {
          nextPayload.status = nextVal;
        }
        payload = nextPayload;
        continue;
      }
    }

    const missingCol = extractMissingOrderColumn(msg);
    if (missingCol && !strippedColumns.includes(missingCol)) {
      strippedColumns.push(missingCol);
      const nextPayload = { ...payload };
      delete nextPayload[missingCol];
      payload = nextPayload;
      continue;
    }

    const nullCol = extractNullConstraintOrderColumn(msg);
    if (nullCol && !filledColumns.includes(nullCol)) {
      filledColumns.push(nullCol);
      payload = {
        ...payload,
        [nullCol]: resolveLegacyOrderColumnValue(payload, nullCol),
      };
      continue;
    }

    throw new Error(msg || 'Failed to save order in Supabase.');
  }

  throw new Error('Unable to create order due to database schema mismatch.');
}
