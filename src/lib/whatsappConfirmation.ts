import { formatINR } from './pricing';
import type { Order } from '../types';

export interface OrderCustomerDetails {
  customerName: string;
  customerPhone: string;
  customerWhatsapp: string;
}

export function extractOrderCustomerDetails(order: Order): OrderCustomerDetails {
  const customerName = (
    order.customer_name ||
    order.shipping_address?.fullName ||
    order.customer_email ||
    'Customer'
  ).trim();

  const customerPhone = (
    order.customer_phone ||
    order.shipping_address?.phone ||
    ''
  ).trim();

  const customerWhatsapp = (
    order.whatsapp_number ||
    order.shipping_address?.whatsapp ||
    customerPhone
  ).trim();

  return {
    customerName: customerName || 'Customer',
    customerPhone,
    customerWhatsapp,
  };
}

export function formatOrderItemsSummary(order: Order): string {
  if (!Array.isArray(order.items) || order.items.length === 0) {
    return 'Flash Printz Order';
  }

  return order.items
    .map((item) => {
      const details = [
        item.sizeLabel,
        item.finishName && item.finishName !== 'Studio Standard' ? item.finishName : '',
      ]
        .filter(Boolean)
        .join(', ');

      return details
        ? `${item.title} (${details}) × ${item.quantity}`
        : `${item.title} × ${item.quantity}`;
    })
    .join(', ');
}

export function buildWhatsAppConfirmationMessage(order: Order): string {
  const { customerName } = extractOrderCustomerDetails(order);
  const orderId = order.order_number || order.id;
  const orderItems = formatOrderItemsSummary(order);
  const totalAmount = Number(order.total_amount || 0);

  const detailLines = [`📦 Order Details: ${orderItems}`];
  if (totalAmount > 0) {
    detailLines.push(`💰 Total Amount: ${formatINR(totalAmount)}`);
  }

  return [
    `Hi ${customerName}! 👋`,
    '',
    'Thank you for choosing Flash Printz!',
    '',
    `Your order #${orderId} has been successfully confirmed.`,
    '',
    ...detailLines,
    '',
    'We have received your order successfully. We will keep you updated about your order.',
    '',
    'Thank you for shopping with us! ❤️',
    '',
    '- Team Flash Printz',
  ].join('\n');
}

export function validateWhatsAppPhoneNumber(rawPhone: string): {
  valid: boolean;
  formattedDigits: string;
  error?: string;
} {
  const trimmed = rawPhone.trim();
  if (!trimmed) {
    return {
      valid: false,
      formattedDigits: '',
      error: 'Customer WhatsApp phone number is missing for this order.',
    };
  }

  let digits = trimmed.replace(/\D/g, '');
  if (!digits) {
    return {
      valid: false,
      formattedDigits: '',
      error: 'Customer WhatsApp phone number is invalid.',
    };
  }

  if (digits.length === 11 && digits.startsWith('0')) {
    digits = `91${digits.slice(1)}`;
  } else if (digits.length === 10) {
    digits = `91${digits}`;
  }

  if (/^0+$/.test(digits) || digits.length < 10 || digits.length > 15) {
    return {
      valid: false,
      formattedDigits: '',
      error: 'Please ensure the customer WhatsApp number has a valid 10 to 15 digit phone number.',
    };
  }

  const subscriberPart = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  if (/^(\d)\1+$/.test(subscriberPart)) {
    return {
      valid: false,
      formattedDigits: '',
      error: 'Customer WhatsApp phone number appears invalid.',
    };
  }

  return {
    valid: true,
    formattedDigits: digits,
  };
}

export function buildWhatsAppClickToChatUrl(formattedDigits: string, message: string): string {
  return `https://wa.me/${formattedDigits}?text=${encodeURIComponent(message)}`;
}
