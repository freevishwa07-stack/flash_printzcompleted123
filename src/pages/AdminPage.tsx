import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  IndianRupee,
  Layers,
  MessageCircle,
  Package,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { compressImageForUpload } from '../lib/imageCompression';
import { formatINR } from '../lib/pricing';
import { sanitizeFilename, uploadStorageFile } from '../lib/supabase';
import {
  buildWhatsAppClickToChatUrl,
  buildWhatsAppConfirmationMessage,
  extractOrderCustomerDetails,
  validateWhatsAppPhoneNumber,
} from '../lib/whatsappConfirmation';
import type { Order, Product, ProductSize } from '../types';

const CATEGORY_PRESETS = [
  { slug: 'die-cut-stickers', name: 'Die-Cut Stickers' },
  { slug: 'holographic-stickers', name: 'Holographic Stickers' },
  { slug: 'laptop-decals', name: 'Laptop Decals' },
  { slug: 'packaging-labels', name: 'Packaging Labels' },
  { slug: 'photo-prints', name: 'Photo Prints' },
  { slug: 'vinyl-sheets', name: 'Vinyl Sheets' },
  { slug: 'anime-pop-packs', name: 'Curated Packs' },
  { slug: 'business-merch', name: 'Business Merch' },
];

export default function AdminPage() {
  const { adminToken } = useAuth();
  const {
    products,
    orders,
    customerCount,
    serviceKeyConfigured,
    schemaWarning,
    refreshProducts,
    refreshOrders,
    createProduct,
    updateProduct,
    deleteProduct,
    deleteProducts,
    showToast,
  } = useStore();

  const [activeTab, setActiveTab] = useState<
    'overview' | 'post' | 'products' | 'orders' | 'categories'
  >('overview');

  // Product search / filter & delete selection
  const [prodSearch, setProdSearch] = useState('');
  const [prodCategoryFilter, setProdCategoryFilter] = useState('all');
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([]);
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState<
    | { mode: 'single'; product: Product }
    | { mode: 'bulk'; ids: string[] }
    | { mode: 'all' }
    | null
  >(null);
  const [deletingProducts, setDeletingProducts] = useState(false);

  // Order filter & WhatsApp Manage Order modal
  const [orderFilter, setOrderFilter] = useState<'all' | 'active' | 'cancelled'>('all');
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [whatsappMessage, setWhatsappMessage] = useState('');
  const [whatsappError, setWhatsappError] = useState('');
  const [whatsappOpened, setWhatsappOpened] = useState(false);

  // Add / Edit Product page state
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [categoryName, setCategoryName] = useState('');
  const [basePrice, setBasePrice] = useState(199);
  const [baseMrp, setBaseMrp] = useState(299);
  const [offerTag, setOfferTag] = useState('');
  const [discountPercent, setDiscountPercent] = useState(0);
  const [shortDesc, setShortDesc] = useState('');
  const [fullDesc, setFullDesc] = useState('');
  const [imageUrl, setImageUrl] = useState<string>('');
  const [imgPreviewError, setImgPreviewError] = useState(false);
  const [sizes, setSizes] = useState<ProductSize[]>([
    { label: '2" × 2" (10 Pack)', quantity: 10, price: 199, mrp: 299 },
  ]);
  const [newSizeLabel, setNewSizeLabel] = useState('');
  const [newSizeQty, setNewSizeQty] = useState(15);
  const [newSizePrice, setNewSizePrice] = useState(349);
  const [inStock, setInStock] = useState(true);
  const [isBestSeller, setIsBestSeller] = useState(false);
  const [isNew, setIsNew] = useState(true);
  const [isCustomizable, setIsCustomizable] = useState(true);
  const [uploadingProductImg, setUploadingProductImg] = useState(false);
  const [savingProduct, setSavingProduct] = useState(false);
  const [togglingStockId, setTogglingStockId] = useState<string | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});

  const markImageFailed = (url: string) => {
    if (!url) return;
    setFailedImageUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
  };

  useEffect(() => {
    if (!selectedOrder && !deleteConfirmTarget) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteConfirmTarget && !deletingProducts) {
        setDeleteConfirmTarget(null);
      } else if (selectedOrder) {
        setSelectedOrder(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [selectedOrder, deleteConfirmTarget, deletingProducts]);

  // KPIs
  const totalRevenue = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'cancelled')
        .reduce((sum, o) => sum + Number(o.total_amount || 0), 0),
    [orders]
  );

  const categoryCounts = useMemo(() => {
    const map = new Map<string, { slug: string; name: string; count: number }>();
    for (const p of products) {
      const existing = map.get(p.category);
      if (existing) {
        existing.count += 1;
      } else {
        map.set(p.category, { slug: p.category, name: p.category_name, count: 1 });
      }
    }
    return Array.from(map.values());
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return products.filter((p) => {
      if (prodCategoryFilter !== 'all' && p.category !== prodCategoryFilter) return false;
      if (q && !`${p.title} ${p.category_name}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [prodCategoryFilter, prodSearch, products]);

  const allFilteredSelected =
    filteredProducts.length > 0 &&
    filteredProducts.every((p) => selectedProductIds.includes(p.id));

  const toggleSelectProduct = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredProducts.map((p) => p.id);
    if (allFilteredSelected) {
      setSelectedProductIds((prev) => prev.filter((id) => !filteredIds.includes(id)));
    } else {
      setSelectedProductIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'cancelled') return orders.filter((o) => o.status === 'cancelled');
    if (orderFilter === 'active') return orders.filter((o) => o.status !== 'cancelled');
    return orders;
  }, [orderFilter, orders]);

  const openCreateModal = () => {
    setEditingProductId(null);
    setTitle('');
    setCategoryName('');
    setBasePrice(199);
    setBaseMrp(299);
    setOfferTag('');
    setDiscountPercent(0);
    setShortDesc('');
    setFullDesc('');
    setImageUrl('');
    setImgPreviewError(false);
    setSizes([{ label: '2" × 2" (10 Pack)', quantity: 10, price: 199, mrp: 299 }]);
    setInStock(true);
    setIsBestSeller(false);
    setIsNew(true);
    setIsCustomizable(true);
    setActiveTab('post');
  };

  const openEditModal = (product: Product) => {
    setEditingProductId(product.id);
    setTitle(product.title);
    setCategoryName(product.category_name || product.category || '');
    setBasePrice(product.base_price);
    setBaseMrp(product.base_mrp || product.base_price);
    setOfferTag(product.offer_tag || '');
    setDiscountPercent(product.discount_percent || 0);
    setShortDesc(product.short_description);
    setFullDesc(product.description);
    setImageUrl(product.images[0] || '');
    setImgPreviewError(false);
    setSizes(
      product.sizes.length > 0
        ? product.sizes
        : [{ label: 'Standard', quantity: 10, price: product.base_price }]
    );
    setInStock(product.in_stock !== false);
    setIsBestSeller(product.is_best_seller);
    setIsNew(product.is_new);
    setIsCustomizable(product.is_customizable);
    setActiveTab('post');
  };

  const blobToBase64 = (blob: Blob): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = result.indexOf(',');
        resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(blob);
    });

  const handleProductImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProductImg(true);
    try {
      const compressed = await compressImageForUpload(file, 1400, 0.84);
      const cleanName = sanitizeFilename(file.name.replace(/\.[^.]+$/, ''));

      if (adminToken) {
        const base64Data = await blobToBase64(compressed.blob);
        const resp = await fetch('/api/admin/studio', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${adminToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            action: 'uploadProductImage',
            filename: `${cleanName}.${compressed.extension}`,
            contentType: compressed.contentType,
            base64Data,
          }),
        });
        const data = (await resp.json().catch(() => ({}))) as {
          publicUrl?: string;
          error?: string;
        };
        if (!resp.ok || !data.publicUrl) {
          throw new Error(data.error || 'Image upload failed.');
        }
        setImageUrl(data.publicUrl);
      } else {
        const objectPath = `products/${Date.now()}-${cleanName}.${compressed.extension}`;
        const publicUrl = await uploadStorageFile(
          compressed.blob,
          objectPath,
          compressed.contentType
        );
        setImageUrl(publicUrl);
      }

      setImgPreviewError(false);
      showToast('Product image uploaded to Supabase Storage.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Image upload failed.', 'error');
    } finally {
      setUploadingProductImg(false);
      e.target.value = '';
    }
  };

  const handleAddSizeRow = () => {
    if (!newSizeLabel.trim()) return;
    setSizes((prev) => [
      ...prev,
      {
        label: newSizeLabel.trim(),
        quantity: Math.max(1, Number(newSizeQty) || 1),
        price: Math.max(1, Number(newSizePrice) || basePrice),
      },
    ]);
    setNewSizeLabel('');
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const cleanCatName = categoryName.trim();
    if (!cleanCatName) {
      showToast('Please enter a product category.', 'error');
      return;
    }
    if (!imageUrl.trim()) {
      showToast('Please upload a sticker image or paste a valid image URL.', 'error');
      return;
    }

    setSavingProduct(true);
    try {
      const matchedCat = CATEGORY_PRESETS.find(
        (c) =>
          c.name.toLowerCase() === cleanCatName.toLowerCase() ||
          c.slug.toLowerCase() === cleanCatName.toLowerCase()
      );
      const resolvedCatSlug = matchedCat?.slug || sanitizeFilename(cleanCatName) || 'custom-category';
      const resolvedCatName = matchedCat?.name || cleanCatName;
      const slugBase = sanitizeFilename(title).slice(0, 56) || 'sticker-pack';
      const slug = editingProductId ? undefined : `${slugBase}-${Date.now().toString().slice(-4)}`;
      const existingProduct = editingProductId
        ? products.find((p) => p.id === editingProductId)
        : undefined;

      const payload = {
        ...(slug ? { slug } : {}),
        title: title.trim(),
        category: resolvedCatSlug,
        category_name: resolvedCatName,
        short_description: shortDesc.trim(),
        description: fullDesc.trim() || shortDesc.trim(),
        base_price: Number(basePrice) || 199,
        base_mrp: Number(baseMrp) || Number(basePrice) || 299,
        discount_percent: Number(discountPercent) || 0,
        offer_tag: offerTag.trim(),
        rating: existingProduct ? existingProduct.rating : 5,
        review_count: existingProduct ? existingProduct.review_count : 0,
        images: [imageUrl.trim()],
        sizes: sizes.length > 0 ? sizes : [{ label: 'Standard', quantity: 10, price: Number(basePrice) }],
        finishes: [
          { name: 'Velvet Matte', description: 'Zero-glare silky lamination', priceMultiplier: 1 },
          { name: 'Glossy Finish', description: 'High-contrast UV gloss', priceMultiplier: 1 },
          { name: 'Holographic Rainbow', description: 'Prismatic rainbow foil', priceMultiplier: 1.25 },
        ],
        tags: [resolvedCatSlug, 'flash-printz'],
        in_stock: inStock,
        is_best_seller: isBestSeller,
        is_new: isNew,
        is_customizable: isCustomizable,
        features: [],
        specifications: {},
        reviews_list: existingProduct ? existingProduct.reviews_list : [],
      };

      if (editingProductId) {
        await updateProduct(editingProductId, payload);
        showToast('Product updated in Supabase.', 'success');
      } else {
        await createProduct(payload as Omit<Product, 'id' | 'created_at' | 'updated_at'>);
        showToast('New sticker product published to Customer Store!', 'success');
      }

      setEditingProductId(null);
      setActiveTab('products');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save product.', 'error');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleToggleStock = async (product: Product) => {
    setTogglingStockId(product.id);
    try {
      const nextStock = !product.in_stock;
      await updateProduct(product.id, { in_stock: nextStock });
      showToast(
        `${product.title} marked ${nextStock ? 'In Stock' : 'Out of Stock'}.`,
        'info'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update availability.', 'error');
    } finally {
      setTogglingStockId(null);
    }
  };

  const handleDeleteProduct = (product: Product) => {
    setDeleteConfirmTarget({ mode: 'single', product });
  };

  const handleConfirmDelete = async () => {
    if (!deleteConfirmTarget || deletingProducts) return;
    setDeletingProducts(true);
    try {
      if (deleteConfirmTarget.mode === 'single') {
        const targetId = deleteConfirmTarget.product.id;
        await deleteProduct(targetId);
        setSelectedProductIds((prev) => prev.filter((id) => id !== targetId));
        showToast(`Deleted "${deleteConfirmTarget.product.title}".`, 'info');
      } else {
        const idsToDelete =
          deleteConfirmTarget.mode === 'all'
            ? products.map((p) => p.id)
            : deleteConfirmTarget.ids;
        await deleteProducts(idsToDelete);
        setSelectedProductIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
        showToast(
          `Deleted ${idsToDelete.length} product${idsToDelete.length === 1 ? '' : 's'} from catalog.`,
          'info'
        );
      }
      setDeleteConfirmTarget(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Delete failed.', 'error');
    } finally {
      setDeletingProducts(false);
    }
  };

  const openOrderModal = (order: Order) => {
    setSelectedOrder(order);
    setWhatsappMessage(buildWhatsAppConfirmationMessage(order));
    setWhatsappError('');
    setWhatsappOpened(false);
  };

  const handleSendWhatsAppConfirmation = () => {
    if (!selectedOrder) return;
    setWhatsappError('');
    setWhatsappOpened(false);

    const { customerWhatsapp } = extractOrderCustomerDetails(selectedOrder);
    const validation = validateWhatsAppPhoneNumber(customerWhatsapp);
    if (!validation.valid) {
      const msg = validation.error || 'Customer WhatsApp phone number is invalid.';
      setWhatsappError(msg);
      showToast(msg, 'error');
      return;
    }

    const messageText = whatsappMessage.trim();
    if (!messageText) {
      const msg = 'Please enter a WhatsApp order confirmation message.';
      setWhatsappError(msg);
      showToast(msg, 'error');
      return;
    }

    const waUrl = buildWhatsAppClickToChatUrl(validation.formattedDigits, messageText);
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    link.remove();

    setWhatsappOpened(true);
    showToast(
      'WhatsApp opened with your order confirmation message. Please click Send in WhatsApp to notify the customer.',
      'success'
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      {/* Dark Gradient Studio Banner */}
      <section className="rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-brand-950 text-white p-6 sm:p-8 border border-slate-800 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-amber-400">Administrator Console</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            Flash Printz Business Studio
          </h1>
          <p className="text-sm text-slate-300">
            Manage live catalog products, custom artwork orders, and UPI payment confirmations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={openCreateModal}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-brand-600 to-electric-pink hover:opacity-95 text-white text-xs font-bold inline-flex items-center gap-2 shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>+ Post New Sticker / Photo</span>
          </button>

          <Link
            to="/"
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-white text-xs font-semibold inline-flex items-center gap-2"
          >
            <ExternalLink className="w-4 h-4" />
            <span>View Customer Store</span>
          </Link>
        </div>
      </section>

      {adminToken && !serviceKeyConfigured && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Server Service Role Key Not Configured</p>
            <p>
              You entered Business Studio directly via your Admin Security Key. Add{' '}
              <code>SUPABASE_SERVICE_ROLE_KEY</code> to your server environment variables to load
              live customer orders and publish catalog edits to Supabase.
            </p>
          </div>
        </div>
      )}

      {schemaWarning && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Supabase Database Action Needed</p>
            <p>{schemaWarning}</p>
          </div>
        </div>
      )}

      {/* 4 KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Sales Revenue</span>
            <IndianRupee className="w-4 h-4 text-emerald-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">
            {formatINR(totalRevenue)}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Total Orders Placed</span>
            <ShoppingBag className="w-4 h-4 text-brand-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{orders.length}</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Active Catalog Products</span>
            <Package className="w-4 h-4 text-indigo-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{products.length}</p>
        </div>

        <div className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>Registered Customers</span>
            <Users className="w-4 h-4 text-amber-600" />
          </div>
          <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{customerCount}</p>
        </div>
      </section>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'overview', label: 'Overview' },
            { id: 'post', label: 'Post New Sticker' },
            { id: 'products', label: `Products (${products.length})` },
            { id: 'orders', label: `Orders (${orders.length})` },
            { id: 'categories', label: 'Categories' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              if (t.id === 'post') {
                openCreateModal();
              } else {
                setActiveTab(t.id);
              }
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors ${
              activeTab === t.id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {activeTab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="rounded-3xl bg-white border border-slate-200/80 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Recent Customer Orders</h2>
              <button
                type="button"
                onClick={() => setActiveTab('orders')}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                Manage All
              </button>
            </div>
            {orders.length === 0 ? (
              <p className="text-sm text-slate-500">No orders placed yet.</p>
            ) : (
              <div className="space-y-3">
                {orders.slice(0, 5).map((o) => (
                  <div
                    key={o.id}
                    className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900">
                        #{o.order_number} · {o.shipping_address?.fullName || o.customer_email}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {o.status} · payment: {o.payment_status}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => openOrderModal(o)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-800 hover:border-brand-500 tabular-nums shrink-0"
                    >
                      {o.total_amount > 0 ? formatINR(o.total_amount) : 'Custom Studio'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-3xl bg-white border border-slate-200/80 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Top Catalog Items</h2>
              <button
                type="button"
                onClick={() => setActiveTab('products')}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                Manage Catalog
              </button>
            </div>
            {products.length === 0 ? (
              <p className="text-sm text-slate-500">
                No products published yet. Use Post New Sticker to add your first sticker product.
              </p>
            ) : (
              <div className="space-y-3">
                {products.slice(0, 5).map((p) => (
                  <div
                    key={p.id}
                    className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center gap-3"
                  >
                    {p.images[0] && !failedImageUrls[p.images[0]] ? (
                      <img
                        src={p.images[0]}
                        alt={p.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() => markImageFailed(p.images[0])}
                        className="w-12 h-12 rounded-xl object-cover bg-white shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                        <Package className="w-4 h-4" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{p.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {p.category_name} · {p.in_stock ? 'In Stock' : 'Out of Stock'}
                      </p>
                    </div>
                    <span className="text-xs font-extrabold text-brand-700 tabular-nums">
                      {formatINR(p.base_price)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Products Table Tab */}
      {activeTab === 'products' && (
        <div className="rounded-3xl bg-white border border-slate-200/80 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 w-full sm:w-auto">
              <div className="relative flex-1 min-w-[200px] sm:max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={prodSearch}
                  onChange={(e) => setProdSearch(e.target.value)}
                  placeholder="Search catalog..."
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs"
                />
              </div>
              <select
                value={prodCategoryFilter}
                onChange={(e) => setProdCategoryFilter(e.target.value)}
                className="w-full sm:w-auto rounded-xl border border-slate-200 px-3 py-2 text-xs bg-white"
              >
                <option value="all">All Categories</option>
                {categoryCounts.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {selectedProductIds.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setDeleteConfirmTarget({ mode: 'bulk', ids: selectedProductIds })
                  }
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Selected ({selectedProductIds.length})</span>
                </button>
              )}
              {products.length > 0 && (
                <button
                  type="button"
                  onClick={() => setDeleteConfirmTarget({ mode: 'all' })}
                  className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete All</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshProducts()}
                className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
              <button
                type="button"
                onClick={openCreateModal}
                className="px-3.5 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Product</span>
              </button>
            </div>
          </div>

          {filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-200 p-10 text-center space-y-3">
              <Package className="w-8 h-8 text-slate-400 mx-auto" />
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {products.length === 0 ? 'Catalog is currently empty' : 'No matching products'}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {products.length === 0
                    ? 'Add your first real sticker product with your own photo to show it on the Customer Website.'
                    : 'Try clearing your search or category filter.'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={openCreateModal}
                  className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Post New Sticker / Photo</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-3 pr-3 w-8">
                      <input
                        type="checkbox"
                        checked={allFilteredSelected}
                        onChange={toggleSelectAllFiltered}
                        aria-label="Select all visible products"
                        className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                      />
                    </th>
                    <th className="py-3 pr-4">Product</th>
                    <th className="py-3 pr-4">Category</th>
                    <th className="py-3 pr-4">Base Rate</th>
                    <th className="py-3 pr-4">Sizes</th>
                    <th className="py-3 pr-4">Availability</th>
                    <th className="py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProducts.map((p) => {
                    const isChecked = selectedProductIds.includes(p.id);
                    return (
                      <tr
                        key={p.id}
                        className={`hover:bg-slate-50/60 ${isChecked ? 'bg-rose-50/40' : ''}`}
                      >
                        <td className="py-3 pr-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSelectProduct(p.id)}
                            aria-label={`Select ${p.title}`}
                            className="w-4 h-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                          />
                        </td>
                        <td className="py-3 pr-4">
                          <div className="flex items-center gap-3">
                            {p.images[0] && !failedImageUrls[p.images[0]] ? (
                              <img
                                src={p.images[0]}
                                alt={p.title}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={() => markImageFailed(p.images[0])}
                                className="w-11 h-11 rounded-xl object-cover bg-slate-100 shrink-0"
                              />
                            ) : (
                              <div className="w-11 h-11 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
                                <Package className="w-4 h-4" />
                              </div>
                            )}
                            <div>
                              <p className="font-bold text-slate-900">{p.title}</p>
                              <p className="text-[11px] text-slate-500">
                                {p.offer_tag || 'Standard'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{p.category_name}</td>
                        <td className="py-3 pr-4 font-bold text-slate-900 tabular-nums">
                          {formatINR(p.base_price)}
                        </td>
                        <td className="py-3 pr-4 text-slate-600 tabular-nums">
                          {p.sizes.length} pack{p.sizes.length === 1 ? '' : 's'}
                        </td>
                        <td className="py-3 pr-4">
                          <button
                            type="button"
                            disabled={togglingStockId === p.id}
                            onClick={() => void handleToggleStock(p)}
                            title="Click to toggle stock availability"
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                              p.in_stock
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                                : 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                            }`}
                          >
                            {togglingStockId === p.id
                              ? 'Updating...'
                              : p.in_stock
                              ? 'In Stock'
                              : 'Out of Stock'}
                          </button>
                        </td>
                        <td className="py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Link
                              to={`/product/${p.slug}`}
                              aria-label={`View ${p.title}`}
                              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-brand-600"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => openEditModal(p)}
                              aria-label={`Edit ${p.title}`}
                              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-indigo-600"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p)}
                              aria-label={`Delete ${p.title}`}
                              className="p-2 rounded-lg border border-slate-200 text-slate-600 hover:text-rose-600 hover:border-rose-200 hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Orders Tab */}
      {activeTab === 'orders' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1.5 p-1 rounded-xl bg-white border border-slate-200">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'active', label: 'Active' },
                  { id: 'cancelled', label: 'Cancelled' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setOrderFilter(f.id)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold ${
                    orderFilter === f.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void refreshOrders()}
              className="px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Orders</span>
            </button>
          </div>

          {filteredOrders.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200/80 p-10 text-center text-sm text-slate-500">
              No orders in this filter view.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => {
                const phoneDigits = (order.shipping_address?.phone || '').replace(/\D/g, '');
                const waRefundUrl = `https://wa.me/${
                  phoneDigits || '917708750906'
                }?text=${encodeURIComponent(
                  `Hi ${order.shipping_address?.fullName || ''}, regarding refund for cancelled Flash Printz Order #${order.order_number}.`
                )}`;

                return (
                  <div
                    key={order.id}
                    className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5">
                          <h3 className="text-base font-extrabold text-slate-900">
                            Order #{order.order_number}
                          </h3>
                          <span className="text-xs font-semibold text-brand-700">
                            {order.status}
                          </span>
                          <span className="text-xs text-slate-500">
                            · payment: {order.payment_status}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {order.shipping_address?.fullName} · {order.shipping_address?.phone} ·{' '}
                          {order.customer_email}
                        </p>
                        <p className="text-xs text-slate-500">
                          {order.shipping_address?.line1}, {order.shipping_address?.city},{' '}
                          {order.shipping_address?.state} - {order.shipping_address?.postalCode}
                        </p>
                        {order.upi_transaction_id && (
                          <p className="text-xs font-semibold text-indigo-700">
                            UTR Reference: {order.upi_transaction_id}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-col items-end gap-2">
                        {order.total_amount > 0 && (
                          <span className="text-xl font-extrabold text-slate-900 tabular-nums">
                            {formatINR(order.total_amount)}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openOrderModal(order)}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                        >
                          Manage Order
                        </button>
                      </div>
                    </div>

                    {order.status === 'cancelled' && (
                      <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900">
                        <div className="flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold">Cancellation Alert</p>
                            <p>
                              Reason: {order.cancellation_reason || 'No reason provided'} (by{' '}
                              {order.cancelled_by || 'customer'})
                            </p>
                          </div>
                        </div>
                        <a
                          href={waRefundUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp Refund</span>
                        </a>
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {order.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="p-3 rounded-2xl bg-slate-50 border border-slate-200/70 flex items-center gap-3"
                        >
                          {(() => {
                            const thumb = item.customArtworkUrl || item.image || '';
                            if (!thumb || failedImageUrls[thumb]) {
                              return (
                                <div className="w-12 h-12 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                                  <Package className="w-4 h-4" />
                                </div>
                              );
                            }
                            return (
                              <img
                                src={thumb}
                                alt={item.title}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={() => markImageFailed(thumb)}
                                className="w-12 h-12 rounded-xl object-cover bg-white border border-slate-200 shrink-0"
                              />
                            );
                          })()}
                          <div className="flex-1 min-w-0 text-xs">
                            <p className="font-bold text-slate-900 truncate">{item.title}</p>
                            <p className="text-slate-500">
                              {item.sizeLabel} · {item.finishName} × {item.quantity}
                            </p>
                          </div>
                          {item.customArtworkUrl && (
                            <a
                              href={item.customArtworkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              className="p-2 rounded-lg bg-white border border-slate-200 text-brand-700 hover:bg-brand-50 shrink-0"
                              title="Download artwork"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      ))}
                    </div>

                    {order.payment_proof_url && (
                      <div className="flex items-center gap-2 text-xs">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                        <a
                          href={order.payment_proof_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-brand-700 hover:underline"
                        >
                          View Uploaded UPI Payment Proof
                        </a>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Categories Tab */}
      {activeTab === 'categories' && (
        categoryCounts.length === 0 ? (
          <div className="rounded-3xl bg-white border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
            Categories will appear here as soon as you publish sticker products.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {categoryCounts.map((cat) => (
              <div
                key={cat.slug}
                className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-2"
              >
                <Layers className="w-5 h-5 text-brand-600" />
                <h3 className="text-sm font-bold text-slate-900">{cat.name}</h3>
                <p className="text-xs text-slate-500 tabular-nums">
                  {cat.count} product{cat.count === 1 ? '' : 's'}
                </p>
              </div>
            ))}
          </div>
        )
      )}

      {/* Post / Edit Sticker Page Tab */}
      {activeTab === 'post' && (
        <section className="rounded-3xl bg-white border border-slate-200/80 p-6 sm:p-8 shadow-sm space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-xl font-extrabold text-slate-900">
                {editingProductId ? 'Edit Sticker / Print Product' : 'Post New Sticker / Photo'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Configure pricing packs, full specifications, and upload your product image.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setEditingProductId(null);
                setActiveTab('products');
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-50"
            >
              Back to Products
            </button>
          </div>

          <form onSubmit={handleSaveProduct} className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Product Details */}
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Product Title
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder="Cyberpunk Holo Sticker Pack"
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Category
                    </label>
                    <input
                      type="text"
                      required
                      list="admin-category-suggestions"
                      value={categoryName}
                      onChange={(e) => setCategoryName(e.target.value)}
                      placeholder="e.g. Die-Cut Stickers, Wall Decals..."
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:border-brand-500"
                    />
                    <datalist id="admin-category-suggestions">
                      {Array.from(
                        new Set([
                          ...categoryCounts.map((c) => c.name),
                          ...CATEGORY_PRESETS.map((c) => c.name),
                        ])
                      ).map((name) => (
                        <option key={name} value={name} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Selling Rate (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={basePrice}
                      onChange={(e) => setBasePrice(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      MRP (₹)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={baseMrp}
                      onChange={(e) => setBaseMrp(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Offer %
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={90}
                      value={discountPercent}
                      onChange={(e) => setDiscountPercent(Number(e.target.value))}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm tabular-nums focus:outline-none focus:border-brand-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Offer Tag
                    </label>
                    <input
                      type="text"
                      value={offerTag}
                      onChange={(e) => setOfferTag(e.target.value)}
                      placeholder="30% OFF"
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:border-brand-500"
                    />
                  </div>
                </div>

                {/* Size + Quantity + Rate Builder */}
                <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 space-y-3">
                  <p className="text-xs font-bold text-slate-800">Sizes &amp; Pack Rates</p>
                  <div className="space-y-1.5">
                    {sizes.map((sz, idx) => (
                      <div
                        key={sz.label + idx}
                        className="flex items-center justify-between gap-2 text-xs bg-white px-3 py-2 rounded-xl border border-slate-200"
                      >
                        <span className="font-semibold text-slate-800">{sz.label}</span>
                        <div className="flex items-center gap-3">
                          <span className="tabular-nums font-bold text-brand-700">
                            {formatINR(sz.price)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setSizes((prev) => prev.filter((_, i) => i !== idx))}
                            className="text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={newSizeLabel}
                      onChange={(e) => setNewSizeLabel(e.target.value)}
                      placeholder='Label e.g. 3" × 3" (15 Pack)'
                      className="col-span-6 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs"
                    />
                    <input
                      type="number"
                      value={newSizeQty}
                      onChange={(e) => setNewSizeQty(Number(e.target.value))}
                      placeholder="Qty"
                      className="col-span-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs tabular-nums"
                    />
                    <input
                      type="number"
                      value={newSizePrice}
                      onChange={(e) => setNewSizePrice(Number(e.target.value))}
                      placeholder="₹"
                      className="col-span-2 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs tabular-nums"
                    />
                    <button
                      type="button"
                      onClick={handleAddSizeRow}
                      className="col-span-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                    >
                      Add
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Short Description
                  </label>
                  <input
                    type="text"
                    value={shortDesc}
                    onChange={(e) => setShortDesc(e.target.value)}
                    placeholder="Concise 1-line summary for product cards..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Description
                  </label>
                  <textarea
                    rows={4}
                    value={fullDesc}
                    onChange={(e) => setFullDesc(e.target.value)}
                    placeholder="Detailed material information, durability ratings, laser cutting specifications..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:outline-none focus:border-brand-500"
                  />
                </div>

                <div className="flex flex-wrap gap-5 pt-1 text-xs font-semibold text-slate-800">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={inStock}
                      onChange={(e) => setInStock(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-600"
                    />
                    <span>Available (In Stock)</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isBestSeller}
                      onChange={(e) => setIsBestSeller(e.target.checked)}
                      className="w-4 h-4 rounded accent-brand-600"
                    />
                    <span className="inline-flex items-center gap-1">
                      Mark Best Seller <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400" />
                    </span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isNew}
                      onChange={(e) => setIsNew(e.target.checked)}
                      className="w-4 h-4 rounded accent-brand-600"
                    />
                    <span>Mark New Release</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isCustomizable}
                      onChange={(e) => setIsCustomizable(e.target.checked)}
                      className="w-4 h-4 rounded accent-brand-600"
                    />
                    <span>Customizable Artwork</span>
                  </label>
                </div>
              </div>

              {/* Right Column: Visual Image Preview, Device Upload & URL */}
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-1.5">
                    Sticker / Print Image Preview
                  </p>
                  <div className="relative aspect-[4/3] w-full rounded-2xl border border-dashed border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center">
                    {imageUrl.trim() ? (
                      <img
                        src={imageUrl.trim()}
                        alt={title || 'Product preview'}
                        referrerPolicy="no-referrer"
                        onLoad={() => setImgPreviewError(false)}
                        onError={() => setImgPreviewError(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="p-6 text-center space-y-2 text-slate-500">
                        <Upload className="w-7 h-7 mx-auto text-brand-500" />
                        <p className="text-xs font-bold text-slate-700">No product image selected</p>
                        <p className="text-[11px]">
                          Upload a sticker photo from your device or paste an image URL below.
                        </p>
                      </div>
                    )}
                    {imgPreviewError && imageUrl.trim() && (
                      <div className="absolute inset-0 bg-slate-900/75 text-white p-4 flex flex-col items-center justify-center text-center text-xs space-y-1">
                        <p className="font-bold">Image preview unavailable</p>
                        <p className="text-slate-300">
                          Upload an image file from your device or check the image link.
                        </p>
                      </div>
                    )}
                    {uploadingProductImg && (
                      <div className="absolute inset-0 bg-slate-950/75 text-white flex items-center justify-center text-xs font-semibold">
                        Uploading image to Supabase Storage...
                      </div>
                    )}
                  </div>
                </div>

                <label className="w-full cursor-pointer py-3 px-4 rounded-xl bg-slate-950 hover:bg-slate-900 text-white text-sm font-bold inline-flex items-center justify-center gap-2.5 shadow-sm transition-colors">
                  <Upload className="w-4 h-4 text-amber-400" />
                  <span>
                    {uploadingProductImg ? 'Uploading Image...' : 'Upload Image File from Device'}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingProductImg}
                    onChange={handleProductImageUpload}
                    className="sr-only"
                  />
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Or Paste Sticker Image URL / Web Link:
                  </label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => {
                      setImageUrl(e.target.value);
                      setImgPreviewError(false);
                    }}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-brand-500"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Form Actions */}
            <div className="border-t border-slate-100 pt-5 flex flex-wrap items-center justify-end gap-4">
              <button
                type="button"
                onClick={() => {
                  setEditingProductId(null);
                  setActiveTab('products');
                }}
                className="px-5 py-2.5 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingProduct || uploadingProductImg}
                className="px-6 py-3 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-bold shadow-lg inline-flex items-center gap-2 transition-all"
              >
                <Sparkles className="w-4 h-4 text-amber-300" />
                <Rocket className="w-4 h-4" />
                <span>
                  {savingProduct
                    ? 'Saving to Supabase...'
                    : editingProductId
                    ? 'Update Product on Website'
                    : 'Publish Product to Website'}
                </span>
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Manage Order WhatsApp Confirmation Modal */}
      {selectedOrder &&
        (() => {
          const customer = extractOrderCustomerDetails(selectedOrder);
          return (
            <div
              role="dialog"
              aria-modal="true"
              aria-label={`Manage Order ${selectedOrder.order_number}`}
              onClick={(e) => {
                if (e.target === e.currentTarget) setSelectedOrder(null);
              }}
              className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div className="bg-white rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 border border-slate-200 shadow-2xl space-y-5">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
                  <div>
                    <h2 className="text-base font-extrabold text-slate-900">
                      Manage Order #{selectedOrder.order_number}
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      WhatsApp Order Confirmation
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label="Close modal"
                    onClick={() => setSelectedOrder(null)}
                    className="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* 1. Customer Information */}
                <section className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-brand-700">
                    Customer Information
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500 font-medium">Customer Name</p>
                      <p className="font-bold text-slate-900 mt-0.5 break-words">
                        {customer.customerName}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 font-medium">Customer Phone Number</p>
                      <p className="font-bold text-slate-900 mt-0.5 tabular-nums">
                        {customer.customerPhone || 'Not provided'}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 font-medium">Customer WhatsApp Number</p>
                      <p className="font-bold text-slate-900 mt-0.5 tabular-nums">
                        {customer.customerWhatsapp || 'Not provided'}
                      </p>
                    </div>
                  </div>
                </section>

                {/* 2. Order Information */}
                <section className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-brand-700">
                      Order Information
                    </h3>
                    <span className="text-xs font-extrabold text-slate-900">
                      Order ID: #{selectedOrder.order_number}
                    </span>
                  </div>

                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500">Order Items</p>
                    <div className="space-y-2">
                      {selectedOrder.items.map((item, idx) => (
                        <div
                          key={idx}
                          className="rounded-xl bg-white border border-slate-200/80 px-3 py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{item.title}</p>
                            <p className="text-slate-500">
                              {item.sizeLabel}
                              {item.finishName && item.finishName !== 'Studio Standard'
                                ? ` · ${item.finishName}`
                                : ''}{' '}
                              × {item.quantity}
                            </p>
                          </div>
                          {item.lineTotal > 0 && (
                            <span className="font-bold text-slate-900 tabular-nums shrink-0">
                              {formatINR(item.lineTotal)}
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {selectedOrder.total_amount > 0 && (
                    <div className="pt-2.5 border-t border-slate-200/80 flex items-center justify-between text-sm">
                      <span className="font-semibold text-slate-700">Total Order Amount</span>
                      <span className="text-base font-extrabold text-brand-700 tabular-nums">
                        {formatINR(selectedOrder.total_amount)}
                      </span>
                    </div>
                  )}
                </section>

                {/* 3. WhatsApp Message Editor */}
                <section className="space-y-2">
                  <label
                    htmlFor="whatsapp-confirmation-editor"
                    className="block text-xs font-extrabold uppercase tracking-wider text-brand-700"
                  >
                    WhatsApp Message Editor
                  </label>
                  <textarea
                    id="whatsapp-confirmation-editor"
                    rows={11}
                    value={whatsappMessage}
                    onChange={(e) => {
                      setWhatsappMessage(e.target.value);
                      if (whatsappOpened) setWhatsappOpened(false);
                      if (whatsappError) setWhatsappError('');
                    }}
                    className="w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-3 text-xs sm:text-sm text-slate-900 leading-relaxed focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20"
                  />
                </section>

                {whatsappError && (
                  <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-xs text-rose-900">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <p className="font-semibold">{whatsappError}</p>
                  </div>
                )}

                {whatsappOpened && (
                  <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <p className="font-semibold">
                      WhatsApp opened with your order confirmation message. Please click Send in
                      WhatsApp to notify the customer.
                    </p>
                  </div>
                )}

                {/* 4. Send Order Confirmation via WhatsApp Button */}
                <button
                  type="button"
                  onClick={handleSendWhatsAppConfirmation}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-all"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Send Order Confirmation via WhatsApp</span>
                </button>
              </div>
            </div>
          );
        })()}

      {/* Product Delete Confirmation Modal */}
      {deleteConfirmTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirm product deletion"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deletingProducts) {
              setDeleteConfirmTarget(null);
            }
          }}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-extrabold text-slate-900">
                    {deleteConfirmTarget.mode === 'single'
                      ? 'Delete Product?'
                      : deleteConfirmTarget.mode === 'all'
                      ? 'Delete All Products?'
                      : `Delete ${deleteConfirmTarget.ids.length} Selected Products?`}
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    This will remove them from the Admin catalog and Customer Store.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close delete confirmation"
                disabled={deletingProducts}
                onClick={() => setDeleteConfirmTarget(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {deleteConfirmTarget.mode === 'single' ? (
              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-3 flex items-center gap-3">
                {deleteConfirmTarget.product.images[0] &&
                !failedImageUrls[deleteConfirmTarget.product.images[0]] ? (
                  <img
                    src={deleteConfirmTarget.product.images[0]}
                    alt={deleteConfirmTarget.product.title}
                    referrerPolicy="no-referrer"
                    onError={() => markImageFailed(deleteConfirmTarget.product.images[0])}
                    className="w-11 h-11 rounded-xl object-cover bg-white shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                    <Package className="w-4 h-4" />
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">
                    {deleteConfirmTarget.product.title}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {deleteConfirmTarget.product.category_name} ·{' '}
                    {formatINR(deleteConfirmTarget.product.base_price)}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-600 rounded-2xl bg-rose-50/70 border border-rose-200/70 p-3">
                {deleteConfirmTarget.mode === 'all'
                  ? `All ${products.length} catalog product${products.length === 1 ? '' : 's'} will be permanently deleted.`
                  : `${deleteConfirmTarget.ids.length} selected product${deleteConfirmTarget.ids.length === 1 ? '' : 's'} will be permanently deleted.`}
              </p>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingProducts}
                onClick={() => setDeleteConfirmTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingProducts}
                onClick={() => void handleConfirmDelete()}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{deletingProducts ? 'Deleting...' : 'Confirm Delete'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
