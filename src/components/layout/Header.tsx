import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  LogIn,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  User as UserIcon,
  Zap,
} from 'lucide-react';
import InstagramIcon from '../icons/InstagramIcon';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';
import { formatINR } from '../../lib/pricing';

export default function Header() {
  const { isAuthenticated, profile, isAdmin, openAuthModal } = useAuth();
  const { products, cartCount, cartSubtotal, setIsCartOpen } = useStore();
  const navigate = useNavigate();
  const location = useLocation();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [failedThumbs, setFailedThumbs] = useState<Record<string, boolean>>({});
  const [avatarError, setAvatarError] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const catRef = useRef<HTMLDivElement>(null);

  const dynamicCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.category && p.category_name && !map.has(p.category)) {
        map.set(p.category, p.category_name);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [products]);

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return products
      .filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          p.category_name.toLowerCase().includes(q) ||
          p.tags.some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [products, query]);

  useEffect(() => {
    setAvatarError(false);
  }, [profile?.avatar]);

  useEffect(() => {
    setSearchFocused(false);
    setCategoriesOpen(false);
  }, [location.pathname, location.search]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setSearchFocused(false);
      }
      if (catRef.current && !catRef.current.contains(e.target as Node)) {
        setCategoriesOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSearchFocused(false);
        setCategoriesOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setSearchFocused(false);
    const trimmed = query.trim();
    navigate(trimmed ? `/shop?q=${encodeURIComponent(trimmed)}` : '/shop');
  };

  const initials = (profile?.name || profile?.email || 'FP')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-40 bg-white/85 backdrop-blur-md border-b border-slate-200/80">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link to="/" className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-600 via-indigo-600 to-electric-pink flex items-center justify-center shadow-sm">
            <Zap className="w-5 h-5 text-white" />
          </span>
          <span className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900">
            FLASH{' '}
            <span className="bg-gradient-to-r from-brand-600 to-indigo-600 bg-clip-text text-transparent">
              PRINTZ
            </span>
          </span>
        </Link>

        <div ref={searchRef} className="relative flex-1 max-w-md hidden sm:block">
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={query}
              onFocus={() => setSearchFocused(true)}
              onChange={(e) => {
                setQuery(e.target.value);
                setSearchFocused(true);
              }}
              placeholder="Search die-cut stickers, holo, labels..."
              className="w-full rounded-xl bg-slate-100/90 border border-slate-200/80 pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:bg-white focus:border-brand-500 transition-colors"
            />
          </form>

          {searchFocused && suggestions.length > 0 && (
            <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white border border-slate-200 shadow-xl overflow-hidden z-50">
              {suggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSearchFocused(false);
                    setQuery('');
                    navigate(`/product/${item.slug}`);
                  }}
                  className="w-full px-3.5 py-2.5 flex items-center gap-3 hover:bg-slate-50 text-left transition-colors border-b border-slate-100 last:border-none"
                >
                  {item.images[0] && !failedThumbs[item.id] ? (
                    <img
                      src={item.images[0]}
                      alt={item.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setFailedThumbs((prev) => (prev[item.id] ? prev : { ...prev, [item.id]: true }))
                      }
                      className="w-10 h-10 rounded-lg object-cover bg-slate-100 shrink-0"
                    />
                  ) : (
                    <span className="w-10 h-10 rounded-lg bg-slate-100 flex items-center justify-center text-brand-400 shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 truncate">{item.category_name}</p>
                  </div>
                  <span className="text-xs font-bold text-brand-700 tabular-nums shrink-0">
                    {formatINR(item.base_price)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <Link
            to="/custom-print"
            className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-xs font-semibold shadow-sm transition-all whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Custom Studio</span>
          </Link>

          <a
            href="https://www.instagram.com/flash_printz_trichy"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Flash Printz Instagram"
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:border-pink-300 hover:bg-pink-50/60 text-slate-700 hover:text-pink-700 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <InstagramIcon className="w-3.5 h-3.5 text-pink-600" />
            <span>@flash_printz_trichy</span>
          </a>

          {isAdmin && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-amber-400" />
              <span>Admin</span>
            </Link>
          )}

          {isAuthenticated ? (
            <Link
              to="/account"
              aria-label="Account"
              className="w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 flex items-center justify-center text-xs font-bold text-slate-700 transition-colors shrink-0"
            >
              {profile?.avatar && !avatarError ? (
                <img
                  src={profile.avatar}
                  alt={profile.name || 'Account'}
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarError(true)}
                  className="w-full h-full rounded-xl object-cover"
                />
              ) : initials ? (
                <span>{initials}</span>
              ) : (
                <UserIcon className="w-4 h-4" />
              )}
            </Link>
          ) : (
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => openAuthModal('signin')}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-brand-600" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('signup')}
                className="hidden sm:inline-flex items-center px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Sign Up
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setIsCartOpen(true)}
            className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-900 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <span className="relative">
              <ShoppingBag className="w-4 h-4 text-brand-600" />
              {cartCount > 0 && (
                <span className="absolute -top-2 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                  {cartCount}
                </span>
              )}
            </span>
            <span className="hidden sm:inline tabular-nums">{formatINR(cartSubtotal)}</span>
          </button>
        </div>
      </div>

      <div className="hidden md:block border-t border-slate-100 bg-white/85">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-12 flex items-center justify-between text-xs font-medium text-slate-600">
          <div className="flex items-center gap-5">
            <div ref={catRef} className="relative">
              <button
                type="button"
                aria-expanded={categoriesOpen}
                aria-haspopup="true"
                onClick={() => setCategoriesOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-slate-800 hover:border-brand-300 hover:text-brand-700 font-bold whitespace-nowrap transition-colors"
              >
                <span className="text-brand-600">%</span>
                <span>Categories ({dynamicCategories.length})</span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
              </button>
              {categoriesOpen && (
                <div className="absolute left-0 top-full mt-1.5 w-60 rounded-2xl bg-white border border-slate-200 shadow-xl p-2 z-50">
                  <Link
                    to="/shop"
                    onClick={() => setCategoriesOpen(false)}
                    className="block px-3 py-2 rounded-xl hover:bg-brand-50 text-slate-800 hover:text-brand-700 font-semibold"
                  >
                    All Stickers &amp; Prints
                  </Link>
                  {dynamicCategories.map((cat) => (
                    <Link
                      key={cat.slug}
                      to={`/shop?category=${encodeURIComponent(cat.slug)}`}
                      onClick={() => setCategoriesOpen(false)}
                      className="block px-3 py-2 rounded-xl hover:bg-slate-50 text-slate-600 hover:text-slate-900"
                    >
                      {cat.name}
                    </Link>
                  ))}
                </div>
              )}
            </div>

            <Link
              to="/shop"
              className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-brand-600 transition-colors whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 text-brand-600" />
              <span>All Products</span>
            </Link>
            <Link
              to="/custom-print"
              className="inline-flex items-center gap-1.5 font-semibold text-slate-700 hover:text-brand-600 transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Custom Print Studio</span>
            </Link>
            <Link to="/contact" className="hover:text-brand-600 transition-colors whitespace-nowrap">
              Contact
            </Link>
          </div>

          <a
            href="https://www.instagram.com/flash_printz_trichy"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-brand-600 via-pink-500 to-amber-500 text-white text-xs font-bold shadow-sm hover:opacity-95 transition-opacity whitespace-nowrap"
          >
            <InstagramIcon className="w-3.5 h-3.5" />
            <span>@flash_printz_trichy</span>
          </a>
        </div>
      </div>
    </header>
  );
}
