import { useEffect, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import {
  CheckCircle2,
  Lock,
  MapPin,
  Minus,
  Phone,
  Plus,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { compressImageForUpload } from '../lib/imageCompression';
import { insertOrderResiliently } from '../lib/orderInsert';
import { sanitizeFilename, supabase, uploadStorageFile } from '../lib/supabase';
import type { Order } from '../types';

interface UploadedArtwork {
  id: string;
  url: string;
  fileName: string;
}

const PRINT_TYPES = [
  'Wall Sticker',
  'Die-Cut Vinyl Sticker',
  'Holographic Rainbow Sticker',
  'Kiss-Cut Sticker Sheet',
  'Laptop Decal',
  'Waterproof Packaging Label',
  'Archival Photo Print',
];

const STICKER_SIZES = ['A4', 'A3', 'A5', '2" × 2"', '3" × 3"', '4" × 4"'];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function extractCityAndPin(address: string, fallbackCity: string, fallbackPin: string) {
  const pinMatch = address.match(/\b\d{6}\b/);
  const postalCode = pinMatch ? pinMatch[0] : fallbackPin;
  const parts = address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  let city = fallbackCity;
  if (parts.length >= 2) {
    const candidate = parts[parts.length - 1].replace(/\b\d{6}\b/g, '').trim();
    if (candidate) {
      city = candidate;
    } else if (parts[parts.length - 2]) {
      city = parts[parts.length - 2];
    }
  }
  return { city, postalCode };
}

export default function CustomPrintPage() {
  const { user, profile, openAuthModal } = useAuth();
  const { products, refreshOrders, showToast } = useStore();

  const [printType, setPrintType] = useState('');
  const [stickerSize, setStickerSize] = useState('');
  const [quantity, setQuantity] = useState(1);

  const defaultAddr = profile?.addresses[0];
  const formattedDefaultAddr = defaultAddr
    ? [defaultAddr.line1, defaultAddr.city, defaultAddr.postalCode].filter(Boolean).join(', ')
    : '';

  const [fullName, setFullName] = useState(profile?.name || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [deliveryAddress, setDeliveryAddress] = useState(formattedDefaultAddr);

  const [artworks, setArtworks] = useState<UploadedArtwork[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [createdOrder, setCreatedOrder] = useState<Order | null>(null);

  useEffect(() => {
    if (!profile) return;
    setFullName((prev) => prev || profile.name || '');
    setPhone((prev) => prev || profile.phone || '');
    const addr = profile.addresses[0];
    if (addr) {
      const joined = [addr.line1, addr.city, addr.postalCode].filter(Boolean).join(', ');
      setDeliveryAddress((prev) => prev || joined);
    }
  }, [profile]);

  const processArtworkFiles = async (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const validFiles: File[] = [];
    for (const file of incoming) {
      if (!ALLOWED_MIME_TYPES.has(file.type) && !/\.(jpe?g|png|webp)$/i.test(file.name)) {
        showToast(`${file.name}: Please upload a JPEG, PNG, or WEBP image file.`, 'error');
        continue;
      }
      if (file.size > MAX_FILE_SIZE_BYTES) {
        showToast(`${file.name}: File size must be 10MB or smaller.`, 'error');
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) return;

    if (!user) {
      showToast('Please sign in or create an account to upload artwork.', 'info');
      openAuthModal('signin');
      return;
    }

    setUploading(true);
    try {
      const uploaded: UploadedArtwork[] = [];
      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        const compressed = await compressImageForUpload(file, 1800, 0.88);
        const cleanName = sanitizeFilename(file.name.replace(/\.[^.]+$/, ''));
        const uniqueSuffix = `${Date.now()}-${i}-${Math.random().toString(36).slice(2, 7)}`;
        const objectPath = `custom-artwork/${user.id}/${uniqueSuffix}-${cleanName}.${compressed.extension}`;
        const publicUrl = await uploadStorageFile(
          compressed.blob,
          objectPath,
          compressed.contentType
        );
        uploaded.push({
          id: uniqueSuffix,
          url: publicUrl,
          fileName: file.name,
        });
      }

      setArtworks((prev) => [...prev, ...uploaded]);
      showToast(
        uploaded.length === 1
          ? 'Artwork uploaded successfully!'
          : `${uploaded.length} artwork files uploaded successfully!`,
        'success'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to upload artwork.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    await processArtworkFiles(files);
  };

  const handleDragOver = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      await processArtworkFiles(files);
    }
  };

  const removeArtwork = (id: string) => {
    setArtworks((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) {
      showToast('Please sign in to place your custom print order.', 'info');
      openAuthModal('signin');
      return;
    }
    if (artworks.length === 0) {
      showToast('Please upload at least one artwork file first.', 'error');
      return;
    }
    const cleanPrintType = printType.trim();
    const cleanStickerSize = stickerSize.trim();
    if (!cleanPrintType || !cleanStickerSize) {
      showToast('Please enter both the print type and sticker size.', 'error');
      return;
    }
    if (!fullName.trim() || !phone.trim() || !deliveryAddress.trim()) {
      showToast('Please complete your name, phone number, and delivery address.', 'error');
      return;
    }
    if (phone.replace(/\D/g, '').length < 10) {
      showToast('Please enter a valid 10-digit phone number for order confirmation.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const orderNumber = `FP-${Date.now().toString().slice(-6)}`;
      const fallbackProduct = products[0];
      const parsedLocation = extractCityAndPin(
        deliveryAddress.trim(),
        profile?.addresses[0]?.city || 'Trichy',
        profile?.addresses[0]?.postalCode || '620019'
      );

      const baseTitle = cleanPrintType.toLowerCase().startsWith('custom')
        ? cleanPrintType
        : `Custom ${cleanPrintType}`;

      const payload = {
        order_number: orderNumber,
        user_id: user.id,
        customer_email: user.email || '',
        status: 'payment_pending',
        payment_method: 'upi',
        payment_status: 'pending',
        delivery_speed: 'standard',
        subtotal: 0,
        discount: 0,
        coupon_code: '',
        delivery_fee: 0,
        tax: 0,
        total_amount: 0,
        items: artworks.map((art, index) => ({
          productId: fallbackProduct?.id || 'custom-studio',
          title: artworks.length > 1 ? `${baseTitle} (#${index + 1})` : baseTitle,
          image: art.url,
          sizeLabel: cleanStickerSize,
          finishName: 'Studio Standard',
          quantity,
          unitPrice: 0,
          lineTotal: 0,
          customArtworkUrl: art.url,
        })),
        shipping_address: {
          id: `addr-${Date.now()}`,
          label: 'Custom Studio Delivery',
          fullName: fullName.trim(),
          phone: phone.trim(),
          line1: deliveryAddress.trim(),
          city: parsedLocation.city,
          state: profile?.addresses[0]?.state || 'Tamil Nadu',
          postalCode: parsedLocation.postalCode,
        },
      };

      const data = await insertOrderResiliently(payload);
      setCreatedOrder(data);
      await refreshOrders();
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      showToast(`Your order #${orderNumber} has been placed successfully!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Order creation failed.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  if (createdOrder) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-3xl bg-white border border-slate-200/80 p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold text-slate-900">
              Your order has been placed successfully!
            </h1>
            <p className="text-base font-extrabold text-brand-700">
              Order ID: #{createdOrder.order_number}
            </p>
            <p className="text-sm text-slate-600">
              Thank you for shopping with Flash Printz. Your order details have been received
              successfully.
            </p>
          </div>
          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700">
            <p>
              <strong>Print:</strong> {printType} ({stickerSize} · Qty {quantity}
              {artworks.length > 1 ? ` · ${artworks.length} designs` : ''})
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              to="/account"
              className="flex-1 py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              View in My Orders
            </Link>
            <button
              type="button"
              onClick={() => {
                setCreatedOrder(null);
                setArtworks([]);
              }}
              className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
            >
              Upload Another Design
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[calc(100vh-8rem)] bg-slate-50/70">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-12 space-y-10">
        {/* Centered Header */}
        <div className="text-center space-y-3">
          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-purple-50 border border-purple-200/80 text-xs font-bold text-brand-700 shadow-2xs">
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>Custom Print Studio</span>
          </span>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
            Design &amp; Order Your Custom Prints
          </h1>
          <p className="text-sm sm:text-base text-slate-500 max-w-2xl mx-auto">
            Upload artwork, configure your print specifications, and place your order directly!
          </p>
        </div>

        {/* Two-Column Studio Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-stretch">
          {/* Left Card: Upload Artwork */}
          <div className="lg:col-span-6 rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 sm:p-8 flex flex-col">
            {artworks.length > 0 ? (
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`flex-1 min-h-[380px] lg:min-h-[540px] rounded-2xl border-2 border-dashed p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isDragging
                    ? 'border-brand-500 bg-brand-50/40'
                    : 'border-brand-300 bg-slate-50/40'
                }`}
              >
                <div className="w-full flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                    {artworks.length} {artworks.length === 1 ? 'Photo' : 'Photos'} Uploaded
                  </span>
                  <button
                    type="button"
                    onClick={() => setArtworks([])}
                    className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-600 font-semibold transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Clear All</span>
                  </button>
                </div>

                <div
                  className={`flex-1 w-full grid gap-3 overflow-y-auto max-h-[420px] pr-0.5 ${
                    artworks.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                  }`}
                >
                  {artworks.map((art, index) => (
                    <div
                      key={art.id}
                      className="relative group rounded-xl bg-white border border-slate-200/80 p-2.5 flex flex-col gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => removeArtwork(art.id)}
                        aria-label={`Remove ${art.fileName}`}
                        className="absolute top-2 right-2 z-10 w-6 h-6 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center transition-colors"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                      <div className="flex-1 flex items-center justify-center overflow-hidden rounded-lg bg-slate-50 min-h-[140px]">
                        <img
                          src={art.url}
                          alt={`Uploaded custom print artwork ${index + 1}`}
                          referrerPolicy="no-referrer"
                          className={`${
                            artworks.length === 1 ? 'max-h-72' : 'max-h-36'
                          } w-auto object-contain rounded`}
                        />
                      </div>
                      <p className="text-[11px] font-medium text-slate-600 truncate px-0.5">
                        #{index + 1} · {art.fileName}
                      </p>
                    </div>
                  ))}
                </div>

                <label className="cursor-pointer inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 transition-colors">
                  <Plus className="w-3.5 h-3.5 text-brand-600" />
                  <span>{uploading ? 'Uploading...' : 'Add More Photos'}</span>
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp"
                    disabled={uploading}
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
              </div>
            ) : (
              <label
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                className={`cursor-pointer flex-1 min-h-[380px] lg:min-h-[540px] rounded-2xl border-2 border-dashed flex flex-col items-center justify-center p-8 text-center transition-colors ${
                  isDragging
                    ? 'border-brand-500 bg-brand-50/40'
                    : 'border-slate-200 hover:border-brand-400 bg-white'
                }`}
              >
                <div className="w-16 h-16 rounded-full bg-pink-50 flex items-center justify-center mb-4">
                  <Upload className="w-7 h-7 text-pink-500" />
                </div>
                <p className="text-lg font-extrabold text-slate-900">
                  {uploading ? 'Uploading Files...' : 'Upload Files'}
                </p>
                <p className="text-xs sm:text-sm font-medium text-slate-400 mt-1">
                  Select or drag &amp; drop one or more photos · JPEG, PNG, WEBP (Max 10MB each)
                </p>
                <input
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            )}
          </div>

          {/* Right Card: Customize & Order */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-6 rounded-3xl bg-white border border-slate-200/80 shadow-sm p-6 sm:p-8 flex flex-col justify-between space-y-6"
          >
            <div className="space-y-5">
              <h2 className="text-xl font-extrabold tracking-tight text-slate-900 uppercase">
                CUSTOMIZE &amp; ORDER
              </h2>

              {/* Print Type */}
              <div>
                <label
                  htmlFor="custom-print-type"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-800 mb-2"
                >
                  PRINT TYPE *
                </label>
                <input
                  id="custom-print-type"
                  type="text"
                  required
                  list="custom-print-type-suggestions"
                  value={printType}
                  onChange={(e) => setPrintType(e.target.value)}
                  placeholder="e.g. Wall Sticker, Die-Cut Vinyl Sticker..."
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-brand-500 transition-colors"
                />
                <datalist id="custom-print-type-suggestions">
                  {PRINT_TYPES.map((label) => (
                    <option key={label} value={label} />
                  ))}
                </datalist>
              </div>

              {/* Sticker Size */}
              <div>
                <label
                  htmlFor="custom-sticker-size"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-800 mb-2"
                >
                  STICKER SIZE *
                </label>
                <input
                  id="custom-sticker-size"
                  type="text"
                  required
                  list="custom-sticker-size-suggestions"
                  value={stickerSize}
                  onChange={(e) => setStickerSize(e.target.value)}
                  placeholder='e.g. A4, A3, 3" × 3"...'
                  className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none focus:border-brand-500 transition-colors"
                />
                <datalist id="custom-sticker-size-suggestions">
                  {STICKER_SIZES.map((label) => (
                    <option key={label} value={label} />
                  ))}
                </datalist>
              </div>

              {/* Select Quantity */}
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3 flex items-center justify-between gap-4">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  SELECT QUANTITY:
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold text-slate-600">Qty:</span>
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                      className="w-9 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-10 text-center text-sm font-bold text-slate-900 tabular-nums">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      onClick={() => setQuantity((q) => q + 1)}
                      className="w-9 h-9 flex items-center justify-center text-slate-700 hover:bg-slate-50 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Customer & Delivery Details */}
              <div className="border-t border-slate-200/80 pt-5 space-y-4">
                <p className="text-xs font-extrabold uppercase tracking-wider text-brand-700">
                  CUSTOMER &amp; DELIVERY DETAILS
                </p>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    Your Full Name *
                  </label>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-brand-500 px-3.5 py-2.5 transition-colors">
                    <User className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your Full Name"
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    Phone Number *
                  </label>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-brand-500 px-3.5 py-2.5 transition-colors">
                    <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+91 98765 43210"
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    Delivery Address *
                  </label>
                  <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50/70 focus-within:bg-white focus-within:border-brand-500 px-3.5 py-2.5 transition-colors">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <input
                      type="text"
                      required
                      value={deliveryAddress}
                      onChange={(e) => setDeliveryAddress(e.target.value)}
                      placeholder="Street Address, City & PIN code"
                      className="w-full bg-transparent text-sm font-semibold text-slate-900 placeholder:text-slate-400 placeholder:font-normal focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 pt-1">
              <button
                type="submit"
                disabled={submitting || uploading}
                className="w-full py-3.5 px-6 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm sm:text-base font-bold inline-flex items-center justify-center gap-2.5 shadow-md shadow-brand-600/20 transition-all"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{submitting ? 'Placing Order...' : 'Place Order'}</span>
              </button>

              <p className="flex items-center justify-center gap-1.5 text-xs text-slate-400">
                <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>Safe &amp; Secure Checkout with instant order confirmation.</span>
              </p>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
