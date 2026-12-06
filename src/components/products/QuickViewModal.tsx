import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Sparkles, Star, X } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { computeVariantPrice, formatINR } from '../../lib/pricing';
import type { Product } from '../../types';

interface QuickViewModalProps {
  product: Product | null;
  onClose: () => void;
}

export default function QuickViewModal({ product, onClose }: QuickViewModalProps) {
  const { addToCart, setIsCartOpen } = useStore();
  const [selectedSize, setSelectedSize] = useState(product?.sizes[0]?.label || 'Standard');
  const [quantity, setQuantity] = useState(1);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    if (!product) return;
    setSelectedSize(product.sizes[0]?.label || 'Standard');
    setQuantity(1);
    setImgError(false);
  }, [product?.id]);

  useEffect(() => {
    if (!product) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [product, onClose]);

  if (!product) return null;

  const sizeLabel = product.sizes.some((s) => s.label === selectedSize)
    ? selectedSize
    : product.sizes[0]?.label || 'Standard';
  const finishName = product.finishes[0]?.name || 'Velvet Matte';

  const unitPrice = computeVariantPrice(product, sizeLabel, finishName);
  const isHolo = finishName.toLowerCase().includes('holographic');
  const mainImage = product.images[0] || '';

  const handleAdd = () => {
    addToCart({
      productId: product.id,
      slug: product.slug,
      title: product.title,
      image: mainImage,
      sizeLabel,
      finishName,
      unitPrice,
      quantity,
    });
    onClose();
    setIsCartOpen(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Quick view: ${product.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 grid grid-cols-1 md:grid-cols-2">
        <div className="relative bg-slate-100 aspect-[4/3] md:aspect-auto min-h-[220px]">
          {mainImage && !imgError ? (
            <img
              src={mainImage}
              alt={product.title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-100 to-indigo-50 text-slate-400">
              <Sparkles className="w-10 h-10 text-brand-400" />
            </div>
          )}
          {isHolo && <div className="absolute inset-0 holographic-effect pointer-events-none" />}
        </div>

        <div className="p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-brand-700">{product.category_name}</p>
                <h2 className="text-xl font-bold text-slate-900 mt-0.5 break-words">{product.title}</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close quick view"
                className="p-2 rounded-xl text-slate-400 hover:text-slate-900 hover:bg-slate-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span className="text-2xl font-extrabold text-slate-900 tabular-nums">
                {formatINR(unitPrice * quantity)}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 tabular-nums">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                {product.rating.toFixed(1)} ({product.review_count} reviews)
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">{product.short_description}</p>

            {product.sizes.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-slate-700">Pack / Size</span>
                <div className="flex flex-wrap gap-1.5">
                  {product.sizes.map((sz) => (
                    <button
                      key={sz.label}
                      type="button"
                      onClick={() => setSelectedSize(sz.label)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-colors ${
                        sizeLabel === sz.label
                          ? 'border-brand-600 bg-brand-50 text-brand-700 font-semibold'
                          : 'border-slate-200 text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      {sz.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="p-2.5 text-slate-700 hover:text-slate-900"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-3 text-sm font-bold text-slate-900 tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  onClick={() => setQuantity((q) => Math.min(500, q + 1))}
                  className="p-2.5 text-slate-700 hover:text-slate-900"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={handleAdd}
                disabled={!product.in_stock}
                className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>{product.in_stock ? 'Add to Print Bag' : 'Out of Stock'}</span>
              </button>
            </div>

            <Link
              to={`/product/${product.slug}`}
              onClick={onClose}
              className="w-full py-2 text-xs font-semibold text-brand-700 hover:text-brand-800 inline-flex items-center justify-center gap-1"
            >
              <span>Full specifications &amp; custom artwork upload</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
