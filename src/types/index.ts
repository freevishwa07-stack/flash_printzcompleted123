export type UserRole = 'customer' | 'admin';

export interface Address {
  id: string;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  postalCode: string;
  whatsapp?: string;
  isDefault?: boolean;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  avatar: string;
  addresses: Address[];
  created_at?: string;
  updated_at?: string;
}

export interface ProductSize {
  label: string;
  quantity?: number;
  price: number;
  mrp?: number;
}

export interface ProductFinish {
  name: string;
  description?: string;
  priceMultiplier?: number;
  extraPrice?: number;
}

export interface ProductReview {
  id: string;
  author: string;
  rating: number;
  comment: string;
  date: string;
  verifiedPurchase?: boolean;
}

export interface Product {
  id: string;
  slug: string;
  title: string;
  category: string;
  category_name: string;
  short_description: string;
  description: string;
  base_price: number;
  base_mrp: number;
  discount_percent: number;
  offer_tag: string;
  rating: number;
  review_count: number;
  images: string[];
  sizes: ProductSize[];
  finishes: ProductFinish[];
  tags: string[];
  in_stock: boolean;
  is_best_seller: boolean;
  is_new: boolean;
  is_customizable: boolean;
  features: string[];
  specifications: Record<string, string>;
  reviews_list: ProductReview[];
  created_at?: string;
  updated_at?: string;
}

export interface CartItem {
  cartItemId: string;
  productId: string;
  slug: string;
  title: string;
  image: string;
  sizeLabel: string;
  finishName: string;
  unitPrice: number;
  quantity: number;
  customArtworkUrl?: string;
  customNotes?: string;
}

export type OrderStatus =
  | 'payment_pending'
  | 'order_placed'
  | 'artwork_approved'
  | 'in_production'
  | 'quality_checked'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type PaymentStatus = 'paid' | 'pending' | 'unverified';

export interface OrderItem {
  productId: string;
  title: string;
  image?: string;
  sizeLabel: string;
  finishName: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  customArtworkUrl?: string;
  customNotes?: string;
}

export interface Order {
  id: string;
  order_number: string;
  user_id: string;
  customer_email: string;
  customer_name?: string;
  customer_phone?: string;
  whatsapp_number?: string;
  status: OrderStatus;
  items: OrderItem[];
  shipping_address: Address;
  delivery_speed: 'standard' | 'express';
  payment_method: string;
  payment_status: PaymentStatus;
  subtotal: number;
  discount: number;
  coupon_code: string;
  delivery_fee: number;
  tax: number;
  total_amount: number;
  tracking_number: string;
  courier_name: string;
  estimated_delivery: string;
  upi_transaction_id: string;
  payment_proof_url: string;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  razorpay_signature: string | null;
  cancelled_at: string | null;
  cancellation_reason: string;
  cancelled_by: string;
  created_at: string;
  updated_at?: string;
}

export interface CheckoutSessionResponse {
  sessionId: string;
  status: 'payment_pending';
  paymentStatus: 'unverified';
  currency: 'INR';
  subtotal: number;
  discount: number;
  couponCode: string;
  deliveryFee: number;
  tax: number;
  totalAmount: number;
  amountInPaise: number;
  upiIntentUrl: string;
  qrImagePath: string;
  paymentGateway: string;
  razorpayEnabled: boolean;
  razorpayTestMode?: boolean;
  razorpayKeyId?: string | null;
  razorpayOrderId: string | null;
  razorpayMessage?: string | null;
}
