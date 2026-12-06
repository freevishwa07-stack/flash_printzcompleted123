import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  Heart,
  Minus,
  Plus,
  Share2,
  ShoppingBag,
  Sparkles,
  Star,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { compressImageForUpload } from '../lib/imageCompression';
import { computeVariantPrice, formatINR } from '../lib/pricing';
import { sanitizeFilename, uploadStorageFile } from '../lib/supabase';

export default function ProductDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const { user, profile, openAuthModal } = useAuth();
  const {
    products,
    loadingProducts,
    addToCart,
    setIsCartOpen,
    toggleWishlist,
    isWishlisted,
    addProductReview,
    showToast,
  } = useStore();

  const product = products.find((p) => p.slug === slug);

  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [mainImgError, setMainImgError] = useState(false);
  const [selectedSize, setSelectedSize] = useState(product?.sizes[0]?.label || 'Standard');
  const [quantity, setQuantity] = useState(1);
  const [customArtworkUrl, setCustomArtworkUrl] = useState('');
  const [customNotes, setCustomNotes] = useState('');
  const [uploadingArt, setUploadingArt] = useState(false);
  const [showCustomArtBox, setShowCustomArtBox] = useState(false);

  const [reviewRating, setReviewRating] = useState(5);
  const [reviewAuthor, setReviewAuthor] = useState(profile?.name || '');
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  useEffect(() => {
    if (!product) return;
    setActiveImageIdx(0);
    setMainImgError(false);
    setSelectedSize(product.sizes[0]?.label || 'Standard');
    setQuantity(1);
    setCustomArtworkUrl('');
    setCustomNotes('');
    setShowCustomArtBox(false);
  }, [product?.id]);

  useEffect(() => {
    setMainImgError(false);
  }, [activeImageIdx]);

  useEffect(() => {
    if (profile?.name && !reviewAuthor) {
      setReviewAuthor(profile.name);
    }
  }, [profile?.name, reviewAuthor]);

  if (!product && loadingProducts) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 animate-pulse">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12">
          <div className="lg:col-span-6 aspect-square rounded-[28px] bg-slate-200/70" />
          <div className="lg:col-span-6 space-y-5 pt-2">
            <div className="h-5 w-32 rounded-full bg-slate-200/70" />
            <div className="h-10 w-3/4 rounded-xl bg-slate-200/70" />
            <div className="h-24 rounded-2xl bg-slate-200/70" />
            <div className="h-12 rounded-xl bg-slate-200/70" />
          </div>
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Product not found</h1>
        <p className="text-sm text-slate-600">
          This sticker pack may have been updated or removed from the catalog.
        </p>
        <Link
          to="/shop"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Catalog</span>
        </Link>
      </div>
    );
  }

  const sizeLabel = product.sizes.some((s) => s.label === selectedSize)
    ? selectedSize
    : product.sizes[0]?.label || 'Standard';
  const finishName = product.finishes[0]?.name || 'Velvet Matte';

  const unitPrice = computeVariantPrice(product, sizeLabel, finishName);
  const activeSizeObj = product.sizes.find((s) => s.label === sizeLabel) || product.sizes[0];
  const mrp = activeSizeObj?.mrp || product.base_mrp;
  const totalAmount = unitPrice * quantity;
  const wishlisted = isWishlisted(product.id);
  const isHolo = finishName.toLowerCase().includes('holographic');
  const displayReviewsCount = Math.max(product.reviews_list.length, product.review_count || 0);

  const handleArtworkUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!user) {
      e.target.value = '';
      showToast('Please sign in to upload custom artwork.', 'info');
      openAuthModal('signin');
      return;
    }
    setUploadingArt(true);
    try {
      const compressed = await compressImageForUpload(file, 1600, 0.86);
      const cleanName = sanitizeFilename(file.name.replace(/\.[^.]+$/, ''));
      const objectPath = `custom-artwork/${user.id}/${Date.now()}-${cleanName}.${compressed.extension}`;
      const publicUrl = await uploadStorageFile(compressed.blob, objectPath, compressed.contentType);
      setCustomArtworkUrl(publicUrl);
      showToast('Custom artwork uploaded cleanly.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Artwork upload failed.', 'error');
    } finally {
      setUploadingArt(false);
    }
  };

  const buildCartPayload = () => ({
    productId: product.id,
    slug: product.slug,
    title: product.title,
    image: product.images[0] || '',
    sizeLabel,
    finishName,
    unitPrice,
    quantity,
    customArtworkUrl: customArtworkUrl || undefined,
    customNotes: customNotes.trim() || undefined,
  });

  const handleAddToCart = () => {
    addToCart(buildCartPayload());
    setIsCartOpen(true);
  };

  const handleBuyNow = () => {
    addToCart(buildCartPayload());
    navigate('/checkout');
  };

  const handleShare = async () => {
    const shareUrl = window.location.href;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.title, url: shareUrl });
        return;
      }
    } catch {
      // Fallback to clipboard below
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('Product link copied to clipboard.', 'info');
    } catch {
      showToast('Share link ready in your browser bar.', 'info');
    }
  };

  const handleReviewSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reviewComment.trim() || submittingReview) return;
    setSubmittingReview(true);
    try {
      await addProductReview(product.id, {
        id: `rev-${Date.now()}`,
        author: reviewAuthor.trim() || profile?.name || 'Verified Customer',
        rating: reviewRating,
        comment: reviewComment.trim(),
        date: new Date().toISOString().slice(0, 10),
        verifiedPurchase: true,
      });
      setReviewComment('');
      setReviewRating(5);
    } finally {
      setSubmittingReview(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-9 space-y-10">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link to="/" className="hover:text-brand-700 transition-colors">
          Home
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link to="/shop" className="hover:text-brand-700 transition-colors">
          Shop
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <Link
          to={`/shop?category=${encodeURIComponent(product.category)}`}
          className="hover:text-brand-700 transition-colors"
        >
          {product.category_name}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
        <span className="font-bold text-slate-900 truncate max-w-[220px] sm:max-w-none">
          {product.title}
        </span>
      </nav>

      {/* Main 2-Column Showcase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Image Showcase */}
        <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-28">
          <div className="relative aspect-square rounded-[28px] overflow-hidden bg-white border border-slate-200/80 shadow-sm flex items-center justify-center">
            {(product.images[activeImageIdx] || product.images[0]) && !mainImgError ? (
              <img
                src={product.images[activeImageIdx] || product.images[0]}
                alt={product.title}
                referrerPolicy="no-referrer"
                onError={() => setMainImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-center text-slate-500">
                <Sparkles className="w-10 h-10 text-brand-500 mb-2" />
                <p className="text-sm font-semibold">{product.title}</p>
              </div>
            )}
            {isHolo && <div className="absolute inset-0 holographic-effect pointer-events-none" />}
          </div>

          {product.images.length > 0 && (
            <div className="flex flex-wrap gap-3">
              {product.images.map((img, idx) => (
                <button
                  key={img + idx}
                  type="button"
                  onClick={() => setActiveImageIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                  className={`w-16 h-16 rounded-2xl overflow-hidden border-2 transition-all bg-white ${
                    activeImageIdx === idx
                      ? 'border-brand-600 ring-2 ring-brand-500/20 shadow-xs'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <img
                    src={img}
                    alt={`${product.title} view ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Product Details & Checkout Controls */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className="px-3 py-1 rounded-full bg-brand-50 text-brand-700 text-[11px] font-extrabold uppercase tracking-wider">
                {product.category_name}
              </span>
              <button
                type="button"
                onClick={() => void handleShare()}
                aria-label="Share product"
                className="p-2 rounded-full text-slate-400 hover:text-brand-600 hover:bg-slate-100 transition-colors"
              >
                <Share2 className="w-4 h-4" />
              </button>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight">
              {product.title}
            </h1>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 text-amber-800 font-bold tabular-nums">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span>{Number(product.rating || 5).toFixed(1).replace(/\.0$/, '')}</span>
                <span className="font-medium text-amber-700/80">
                  ({displayReviewsCount} {displayReviewsCount === 1 ? 'review' : 'reviews'})
                </span>
              </span>
              <span className="text-slate-300">|</span>
              <span
                className={`inline-flex items-center gap-1 font-semibold ${
                  product.in_stock ? 'text-emerald-600' : 'text-rose-600'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>{product.in_stock ? 'In Stock & Ready to Print' : 'Out of Stock'}</span>
              </span>
            </div>
          </div>

          {/* Price Card */}
          <div className="rounded-2xl bg-gradient-to-r from-slate-50 via-brand-50/45 to-indigo-50/45 border border-brand-100/90 p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Total Price:</p>
              <div className="flex items-baseline gap-2.5 mt-0.5">
                <span className="text-3xl sm:text-4xl font-extrabold text-slate-900 tabular-nums">
                  {formatINR(totalAmount)}
                </span>
                {mrp > unitPrice && (
                  <span className="text-base text-slate-400 line-through tabular-nums">
                    {formatINR(mrp * quantity)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col items-end">
              <p className="text-[11px] text-slate-500">Inclusive of all taxes</p>
            </div>
          </div>

          {/* Size & Quantity Option */}
          {product.sizes.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-slate-800">Select Size &amp; Quantity Option:</span>
                <span className="font-bold text-brand-700">{sizeLabel}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {product.sizes.map((sz) => {
                  const active = sizeLabel === sz.label;
                  return (
                    <button
                      key={sz.label}
                      type="button"
                      onClick={() => setSelectedSize(sz.label)}
                      className={`px-4 py-3 rounded-xl border-2 flex items-center justify-between gap-3 text-left transition-all ${
                        active
                          ? 'border-brand-600 bg-brand-50/40 text-slate-900 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-slate-300 text-slate-700'
                      }`}
                    >
                      <span className="text-xs sm:text-sm font-bold">{sz.label}</span>
                      <span className="text-xs sm:text-sm font-extrabold tabular-nums">
                        {formatINR(sz.price)}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quantity */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-slate-800">Quantity:</span>
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="p-2.5 text-slate-600 hover:text-slate-900"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-4 text-sm font-bold text-slate-900 tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => q + 1)}
                  aria-label="Increase quantity"
                  className="p-2.5 text-slate-600 hover:text-slate-900"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Primary Action Buttons */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={!product.in_stock}
              onClick={handleAddToCart}
              className="w-full sm:w-auto sm:flex-1 py-3.5 px-5 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg shadow-brand-600/20 transition-all whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Add to Cart • {formatINR(totalAmount)}</span>
            </button>

            <button
              type="button"
              disabled={!product.in_stock}
              onClick={handleBuyNow}
              className="flex-1 sm:flex-initial py-3.5 px-6 rounded-xl bg-slate-950 hover:bg-slate-900 disabled:opacity-50 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 shadow-sm transition-colors whitespace-nowrap"
            >
              <Zap className="w-4 h-4 text-amber-400 fill-amber-400" />
              <span>Buy Now</span>
            </button>

            <button
              type="button"
              onClick={() => toggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className={`w-12 h-12 rounded-xl border flex items-center justify-center shrink-0 transition-colors ${
                wishlisted
                  ? 'border-rose-200 bg-rose-50 text-rose-600'
                  : 'border-slate-200 bg-white text-slate-500 hover:text-rose-600'
              }`}
            >
              <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
            </button>
          </div>

          {/* Collapsible Optional Custom Artwork */}
          {product.is_customizable && (
            <div className="rounded-2xl bg-white border border-slate-200/90 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCustomArtBox((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold text-slate-800 hover:bg-slate-50 transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <UploadCloud className="w-4 h-4 text-brand-600" />
                  <span>Attach Custom Design / Die-Cut Notes (Optional)</span>
                  {customArtworkUrl && (
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                      Artwork Attached
                    </span>
                  )}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-slate-400 transition-transform ${
                    showCustomArtBox ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showCustomArtBox && (
                <div className="p-4 pt-1 border-t border-slate-100 space-y-3 bg-slate-50/60">
                  <label className="cursor-pointer flex items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white hover:border-brand-500 py-3 px-4 text-xs font-semibold text-slate-700">
                    <UploadCloud className="w-4 h-4 text-brand-600" />
                    <span>
                      {uploadingArt
                        ? 'Compressing & uploading...'
                        : 'Upload PNG, JPG, WEBP, SVG, AI, or PDF'}
                    </span>
                    <input
                      type="file"
                      accept="image/*,.svg,.ai,.pdf"
                      disabled={uploadingArt}
                      onChange={handleArtworkUpload}
                      className="sr-only"
                    />
                  </label>

                  <input
                    type="text"
                    value={customNotes}
                    onChange={(e) => setCustomNotes(e.target.value)}
                    placeholder="Die-cut border preference or print instructions..."
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Customer Reviews Section */}
      <section className="rounded-3xl bg-white border border-slate-200/80 p-6 sm:p-8 space-y-6 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-4">
          <h2 className="text-base font-extrabold text-slate-900">
            Customer Reviews ({displayReviewsCount})
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Write a Customer Review Card */}
          <form
            onSubmit={handleReviewSubmit}
            className="lg:col-span-5 rounded-2xl bg-slate-50/90 border border-slate-200/80 p-5 sm:p-6 space-y-4"
          >
            <h3 className="text-sm font-extrabold text-slate-900">Write a Customer Review</h3>

            <div className="flex items-center gap-2">
              <span className="text-xs font-medium text-slate-600">Your Rating:</span>
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setReviewRating(star)}
                    aria-label={`Rate ${star} stars`}
                    className="p-0.5 transition-transform hover:scale-110"
                  >
                    <Star
                      className={`w-4 h-4 ${
                        reviewRating >= star
                          ? 'text-amber-400 fill-amber-400'
                          : 'text-slate-300'
                      }`}
                    />
                  </button>
                ))}
              </div>
            </div>

            <input
              type="text"
              required
              value={reviewAuthor}
              onChange={(e) => setReviewAuthor(e.target.value)}
              placeholder="Your Name"
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
            />

            <textarea
              required
              rows={3}
              value={reviewComment}
              onChange={(e) => setReviewComment(e.target.value)}
              placeholder="Share your experience with the print quality, laser cutting, or durability..."
              className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-brand-500"
            />

            <button
              type="submit"
              disabled={submittingReview}
              className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-xs font-bold shadow-sm transition-colors"
            >
              {submittingReview ? 'Submitting...' : 'Submit Review'}
            </button>
          </form>

          {/* Customer Reviews List */}
          <div className="lg:col-span-7 space-y-3">
            {product.reviews_list.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center space-y-2">
                <p className="text-sm font-bold text-slate-800">No reviews yet</p>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Be the first customer to leave a review for {product.title}.
                </p>
              </div>
            ) : (
              product.reviews_list.map((rev) => (
                <div
                  key={rev.id}
                  className="p-4 rounded-2xl bg-slate-50/80 border border-slate-200/70 space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-slate-900">{rev.author}</span>
                      {rev.verifiedPurchase && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                          Verified
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-500 tabular-nums">{rev.date}</span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: Math.round(rev.rating || 5) }).map((_, i) => (
                      <Star key={i} className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                    ))}
                  </div>
                  <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                    {rev.comment}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
