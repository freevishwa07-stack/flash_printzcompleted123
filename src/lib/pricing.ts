import type { CartItem, Product } from '../types';

export function formatINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function computeVariantPrice(
  product: Product,
  sizeLabel?: string,
  finishName?: string
): number {
  const matchedSize = product.sizes.find((s) => s.label === sizeLabel) || product.sizes[0];
  const baseUnit = Number(matchedSize?.price ?? product.base_price ?? 0);
  const matchedFinish = product.finishes.find((f) => f.name === finishName) || product.finishes[0];
  const multiplier = Number(matchedFinish?.priceMultiplier ?? 1);
  const extra = Number(matchedFinish?.extraPrice ?? 0);
  return Math.max(1, Math.round(baseUnit * multiplier + extra));
}

export interface PromoEvaluation {
  valid: boolean;
  code: string;
  discount: number;
  freeShipping: boolean;
  message: string;
}

export function evaluatePromoCode(codeRaw: string, subtotal: number): PromoEvaluation {
  const code = codeRaw.trim().toUpperCase();
  if (!code) {
    return { valid: false, code: '', discount: 0, freeShipping: false, message: 'Enter a promo code.' };
  }
  if (code === 'FLASH20') {
    if (subtotal < 299) {
      return {
        valid: false,
        code,
        discount: 0,
        freeShipping: false,
        message: 'FLASH20 requires a minimum subtotal of ₹299.',
      };
    }
    return {
      valid: true,
      code,
      discount: Math.round(subtotal * 0.2),
      freeShipping: false,
      message: 'FLASH20 applied — 20% off your sticker order.',
    };
  }
  if (code === 'PRINT50') {
    if (subtotal < 399) {
      return {
        valid: false,
        code,
        discount: 0,
        freeShipping: false,
        message: 'PRINT50 requires a minimum subtotal of ₹399.',
      };
    }
    return {
      valid: true,
      code,
      discount: 50,
      freeShipping: false,
      message: 'PRINT50 applied — ₹50 instant discount.',
    };
  }
  if (code === 'FREESHIP') {
    return {
      valid: true,
      code,
      discount: 0,
      freeShipping: true,
      message: 'FREESHIP applied — free delivery unlocked.',
    };
  }
  if (code === 'BULK60') {
    if (subtotal < 1500) {
      return {
        valid: false,
        code,
        discount: 0,
        freeShipping: false,
        message: 'BULK60 requires a minimum subtotal of ₹1,500.',
      };
    }
    return {
      valid: true,
      code,
      discount: Math.round(subtotal * 0.3),
      freeShipping: false,
      message: 'BULK60 applied — 30% bulk studio savings.',
    };
  }

  return {
    valid: false,
    code,
    discount: 0,
    freeShipping: false,
    message: 'Invalid promo code. Try FLASH20, PRINT50, FREESHIP, or BULK60.',
  };
}

export function calculateCartTotals(
  items: CartItem[],
  couponCode: string,
  _deliverySpeed: 'standard' | 'express'
) {
  const subtotal = items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const promo = couponCode ? evaluatePromoCode(couponCode, subtotal) : null;
  const discount = promo?.valid ? promo.discount : 0;
  const discountedSubtotal = Math.max(0, subtotal - discount);

  const deliveryFee = 0;
  const tax = 0;
  const totalAmount = items.length === 0 ? 0 : Math.max(1, discountedSubtotal);

  return {
    subtotal,
    discount,
    appliedCoupon: promo?.valid ? promo.code : '',
    deliveryFee,
    tax,
    totalAmount,
  };
}
