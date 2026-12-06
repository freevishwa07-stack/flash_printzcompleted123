import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, ShoppingBag, Sparkles, Star } from 'lucide-react';
import { useStore } from '../../context/StoreContext';
import { computeVariantPrice, formatINR } from '../../lib/pricing';
import type { Product } from '../../types';

interface ProductCardProps {
  product: Product;
  onQuickView?: (product: Product) => void;
}

export default function ProductCard({ product, onQuickView }: ProductCardProps) {
  const { addToCart, toggleWishlist, isWishlisted } = useStore();
  const [selectedSize, setSelectedSize] = useState<string>(product.sizes[0]?.label || 'Standard');
  const [imgError, setImgError] = useState(false);

  const defaultFinish = product.finishes[0]?.name || 'Velvet Matte';
  const activePrice = computeVariantPrice(product, selectedSize, defaultFinish);
  const activeSizeObj = product.sizes.find((s) => s.label === selectedSize) || product.sizes[0];
  const mrp = activeSizeObj?.mrp || product.base_mrp;
  const wishlisted = isWishlisted(product.id);

  return (
    <article className="group rounded-2xl bg-white border border-slate-200/80 overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <div className="relative aspect-square bg-slate-100 overflow-hidden">
        <Link to={`/product/${product.slug}`} className="block w-full h-full">
          {product.images[0] && !imgError ? (
            <img
              src={product.images[0]}
              alt={product.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-100 via-brand-50 to-indigo-50 flex flex-col items-center justify-center p-4 text-center">
              <Sparkles className="w-7 h-7 text-brand-500 mb-2" />
              <span className="text-xs font-semibold text-slate-600 line-clamp-2">
                {product.title}
              </span>
            </div>
          )}
        </Link>

        {product.offer_tag && (
          <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-[11px] font-semibold tracking-tight">
            {product.offer_tag}
          </span>
        )}

        <div className="absolute top-3 right-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product.id)}
            aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
            className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors ${
              wishlisted
                ? 'bg-rose-50 border-rose-200 text-rose-600'
                : 'bg-white/90 border-slate-200 text-slate-600 hover:text-rose-600'
            }`}
          >
            <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
          </button>

          {onQuickView && (
            <button
              type="button"
              onClick={() => onQuickView(product)}
              aria-label={`Quick view ${product.title}`}
              className="w-8 h-8 rounded-full bg-white/90 border border-slate-200 text-slate-600 hover:text-brand-600 flex items-center justify-center transition-colors"
            >
              <Eye className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
            <span className="font-medium text-brand-700 truncate">{product.category_name}</span>
            <span className="inline-flex items-center gap-1 text-slate-700 font-semibold tabular-nums shrink-0">
              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
              {product.rating.toFixed(1)}
            </span>
          </div>

          <Link
            to={`/product/${product.slug}`}
            className="block text-base font-bold text-slate-900 hover:text-brand-600 transition-colors line-clamp-1"
          >
            {product.title}
          </Link>

          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
            {product.short_description}
          </p>
        </div>

        {product.sizes.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {product.sizes.slice(0, 3).map((sz) => (
              <button
                key={sz.label}
                type="button"
                onClick={() => setSelectedSize(sz.label)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                  selectedSize === sz.label
                    ? 'border-brand-600 bg-brand-50 text-brand-700 font-semibold'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
                }`}
              >
                {sz.label}
              </button>
            ))}
          </div>
        )}

        <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2">
            <span className="text-base font-extrabold text-slate-900 tabular-nums">
              {formatINR(activePrice)}
            </span>
            {mrp > activePrice && (
              <span className="text-xs text-slate-400 line-through tabular-nums">
                {formatINR(mrp)}
              </span>
            )}
          </div>

          <button
            type="button"
            disabled={!product.in_stock}
            onClick={() =>
              addToCart({
                productId: product.id,
                slug: product.slug,
                title: product.title,
                image: product.images[0] || '',
                sizeLabel: selectedSize,
                finishName: defaultFinish,
                unitPrice: activePrice,
                quantity: 1,
              })
            }
            className="px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            <span>{product.in_stock ? 'Add' : 'Out'}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
