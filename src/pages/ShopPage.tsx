import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Grid3X3,
  LayoutGrid,
  List,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
} from 'lucide-react';
import ProductCard from '../components/products/ProductCard';
import QuickViewModal from '../components/products/QuickViewModal';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/pricing';
import type { Product } from '../types';

export default function ShopPage() {
  const { products, loadingProducts, addToCart } = useStore();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialCat = searchParams.get('category') || 'all';
  const initialQuery = searchParams.get('q') || '';

  const [selectedCategory, setSelectedCategory] = useState(initialCat);
  const [minRating, setMinRating] = useState(0);
  const [customizableOnly, setCustomizableOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState(initialQuery);
  const [sortBy, setSortBy] = useState<'featured' | 'price-low' | 'price-high' | 'rating' | 'newest'>(
    'featured'
  );
  const [viewMode, setViewMode] = useState<'grid-3' | 'grid-4' | 'list'>('grid-3');
  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);

  useEffect(() => {
    setSelectedCategory(searchParams.get('category') || 'all');
    setSearchTerm(searchParams.get('q') || '');
  }, [searchParams]);

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.category && p.category_name && !map.has(p.category)) {
        map.set(p.category, p.category_name);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = products.filter((p) => {
      if (selectedCategory !== 'all' && p.category !== selectedCategory) return false;
      if (p.rating < minRating) return false;
      if (customizableOnly && !p.is_customizable) return false;
      if (q) {
        const hay = `${p.title} ${p.category_name} ${p.short_description} ${p.tags.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price-low') return [...list].sort((a, b) => a.base_price - b.base_price);
    if (sortBy === 'price-high') return [...list].sort((a, b) => b.base_price - a.base_price);
    if (sortBy === 'rating') return [...list].sort((a, b) => b.rating - a.rating);
    if (sortBy === 'newest') return [...list].sort((a, b) => Number(b.is_new) - Number(a.is_new));
    return [...list].sort((a, b) => Number(b.is_best_seller) - Number(a.is_best_seller));
  }, [
    customizableOnly,
    minRating,
    products,
    searchTerm,
    selectedCategory,
    sortBy,
  ]);

  const resetFilters = () => {
    setSelectedCategory('all');
    setMinRating(0);
    setCustomizableOnly(false);
    setSearchTerm('');
    setSortBy('featured');
    setSearchParams({});
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div>
          <p className="text-xs font-semibold text-brand-700">Flash Printz Catalog</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Stickers, Labels &amp; Fine Prints
          </h1>
        </div>
        <p className="text-xs font-medium text-slate-500 tabular-nums">
          Showing {filteredProducts.length} of {products.length} products
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Filters Sidebar */}
        <aside className="lg:col-span-3 rounded-2xl bg-white border border-slate-200/80 p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-brand-600" />
              <span>Filter Catalog</span>
            </h2>
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-brand-700 hover:underline"
            >
              Reset
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Keyword search..."
              className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-brand-500"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Category</label>
            <select
              value={selectedCategory}
              onChange={(e) => {
                const nextCat = e.target.value;
                setSelectedCategory(nextCat);
                const nextParams = new URLSearchParams(searchParams);
                if (nextCat === 'all') {
                  nextParams.delete('category');
                } else {
                  nextParams.set('category', nextCat);
                }
                setSearchParams(nextParams, { replace: true });
              }}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs text-slate-900"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.slug} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-slate-700">Minimum Rating</label>
            <div className="grid grid-cols-3 gap-1.5">
              {[0, 4.5, 4.8].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setMinRating(r)}
                  className={`py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1 ${
                    minRating === r
                      ? 'border-brand-600 bg-brand-50 text-brand-700'
                      : 'border-slate-200 text-slate-600'
                  }`}
                >
                  {r === 0 ? (
                    'Any'
                  ) : (
                    <>
                      <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                      <span>{r}+</span>
                    </>
                  )}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 cursor-pointer">
            <span className="text-xs font-semibold text-slate-700">Customizable Artwork Only</span>
            <input
              type="checkbox"
              checked={customizableOnly}
              onChange={(e) => setCustomizableOnly(e.target.checked)}
              className="w-4 h-4 accent-brand-600 rounded"
            />
          </label>
        </aside>

        {/* Main Product Grid */}
        <div className="lg:col-span-9 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white border border-slate-200/80 px-4 py-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-medium text-slate-500">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-800"
              >
                <option value="featured">Featured</option>
                <option value="price-low">Price: Low to High</option>
                <option value="price-high">Price: High to Low</option>
                <option value="rating">Highest Rated</option>
                <option value="newest">Newest Releases</option>
              </select>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100">
              <button
                type="button"
                aria-label="3 column grid"
                onClick={() => setViewMode('grid-3')}
                className={`p-1.5 rounded-lg ${
                  viewMode === 'grid-3' ? 'bg-white text-brand-700 shadow-xs' : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="4 column grid"
                onClick={() => setViewMode('grid-4')}
                className={`p-1.5 rounded-lg hidden sm:inline-flex ${
                  viewMode === 'grid-4' ? 'bg-white text-brand-700 shadow-xs' : 'text-slate-500'
                }`}
              >
                <Grid3X3 className="w-4 h-4" />
              </button>
              <button
                type="button"
                aria-label="List view"
                onClick={() => setViewMode('list')}
                className={`p-1.5 rounded-lg ${
                  viewMode === 'list' ? 'bg-white text-brand-700 shadow-xs' : 'text-slate-500'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>

          {loadingProducts && products.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="rounded-2xl bg-white border border-slate-200/80 overflow-hidden animate-pulse"
                >
                  <div className="aspect-square bg-slate-100" />
                  <div className="p-4 space-y-2.5">
                    <div className="h-3 w-1/3 rounded bg-slate-100" />
                    <div className="h-4 w-3/4 rounded bg-slate-100" />
                    <div className="h-3 w-full rounded bg-slate-100" />
                  </div>
                </div>
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200/80 p-12 text-center space-y-3">
              <p className="text-base font-bold text-slate-900">
                {products.length === 0 ? 'Catalog is currently empty' : 'No matching products found'}
              </p>
              <p className="text-sm text-slate-500">
                {products.length === 0
                  ? 'New sticker drops will appear here as soon as they are published. You can also upload custom artwork directly!'
                  : 'Try clearing filters or upload your own design in Custom Print Studio.'}
              </p>
              <div className="pt-2 flex justify-center gap-3">
                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700"
                  >
                    Clear Filters
                  </button>
                )}
                <Link
                  to="/custom-print"
                  className="px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold"
                >
                  Custom Studio
                </Link>
              </div>
            </div>
          ) : viewMode === 'list' ? (
            <div className="space-y-4">
              {filteredProducts.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl bg-white border border-slate-200/80 p-4 flex flex-col sm:flex-row gap-4 items-center"
                >
                  <Link
                    to={`/product/${p.slug}`}
                    className="w-full sm:w-48 aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 shrink-0 flex items-center justify-center"
                  >
                    {p.images[0] ? (
                      <img
                        src={p.images[0]}
                        alt={p.title}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Sparkles className="w-6 h-6 text-brand-500" />
                    )}
                  </Link>
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <p className="text-xs font-semibold text-brand-700">{p.category_name}</p>
                    <Link
                      to={`/product/${p.slug}`}
                      className="text-base font-bold text-slate-900 hover:text-brand-600 block"
                    >
                      {p.title}
                    </Link>
                    <p className="text-xs text-slate-600 line-clamp-2">{p.short_description}</p>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end justify-between w-full sm:w-auto gap-3 shrink-0">
                    <span className="text-lg font-extrabold text-slate-900 tabular-nums">
                      {formatINR(p.base_price)}
                    </span>
                    <button
                      type="button"
                      disabled={!p.in_stock}
                      onClick={() =>
                        addToCart({
                          productId: p.id,
                          slug: p.slug,
                          title: p.title,
                          image: p.images[0] || '',
                          sizeLabel: p.sizes[0]?.label || 'Standard',
                          finishName: p.finishes[0]?.name || 'Velvet Matte',
                          unitPrice: p.sizes[0]?.price || p.base_price,
                          quantity: 1,
                        })
                      }
                      className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:bg-slate-200 disabled:text-slate-500 text-white text-xs font-semibold"
                    >
                      {p.in_stock ? 'Add to Bag' : 'Out of Stock'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div
              className={`grid grid-cols-1 sm:grid-cols-2 ${
                viewMode === 'grid-4' ? 'xl:grid-cols-4 lg:grid-cols-3' : 'lg:grid-cols-3'
              } gap-6`}
            >
              {filteredProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onQuickView={setQuickViewProduct}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      <QuickViewModal
        product={quickViewProduct}
        onClose={() => setQuickViewProduct(null)}
      />
    </div>
  );
}
