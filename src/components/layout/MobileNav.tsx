import { Link, useLocation } from 'react-router-dom';
import { Home, ShoppingBag, Sparkles, Store, User } from 'lucide-react';
import { useStore } from '../../context/StoreContext';

export default function MobileNav() {
  const { pathname } = useLocation();
  const { cartCount, setIsCartOpen } = useStore();

  return (
    <nav
      aria-label="Mobile Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="flex items-center justify-around h-14">
        <Link
          to="/"
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[52px] text-[11px] font-medium ${
            pathname === '/' ? 'text-brand-600' : 'text-slate-500'
          }`}
        >
          <Home className="w-5 h-5" />
          <span>Home</span>
        </Link>

        <Link
          to="/shop"
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[52px] text-[11px] font-medium ${
            pathname.startsWith('/shop') ? 'text-brand-600' : 'text-slate-500'
          }`}
        >
          <Store className="w-5 h-5" />
          <span>Shop</span>
        </Link>

        <Link
          to="/custom-print"
          aria-label="Custom Studio"
          className={`-mt-5 w-12 h-12 rounded-full bg-gradient-to-br from-brand-600 via-indigo-600 to-electric-pink text-white shadow-lg flex items-center justify-center border-4 border-white ${
            pathname.startsWith('/custom-print') ? 'ring-2 ring-brand-500' : ''
          }`}
        >
          <Sparkles className="w-5 h-5" />
        </Link>

        <button
          type="button"
          onClick={() => setIsCartOpen(true)}
          className="relative flex flex-col items-center justify-center gap-0.5 min-w-[52px] text-[11px] font-medium text-slate-500"
        >
          <span className="relative">
            <ShoppingBag className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-brand-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {cartCount}
              </span>
            )}
          </span>
          <span>Cart</span>
        </button>

        <Link
          to="/account"
          className={`flex flex-col items-center justify-center gap-0.5 min-w-[52px] text-[11px] font-medium ${
            pathname.startsWith('/account') ? 'text-brand-600' : 'text-slate-500'
          }`}
        >
          <User className="w-5 h-5" />
          <span>Account</span>
        </Link>
      </div>
    </nav>
  );
}
