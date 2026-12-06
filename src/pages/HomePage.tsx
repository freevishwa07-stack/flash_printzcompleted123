import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Award, LogIn, Sparkles } from 'lucide-react';
import ProductCard from '../components/products/ProductCard';
import QuickViewModal from '../components/products/QuickViewModal';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/pricing';
import type { Product } from '../types';

export default function HomePage() {
  const { isAuthenticated, openAuthModal } = useAuth();
  const { products, loadingProducts } = useStore();

  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [failedImageIds, setFailedImageIds] = useState<Record<string, boolean>>({});

  const collections = useMemo(() => products.slice(0, 8), [products]);
  const bestSellers = useMemo(() => {
    const flagged = products.filter((p) => p.is_best_seller);
    return (flagged.length >= 4 ? flagged : products).slice(0, 8);
  }, [products]);

  return (
    <div className="space-y-16 pb-16">
      {/* 1. Dark Studio Hero Banner */}
      <section className="bg-slate-950 text-white border-b border-slate-800/80 overflow-hidden">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
          <div className="max-w-3xl flex flex-col justify-center space-y-6">
            <div className="inline-flex items-center gap-2 self-start px-3 py-1.5 rounded-full bg-brand-600/20 border border-brand-500/30 text-brand-300 text-xs font-semibold">
              <Award className="w-3.5 h-3.5 text-amber-400" />
              <span>India&apos;s #1 Custom Stickers &amp; Prints Studio</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.1] text-white [text-wrap:balance]">
              Precision Prints &amp;{' '}
              <span className="bg-gradient-to-r from-brand-400 via-indigo-300 to-electric-pink bg-clip-text text-transparent">
                Custom Vinyl Stickers
              </span>
            </h1>

            <p className="text-base text-slate-300 max-w-2xl leading-relaxed">
              Bring your ideas to life with waterproof vinyl stickers, glossy photo prints, laptop
              decals, and custom wall art—crafted with vibrant color and clean precision at Flash
              Printz.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to="/custom-print"
                className="px-6 py-3.5 rounded-2xl bg-gradient-to-r from-brand-600 via-indigo-600 to-electric-pink hover:opacity-95 text-white text-sm font-bold shadow-lg inline-flex items-center gap-2 transition-all"
              >
                <Sparkles className="w-4 h-4" />
                <span>Start Customizing Now</span>
              </Link>
              <Link
                to="/shop"
                className="px-6 py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>Explore Catalog</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => openAuthModal('signup')}
                  className="px-5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <LogIn className="w-4 h-4 text-brand-300" />
                  <span>Sign In / Sign Up</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 2. 8-Card Live Product Collection Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-brand-700">Studio Collections</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              Print Formats &amp; Curated Packs
            </h2>
          </div>
          <Link
            to="/shop"
            className="text-sm font-semibold text-brand-700 hover:text-brand-800 inline-flex items-center gap-1.5"
          >
            <span>Browse Full Catalog</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loadingProducts && collections.length === 0 ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden animate-pulse"
              >
                <div className="aspect-square bg-slate-100" />
                <div className="p-4 space-y-2">
                  <div className="h-3 w-1/2 rounded bg-slate-100" />
                  <div className="h-4 w-4/5 rounded bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        ) : collections.length === 0 ? (
          <div className="rounded-3xl bg-white border border-dashed border-slate-200 p-10 text-center space-y-3.5">
            <p className="text-base font-bold text-slate-900">
              Fresh Sticker Catalog Coming Soon
            </p>
            <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
              Turn any photo, logo, or illustration into waterproof vinyl stickers and crisp photo prints while our new curated packs are being prepared.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                to="/custom-print"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>Upload Custom Artwork</span>
              </Link>
              {!isAuthenticated && (
                <button
                  type="button"
                  onClick={() => openAuthModal('signup')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors"
                >
                  <LogIn className="w-4 h-4 text-brand-600" />
                  <span>Create Customer Account</span>
                </button>
              )}
            </div>
          </div>
        ) : (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6">
          {collections.map((item) => (
            <Link
              key={item.id}
              to={`/product/${item.slug}`}
              className="group rounded-2xl bg-white border border-slate-200/80 overflow-hidden hover:-translate-y-0.5 hover:shadow-md transition-all flex flex-col"
            >
              <div className="relative aspect-square bg-slate-100 overflow-hidden">
                {item.images[0] && !failedImageIds[item.id] ? (
                  <img
                    src={item.images[0]}
                    alt={item.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImageIds((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                    }
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-slate-100 to-indigo-50">
                    <Sparkles className="w-8 h-8 text-brand-400" />
                  </div>
                )}
                {item.offer_tag && (
                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-slate-900/90 text-white text-[10px] font-bold">
                    {item.offer_tag}
                  </span>
                )}
              </div>
              <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-1.5">
                <div>
                  <p className="text-[11px] font-medium text-slate-500 truncate">
                    {item.category_name}
                  </p>
                  <h3 className="text-sm font-bold text-slate-900 line-clamp-1 group-hover:text-brand-600">
                    {item.title}
                  </h3>
                </div>
                <p className="text-xs font-bold text-brand-700 tabular-nums">
                  From {formatINR(item.base_price)}
                </p>
              </div>
            </Link>
          ))}
        </div>
        )}
      </section>

      {/* 3. Custom Print Studio Dark Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="rounded-3xl bg-slate-950 text-white p-6 sm:p-10 border border-slate-800 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <p className="text-xs font-semibold text-amber-400">Custom Print Studio</p>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight [text-wrap:balance]">
              Turn your favorite designs into custom stickers.
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed">
              Upload any JPEG, PNG, or WEBP image, choose your print type and size, and place your order directly.
            </p>
          </div>
          <div className="shrink-0">
            <Link
              to="/custom-print"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <span>Open Custom Studio</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>

      {/* 4. Trending & Best Selling ProductCard Grid */}
      {bestSellers.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold text-brand-700">Customer Favorites</p>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Trending &amp; Best Selling Prints
              </h2>
            </div>
            <Link
              to="/shop"
              className="text-sm font-semibold text-brand-700 hover:text-brand-800 inline-flex items-center gap-1.5"
            >
              <span>View All Products</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {bestSellers.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onQuickView={setQuickViewProduct}
              />
            ))}
          </div>
        </section>
      )}

      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
