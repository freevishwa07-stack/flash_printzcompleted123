import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { calculateCartTotals } from '../lib/pricing';
import { supabase } from '../lib/supabase';
import type {
  CartItem,
  Order,
  OrderStatus,
  Product,
  ProductReview,
} from '../types';
import { useAuth } from './AuthContext';

interface ToastState {
  id: number;
  message: string;
  type: 'success' | 'error' | 'info';
}

interface StoreContextValue {
  products: Product[];
  orders: Order[];
  customerCount: number;
  loadingProducts: boolean;
  loadingOrders: boolean;
  serviceKeyConfigured: boolean;
  schemaWarning: string | null;
  cart: CartItem[];
  wishlist: string[];
  isCartOpen: boolean;
  couponCode: string;
  deliverySpeed: 'standard' | 'express';
  cartCount: number;
  cartSubtotal: number;
  cartTotals: ReturnType<typeof calculateCartTotals>;
  toast: ToastState | null;
  showToast: (message: string, type?: 'success' | 'error' | 'info') => void;
  setIsCartOpen: (open: boolean) => void;
  setCouponCode: (code: string) => void;
  setDeliverySpeed: (speed: 'standard' | 'express') => void;
  addToCart: (item: Omit<CartItem, 'cartItemId'>) => void;
  updateCartQuantity: (cartItemId: string, quantity: number) => void;
  removeFromCart: (cartItemId: string) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => void;
  isWishlisted: (productId: string) => boolean;
  refreshProducts: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  createProduct: (product: Omit<Product, 'id' | 'created_at' | 'updated_at'>) => Promise<Product>;
  updateProduct: (id: string, updates: Partial<Product>) => Promise<Product>;
  deleteProduct: (id: string) => Promise<void>;
  deleteProducts: (ids: string[]) => Promise<void>;
  updateOrderStatus: (orderId: string, status: OrderStatus, extras?: Partial<Order>) => Promise<void>;
  cancelOrder: (orderId: string, reason: string) => Promise<void>;
  deleteOrder: (orderId: string) => Promise<void>;
  addProductReview: (productId: string, review: ProductReview) => Promise<void>;
}

const StoreContext = createContext<StoreContextValue | undefined>(undefined);

const CART_STORAGE_KEY = 'flash_printz_cart_v1';
const WISHLIST_STORAGE_KEY = 'flash_printz_wishlist_v1';
const LOCAL_REVIEWS_KEY = 'flash_printz_local_reviews_v1';

function readLocalReviewsMap(): Record<string, ProductReview[]> {
  try {
    const raw = localStorage.getItem(LOCAL_REVIEWS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, ProductReview[]>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveLocalReview(productId: string, review: ProductReview) {
  try {
    const map = readLocalReviewsMap();
    const existing = Array.isArray(map[productId]) ? map[productId] : [];
    map[productId] = [review, ...existing.filter((r) => r.id !== review.id)];
    localStorage.setItem(LOCAL_REVIEWS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function mergeLocalReviewsIntoProducts(list: Product[]): Product[] {
  const localMap = readLocalReviewsMap();
  return list.map((p) => {
    const extra = localMap[p.id];
    if (!Array.isArray(extra) || extra.length === 0) return p;
    const seen = new Set(p.reviews_list.map((r) => r.id));
    const missing = extra.filter((r) => !seen.has(r.id));
    if (missing.length === 0) return p;
    const merged = [...missing, ...p.reviews_list];
    const avg = merged.reduce((acc, r) => acc + r.rating, 0) / merged.length;
    return {
      ...p,
      reviews_list: merged,
      review_count: Math.max(p.review_count, merged.length),
      rating: Number(avg.toFixed(2)),
    };
  });
}

function isRealStoreProduct(row: Record<string, unknown>): boolean {
  const id = typeof row.id === 'string' ? row.id : '';
  if (/^11111111-1111-4111-8111-11111111110[1-8]$/.test(id)) return false;
  const images = Array.isArray(row.images) ? row.images : [];
  if (images.some((img) => typeof img === 'string' && img.startsWith('/src/assets/images/'))) {
    return false;
  }
  return true;
}

function isValidCartItem(item: CartItem): boolean {
  if (!item || typeof item !== 'object') return false;
  if (typeof item.productId !== 'string' || !item.productId) return false;
  if (/^11111111-1111-4111-8111-11111111110[1-8]$/.test(item.productId)) return false;
  if (typeof item.image === 'string' && item.image.startsWith('/src/assets/images/')) {
    return false;
  }
  return true;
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

function resolveLegacyProductValue(row: Record<string, unknown>, column: string): unknown {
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
  if (lower === 'is_active' || lower === 'active' || lower === 'published') return true;
  return '';
}

function fillLegacyColumn<T extends Record<string, unknown>>(input: T | T[], column: string): T | T[] {
  if (Array.isArray(input)) {
    return input.map((row) => ({
      ...row,
      [column]: resolveLegacyProductValue(row, column),
    }));
  }
  return {
    ...input,
    [column]: resolveLegacyProductValue(input, column),
  };
}

function stripColumn<T extends Record<string, unknown>>(input: T | T[], column: string): T | T[] {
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

function normalizeProduct(row: Record<string, unknown>): Product {
  const slug = String(row.slug ?? '');
  const rawImages = Array.isArray(row.images) ? (row.images as string[]).filter(Boolean) : [];
  const rawSizes = Array.isArray(row.sizes) ? (row.sizes as Product['sizes']) : [];
  const rawFinishes = Array.isArray(row.finishes) ? (row.finishes as Product['finishes']) : [];
  const fallbackImage =
    typeof row.image === 'string' && row.image
      ? row.image
      : typeof row.image_url === 'string' && row.image_url
      ? row.image_url
      : '';

  return {
    id: String(row.id ?? ''),
    slug,
    title: String(row.title || row.name || ''),
    category: String(row.category || 'die-cut-stickers'),
    category_name: String(row.category_name || 'Die-Cut Stickers'),
    short_description: String(row.short_description || ''),
    description: String(row.description || ''),
    base_price: Number(row.base_price ?? row.price ?? 0),
    base_mrp: Number(row.base_mrp ?? row.mrp ?? 0),
    discount_percent: Number(row.discount_percent ?? 0),
    offer_tag: String(row.offer_tag || ''),
    rating: Number(row.rating ?? 5),
    review_count: Number(row.review_count ?? 0),
    images: rawImages.length > 0 ? rawImages : fallbackImage ? [fallbackImage] : [],
    sizes:
      rawSizes.length > 0
        ? rawSizes
        : [{ label: 'Standard', quantity: 10, price: Number(row.base_price ?? row.price ?? 0) }],
    finishes:
      rawFinishes.length > 0
        ? rawFinishes
        : [
            { name: 'Velvet Matte', description: 'Zero-glare silky lamination', priceMultiplier: 1 },
            { name: 'Glossy Finish', description: 'High-contrast UV gloss', priceMultiplier: 1 },
          ],
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    in_stock: row.in_stock !== false,
    is_best_seller: Boolean(row.is_best_seller),
    is_new: Boolean(row.is_new),
    is_customizable: Boolean(row.is_customizable),
    features: Array.isArray(row.features) ? (row.features as string[]) : [],
    specifications:
      row.specifications && typeof row.specifications === 'object'
        ? (row.specifications as Record<string, string>)
        : {},
    reviews_list: Array.isArray(row.reviews_list) ? (row.reviews_list as ProductReview[]) : [],
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

function normalizeOrder(row: Record<string, unknown>): Order {
  const rawShipping =
    row.shipping_address && typeof row.shipping_address === 'object'
      ? (row.shipping_address as Partial<Order['shipping_address']> & {
          whatsapp?: string;
          whatsappNumber?: string;
        })
      : {};

  let parsedItems: Order['items'] = [];
  if (Array.isArray(row.items)) {
    parsedItems = row.items as Order['items'];
  } else if (typeof row.items === 'string' && row.items.trim().startsWith('[')) {
    try {
      const maybe = JSON.parse(row.items);
      if (Array.isArray(maybe)) parsedItems = maybe as Order['items'];
    } catch {
      parsedItems = [];
    }
  }

  if (parsedItems.length === 0 && (row.product_name || row.title || row.product_title)) {
    const qty = Number(row.quantity ?? row.qty ?? 1) || 1;
    const total = Number(row.total_amount ?? row.total ?? row.amount ?? 0) || 0;
    parsedItems = [
      {
        productId: String(row.product_id || 'order-item'),
        title: String(row.product_name || row.title || row.product_title || 'Custom Print Order'),
        image: String(row.artwork_url || row.image_url || row.image || ''),
        sizeLabel: String(row.size || row.print_size || 'Standard'),
        finishName: String(row.finish || row.print_type || 'Studio Standard'),
        quantity: qty,
        unitPrice: qty > 0 ? total / qty : total,
        lineTotal: total,
        customArtworkUrl: typeof row.artwork_url === 'string' ? row.artwork_url : undefined,
      },
    ];
  }

  const resolvedName = String(
    rawShipping.fullName || row.customer_name || row.full_name || row.name || ''
  );
  const resolvedPhone = String(
    rawShipping.phone || row.phone || row.customer_phone || row.mobile || ''
  );
  const resolvedWhatsapp = String(
    row.whatsapp_number ||
      row.whatsapp ||
      rawShipping.whatsapp ||
      rawShipping.whatsappNumber ||
      resolvedPhone
  );

  return {
    id: String(row.id ?? ''),
    order_number: String(row.order_number ?? ''),
    user_id: String(row.user_id ?? ''),
    customer_email: String(row.customer_email ?? row.email ?? ''),
    customer_name: resolvedName,
    customer_phone: resolvedPhone,
    whatsapp_number: resolvedWhatsapp,
    status: (row.status as OrderStatus) || 'payment_pending',
    items: parsedItems,
    shipping_address: {
      id: String(rawShipping.id ?? ''),
      label: String(rawShipping.label ?? 'Home'),
      fullName: resolvedName,
      phone: resolvedPhone,
      line1: String(rawShipping.line1 ?? row.address ?? row.delivery_address ?? ''),
      line2: typeof rawShipping.line2 === 'string' ? rawShipping.line2 : undefined,
      city: String(rawShipping.city ?? ''),
      state: String(rawShipping.state ?? ''),
      postalCode: String(rawShipping.postalCode ?? ''),
      whatsapp: resolvedWhatsapp || undefined,
    },
    delivery_speed: row.delivery_speed === 'express' ? 'express' : 'standard',
    payment_method: String(row.payment_method ?? 'upi'),
    payment_status:
      row.payment_status === 'paid' || row.payment_status === 'pending'
        ? row.payment_status
        : 'unverified',
    subtotal: Number(row.subtotal ?? 0),
    discount: Number(row.discount ?? 0),
    coupon_code: String(row.coupon_code ?? ''),
    delivery_fee: Number(row.delivery_fee ?? 0),
    tax: Number(row.tax ?? 0),
    total_amount: Number(row.total_amount ?? row.total ?? row.amount ?? 0),
    tracking_number: String(row.tracking_number ?? ''),
    courier_name: String(row.courier_name ?? ''),
    estimated_delivery: String(row.estimated_delivery ?? ''),
    upi_transaction_id: String(row.upi_transaction_id ?? ''),
    payment_proof_url: String(row.payment_proof_url ?? ''),
    razorpay_order_id: typeof row.razorpay_order_id === 'string' ? row.razorpay_order_id : null,
    razorpay_payment_id: typeof row.razorpay_payment_id === 'string' ? row.razorpay_payment_id : null,
    razorpay_signature: typeof row.razorpay_signature === 'string' ? row.razorpay_signature : null,
    cancelled_at: typeof row.cancelled_at === 'string' ? row.cancelled_at : null,
    cancellation_reason: String(row.cancellation_reason ?? ''),
    cancelled_by: String(row.cancelled_by ?? ''),
    created_at: String(row.created_at ?? new Date().toISOString()),
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const { user, adminToken, isAuthenticated, isAdmin } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [serviceKeyConfigured, setServiceKeyConfigured] = useState<boolean>(true);
  const [schemaWarning, setSchemaWarning] = useState<string | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customerCount, setCustomerCount] = useState<number>(0);
  const [loadingProducts, setLoadingProducts] = useState<boolean>(true);
  const [loadingOrders, setLoadingOrders] = useState<boolean>(false);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);
  const [couponCode, setCouponCode] = useState<string>('');
  const [deliverySpeed, setDeliverySpeed] = useState<'standard' | 'express'>('standard');
  const [toast, setToast] = useState<ToastState | null>(null);

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (!saved) return [];
      const parsed = JSON.parse(saved) as CartItem[];
      return Array.isArray(parsed) ? parsed.filter(isValidCartItem) : [];
    } catch {
      return [];
    }
  });

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (loadingProducts) return;
    const validIds = new Set(products.map((p) => p.id));
    setCart((prev) => {
      const filtered = prev.filter(
        (item) => isValidCartItem(item) && (item.productId === 'custom-studio' || validIds.has(item.productId))
      );
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [loadingProducts, products]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // ignore storage quota errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlist));
    } catch {
      // ignore storage quota errors
    }
  }, [wishlist]);

  const toastTimerRef = useRef<number | null>(null);
  const inFlightAdminRef = useRef<Promise<void> | null>(null);
  const inFlightProductsRef = useRef<Promise<void> | null>(null);
  const inFlightOrdersRef = useRef<Promise<void> | null>(null);
  const lastSyncAtRef = useRef<number>(0);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = useCallback((message: string, type: 'success' | 'error' | 'info' = 'success') => {
    const id = Date.now();
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id, message, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
      toastTimerRef.current = null;
    }, 3500);
  }, []);

  const callAdminStudio = useCallback(
    async <T,>(method: 'GET' | 'POST', body?: Record<string, unknown>): Promise<T> => {
      if (!adminToken) {
        throw new Error('Administrator security session required.');
      }
      const resp = await fetch('/api/admin/studio', {
        method,
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      const data = (await resp.json().catch(() => ({}))) as T & { error?: string };
      if (!resp.ok) {
        throw new Error(data.error || 'Admin studio request failed.');
      }
      return data;
    },
    [adminToken]
  );

  const refreshAdminStudio = useCallback(async () => {
    if (!adminToken) return;
    if (inFlightAdminRef.current) {
      return inFlightAdminRef.current;
    }

    const promise = (async () => {
      setLoadingProducts(true);
      setLoadingOrders(true);
      try {
        const data = await callAdminStudio<{
          serviceKeyConfigured?: boolean;
          dbError?: string | null;
          products?: Record<string, unknown>[];
          orders?: Record<string, unknown>[];
          customerCount?: number;
        }>('GET');

        setServiceKeyConfigured(Boolean(data.serviceKeyConfigured));
        setSchemaWarning(data.dbError || null);
        const fetchedProducts = Array.isArray(data.products)
          ? data.products.filter(isRealStoreProduct)
          : [];
        setProducts(mergeLocalReviewsIntoProducts(fetchedProducts.map(normalizeProduct)));

        const fetchedOrders = Array.isArray(data.orders) ? data.orders : [];
        setOrders(fetchedOrders.map(normalizeOrder));
        setCustomerCount(Number(data.customerCount ?? 0));
        lastSyncAtRef.current = Date.now();
      } catch (err) {
        console.error('Admin Studio fetch error:', err instanceof Error ? err.message : err);
      } finally {
        setLoadingProducts(false);
        setLoadingOrders(false);
        inFlightAdminRef.current = null;
      }
    })();

    inFlightAdminRef.current = promise;
    return promise;
  }, [adminToken, callAdminStudio]);

  const refreshProducts = useCallback(async () => {
    if (adminToken) {
      await refreshAdminStudio();
      return;
    }
    if (inFlightProductsRef.current) {
      return inFlightProductsRef.current;
    }

    const promise = (async () => {
      setLoadingProducts(true);
      try {
        if (supabase) {
          const { data, error } = await supabase
            .from('products')
            .select('*')
            .order('created_at', { ascending: false });

          if (!error && Array.isArray(data)) {
            setProducts(
              mergeLocalReviewsIntoProducts(
                data
                  .map((row) => row as Record<string, unknown>)
                  .filter(isRealStoreProduct)
                  .map(normalizeProduct)
              )
            );
            lastSyncAtRef.current = Date.now();
            return;
          }
        }

        // Server read-only fallback ensures public Vercel visitors always see live DB products
        const resp = await fetch('/api/products', {
          signal: AbortSignal.timeout(8000),
        }).catch(() => null);
        if (resp && resp.ok) {
          const payload = (await resp.json().catch(() => ({}))) as {
            products?: Record<string, unknown>[];
          };
          const rows = Array.isArray(payload.products)
            ? payload.products.filter(isRealStoreProduct)
            : [];
          setProducts(mergeLocalReviewsIntoProducts(rows.map(normalizeProduct)));
          lastSyncAtRef.current = Date.now();
          return;
        }

        setProducts([]);
      } finally {
        setLoadingProducts(false);
        inFlightProductsRef.current = null;
      }
    })();

    inFlightProductsRef.current = promise;
    return promise;
  }, [adminToken, refreshAdminStudio]);

  const refreshOrders = useCallback(async () => {
    if (adminToken) {
      await refreshAdminStudio();
      return;
    }

    if (!supabase || !isAuthenticated || !user) {
      setOrders([]);
      return;
    }

    if (inFlightOrdersRef.current) {
      return inFlightOrdersRef.current;
    }

    const promise = (async () => {
      setLoadingOrders(true);
      try {
        let query = supabase
          .from('orders')
          .select('*')
          .order('created_at', { ascending: false });

        if (!isAdmin) {
          query = query.eq('user_id', user.id);
        }

        const { data, error } = await query;
        if (error) {
          console.error('Orders fetch error:', error.message);
          return;
        }

        const normalizedOrders = (data || []).map((row) =>
          normalizeOrder(row as Record<string, unknown>)
        );

        if (isAdmin) {
          const { data: userRows, count } = await supabase
            .from('users')
            .select('id, name, phone, email', { count: 'exact' });
          setCustomerCount(count ?? (Array.isArray(userRows) ? userRows.length : 0));

          if (Array.isArray(userRows) && userRows.length > 0) {
            const userMap = new Map<string, { name?: string; phone?: string; email?: string }>();
            for (const u of userRows) {
              if (u && typeof u.id === 'string') {
                userMap.set(u.id, u);
              }
            }
            setOrders(
              normalizedOrders.map((ord) => {
                const matched = userMap.get(ord.user_id);
                if (!matched) return ord;
                const name = ord.customer_name || ord.shipping_address?.fullName || matched.name || '';
                const phone = ord.customer_phone || ord.shipping_address?.phone || matched.phone || '';
                const whatsapp = ord.whatsapp_number || phone;
                return {
                  ...ord,
                  customer_email: ord.customer_email || matched.email || '',
                  customer_name: name,
                  customer_phone: phone,
                  whatsapp_number: whatsapp,
                  shipping_address: {
                    ...ord.shipping_address,
                    fullName: ord.shipping_address?.fullName || name,
                    phone: ord.shipping_address?.phone || phone,
                  },
                };
              })
            );
            lastSyncAtRef.current = Date.now();
            return;
          }
        }

        setOrders(normalizedOrders);
        lastSyncAtRef.current = Date.now();
      } finally {
        setLoadingOrders(false);
        inFlightOrdersRef.current = null;
      }
    })();

    inFlightOrdersRef.current = promise;
    return promise;
  }, [adminToken, isAdmin, isAuthenticated, refreshAdminStudio, user]);

  useEffect(() => {
    if (adminToken) {
      void refreshAdminStudio();
      return;
    }
    void refreshProducts();
    void refreshOrders();
  }, [adminToken, refreshAdminStudio, refreshOrders, refreshProducts, user]);

  useEffect(() => {
    if (!supabase) return;

    let prodDebounce: number | null = null;
    let ordDebounce: number | null = null;

    const channel = supabase
      .channel('flash-printz-realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'products' },
        () => {
          if (Date.now() - lastSyncAtRef.current < 1500) return;
          if (prodDebounce !== null) window.clearTimeout(prodDebounce);
          prodDebounce = window.setTimeout(() => {
            void refreshProducts();
          }, 300);
        }
      );

    if (isAuthenticated) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => {
          if (Date.now() - lastSyncAtRef.current < 1500) return;
          if (ordDebounce !== null) window.clearTimeout(ordDebounce);
          ordDebounce = window.setTimeout(() => {
            void refreshOrders();
          }, 300);
        }
      );
    }

    channel.subscribe();

    return () => {
      if (prodDebounce !== null) window.clearTimeout(prodDebounce);
      if (ordDebounce !== null) window.clearTimeout(ordDebounce);
      void supabase?.removeChannel(channel);
    };
  }, [isAuthenticated, refreshOrders, refreshProducts]);

  const addToCart = useCallback(
    (item: Omit<CartItem, 'cartItemId'>) => {
      const safeQty = Math.max(1, Math.min(500, Math.floor(Number(item.quantity) || 1)));
      const cartItemId = `${item.productId}::${item.sizeLabel}::${item.finishName}::${item.customArtworkUrl || ''}`;
      setCart((prev) => {
        const existing = prev.find((c) => c.cartItemId === cartItemId);
        if (existing) {
          return prev.map((c) =>
            c.cartItemId === cartItemId
              ? { ...c, quantity: Math.min(500, c.quantity + safeQty) }
              : c
          );
        }
        return [...prev, { ...item, quantity: safeQty, cartItemId }];
      });
      showToast(`${item.title} added to cart.`, 'success');
    },
    [showToast]
  );

  const updateCartQuantity = useCallback((cartItemId: string, quantity: number) => {
    const safeQty = Math.floor(Number(quantity) || 0);
    if (safeQty <= 0) {
      setCart((prev) => prev.filter((c) => c.cartItemId !== cartItemId));
      return;
    }
    const clampedQty = Math.min(500, safeQty);
    setCart((prev) =>
      prev.map((c) => (c.cartItemId === cartItemId ? { ...c, quantity: clampedQty } : c))
    );
  }, []);

  const removeFromCart = useCallback((cartItemId: string) => {
    setCart((prev) => prev.filter((c) => c.cartItemId !== cartItemId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setCouponCode('');
  }, []);

  const toggleWishlist = useCallback(
    (productId: string) => {
      setWishlist((prev) => {
        const exists = prev.includes(productId);
        showToast(
          exists ? 'Removed from wishlist.' : 'Saved to wishlist.',
          'info'
        );
        return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
      });
    },
    [showToast]
  );

  const isWishlisted = useCallback(
    (productId: string) => wishlist.includes(productId),
    [wishlist]
  );

  const recordSchemaWarning = useCallback((strippedColumns?: string[]) => {
    if (!strippedColumns || strippedColumns.length === 0) return;
    setSchemaWarning(
      `Your Supabase products table is missing column(s): ${strippedColumns.join(
        ', '
      )}. Items were still synced, but run the updated supabase/schema.sql in Supabase SQL Editor to enable all fields.`
    );
  }, []);

  const createProduct = useCallback(
    async (productInput: Omit<Product, 'id' | 'created_at' | 'updated_at'>) => {
      if (adminToken) {
        const res = await callAdminStudio<{
          product: Record<string, unknown>;
          strippedColumns?: string[];
        }>('POST', {
          action: 'createProduct',
          product: productInput,
        });
        const created = normalizeProduct(res.product || {});
        await refreshAdminStudio();
        recordSchemaWarning(res.strippedColumns);
        return created;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      let payload: Record<string, unknown> = { ...productInput };
      const stripped: string[] = [];
      const filled: string[] = [];

      for (let attempt = 0; attempt < 30; attempt++) {
        const { data, error } = await supabase
          .from('products')
          .insert(payload)
          .select('*')
          .single();

        if (!error && data) {
          await refreshProducts();
          recordSchemaWarning(stripped);
          return normalizeProduct(data as Record<string, unknown>);
        }

        const missingCol = extractMissingProductColumn(error?.message);
        if (missingCol && !stripped.includes(missingCol)) {
          stripped.push(missingCol);
          payload = stripColumn(payload, missingCol) as Record<string, unknown>;
          continue;
        }

        const nullCol = extractNullConstraintProductColumn(error?.message);
        if (nullCol && !filled.includes(nullCol)) {
          filled.push(nullCol);
          payload = fillLegacyColumn(payload, nullCol) as Record<string, unknown>;
          continue;
        }

        throw new Error(error?.message || 'Failed to create product.');
      }

      throw new Error('Products table schema is out of sync. Please run supabase/schema.sql.');
    },
    [adminToken, callAdminStudio, recordSchemaWarning, refreshAdminStudio, refreshProducts]
  );

  const updateProduct = useCallback(
    async (id: string, updates: Partial<Product>) => {
      if (adminToken) {
        const res = await callAdminStudio<{
          product: Record<string, unknown>;
          strippedColumns?: string[];
        }>('POST', {
          action: 'updateProduct',
          id,
          updates,
        });
        const updated = normalizeProduct(res.product || {});
        await refreshAdminStudio();
        recordSchemaWarning(res.strippedColumns);
        return updated;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      let payload: Record<string, unknown> = { ...updates };
      const stripped: string[] = [];
      const filled: string[] = [];

      for (let attempt = 0; attempt < 30; attempt++) {
        const { data, error } = await supabase
          .from('products')
          .update(payload)
          .eq('id', id)
          .select('*')
          .single();

        if (!error && data) {
          await refreshProducts();
          recordSchemaWarning(stripped);
          return normalizeProduct(data as Record<string, unknown>);
        }

        const missingCol = extractMissingProductColumn(error?.message);
        if (missingCol && !stripped.includes(missingCol)) {
          stripped.push(missingCol);
          payload = stripColumn(payload, missingCol) as Record<string, unknown>;
          continue;
        }

        const nullCol = extractNullConstraintProductColumn(error?.message);
        if (nullCol && !filled.includes(nullCol)) {
          filled.push(nullCol);
          payload = fillLegacyColumn(payload, nullCol) as Record<string, unknown>;
          continue;
        }

        throw new Error(error?.message || 'Failed to update product.');
      }

      throw new Error('Products table schema is out of sync. Please run supabase/schema.sql.');
    },
    [adminToken, callAdminStudio, recordSchemaWarning, refreshAdminStudio, refreshProducts]
  );

  const deleteProduct = useCallback(
    async (id: string) => {
      if (adminToken) {
        await callAdminStudio('POST', {
          action: 'deleteProduct',
          id,
        });
        await refreshAdminStudio();
        return;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.from('products').delete().eq('id', id);
      if (error) throw new Error(error.message);
      await refreshProducts();
    },
    [adminToken, callAdminStudio, refreshAdminStudio, refreshProducts]
  );

  const deleteProducts = useCallback(
    async (ids: string[]) => {
      const cleanIds = Array.from(new Set(ids.map((id) => id.trim()).filter(Boolean)));
      if (cleanIds.length === 0) return;

      if (adminToken) {
        await callAdminStudio('POST', {
          action: 'deleteProducts',
          ids: cleanIds,
        });
        await refreshAdminStudio();
        return;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.from('products').delete().in('id', cleanIds);
      if (error) throw new Error(error.message);
      await refreshProducts();
    },
    [adminToken, callAdminStudio, refreshAdminStudio, refreshProducts]
  );

  const updateOrderStatus = useCallback(
    async (orderId: string, status: OrderStatus, extras?: Partial<Order>) => {
      const updates = { status, ...extras };

      if (adminToken) {
        await callAdminStudio('POST', {
          action: 'updateOrderStatus',
          orderId,
          updates,
        });
        await refreshAdminStudio();
        return;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase
        .from('orders')
        .update(updates)
        .eq('id', orderId);
      if (error) throw new Error(error.message);
      await refreshOrders();
    },
    [adminToken, callAdminStudio, refreshAdminStudio, refreshOrders]
  );

  const cancelOrder = useCallback(
    async (orderId: string, reason: string) => {
      const updates = {
        status: 'cancelled' as OrderStatus,
        cancelled_at: new Date().toISOString(),
        cancellation_reason: reason.trim() || 'Cancelled by customer',
        cancelled_by: isAdmin ? 'admin' : 'customer',
      };

      if (adminToken) {
        await callAdminStudio('POST', {
          action: 'updateOrderStatus',
          orderId,
          updates,
        });
        await refreshAdminStudio();
        return;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase
        .from('orders')
        .update(updates)
        .eq('id', orderId);
      if (error) throw new Error(error.message);
      await refreshOrders();
    },
    [adminToken, callAdminStudio, isAdmin, refreshAdminStudio, refreshOrders]
  );

  const deleteOrder = useCallback(
    async (orderId: string) => {
      if (adminToken) {
        await callAdminStudio('POST', {
          action: 'deleteOrder',
          orderId,
        });
        await refreshAdminStudio();
        return;
      }

      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.from('orders').delete().eq('id', orderId);
      if (error) throw new Error(error.message);
      await refreshOrders();
    },
    [adminToken, callAdminStudio, refreshAdminStudio, refreshOrders]
  );

  const addProductReview = useCallback(
    async (productId: string, review: ProductReview) => {
      const target = products.find((p) => p.id === productId);
      if (!target) return;
      const updatedReviews = [review, ...target.reviews_list];
      const nextCount = Math.max(target.review_count + 1, updatedReviews.length);
      const avg =
        updatedReviews.reduce((acc, r) => acc + r.rating, 0) / updatedReviews.length;

      saveLocalReview(productId, review);
      setProducts((prev) =>
        prev.map((p) =>
          p.id === productId
            ? {
                ...p,
                reviews_list: updatedReviews,
                review_count: nextCount,
                rating: Number(avg.toFixed(2)),
              }
            : p
        )
      );

      if (supabase) {
        try {
          await supabase
            .from('products')
            .update({
              reviews_list: updatedReviews,
              review_count: nextCount,
              rating: Number(avg.toFixed(2)),
            })
            .eq('id', productId);
        } catch {
          // Local review persistence already succeeded above
        }
      }
      showToast('Thank you for reviewing Flash Printz!', 'success');
    },
    [products, showToast]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartTotals = useMemo(
    () => calculateCartTotals(cart, couponCode, deliverySpeed),
    [cart, couponCode, deliverySpeed]
  );

  const contextValue = useMemo<StoreContextValue>(
    () => ({
      products,
      orders,
      customerCount,
      loadingProducts,
      loadingOrders,
      serviceKeyConfigured,
      schemaWarning,
      cart,
      wishlist,
      isCartOpen,
      couponCode,
      deliverySpeed,
      cartCount,
      cartSubtotal: cartTotals.subtotal,
      cartTotals,
      toast,
      showToast,
      setIsCartOpen,
      setCouponCode,
      setDeliverySpeed,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      refreshProducts,
      refreshOrders,
      createProduct,
      updateProduct,
      deleteProduct,
      deleteProducts,
      updateOrderStatus,
      cancelOrder,
      deleteOrder,
      addProductReview,
    }),
    [
      addProductReview,
      addToCart,
      cancelOrder,
      cart,
      cartCount,
      cartTotals,
      clearCart,
      couponCode,
      createProduct,
      customerCount,
      deleteOrder,
      deleteProduct,
      deleteProducts,
      deliverySpeed,
      isCartOpen,
      isWishlisted,
      loadingOrders,
      loadingProducts,
      orders,
      products,
      refreshOrders,
      refreshProducts,
      removeFromCart,
      schemaWarning,
      serviceKeyConfigured,
      showToast,
      toast,
      toggleWishlist,
      updateCartQuantity,
      updateOrderStatus,
      updateProduct,
      wishlist,
    ]
  );

  return <StoreContext.Provider value={contextValue}>{children}</StoreContext.Provider>;
}

export function useStore(): StoreContextValue {
  const ctx = useContext(StoreContext);
  if (!ctx) {
    throw new Error('useStore must be used inside StoreProvider.');
  }
  return ctx;
}
