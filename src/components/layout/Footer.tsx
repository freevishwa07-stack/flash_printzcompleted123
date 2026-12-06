import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MapPin, Phone, ShieldCheck, Zap } from 'lucide-react';
import InstagramIcon from '../icons/InstagramIcon';
import { useStore } from '../../context/StoreContext';

export default function Footer() {
  const { products } = useStore();

  const categories = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      if (p.category && p.category_name && !map.has(p.category)) {
        map.set(p.category, p.category_name);
      }
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [products]);

  return (
    <>
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800/80 pb-20 md:pb-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
          <div className="space-y-4">
            <Link to="/" className="inline-flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-600 via-indigo-600 to-electric-pink flex items-center justify-center">
                <Zap className="w-5 h-5 text-white" />
              </span>
              <span className="text-lg font-extrabold tracking-tight text-white">
                FLASH <span className="text-brand-400">PRINTZ</span>
              </span>
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed">
              Precision Prints &amp; Custom Stickers. Waterproof PVC vinyl die-cuts, holographic
              decals, and archival art prints crafted in Trichy and shipped across India.
            </p>
            <a
              href="https://www.instagram.com/flash_printz_trichy"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-3 p-3 rounded-2xl bg-slate-900 border border-slate-800 hover:border-pink-500/40 transition-colors"
            >
              <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 via-pink-600 to-violet-600 flex items-center justify-center text-white shrink-0">
                <InstagramIcon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">@flash_printz_trichy</p>
                <p className="text-[11px] text-slate-400">Daily drops &amp; studio reels</p>
              </div>
            </a>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white mb-4">Categories</h3>
            <ul className="space-y-2.5 text-sm">
              {categories.length > 0 ? (
                categories.slice(0, 7).map((cat) => (
                  <li key={cat.slug}>
                    <Link
                      to={`/shop?category=${encodeURIComponent(cat.slug)}`}
                      className="text-slate-400 hover:text-white transition-colors"
                    >
                      {cat.name}
                    </Link>
                  </li>
                ))
              ) : (
                <>
                  <li>
                    <Link to="/shop" className="text-slate-400 hover:text-white transition-colors">
                      All Custom Stickers
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/custom-print"
                      className="text-slate-400 hover:text-white transition-colors"
                    >
                      Upload Custom Design
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div>
            <h3 className="text-sm font-bold text-white mb-4">Customer Care</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link to="/custom-print" className="text-slate-400 hover:text-white transition-colors">
                  Custom Print Studio
                </Link>
              </li>
              <li>
                <Link to="/account" className="text-slate-400 hover:text-white transition-colors">
                  My Account &amp; Orders
                </Link>
              </li>
              <li>
                <Link to="/about" className="text-slate-400 hover:text-white transition-colors">
                  About Flash Printz
                </Link>
              </li>
              <li>
                <Link to="/contact" className="text-slate-400 hover:text-white transition-colors">
                  Contact Support
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-white mb-4">Contact Studio</h3>
            <p className="text-sm text-slate-400 flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-brand-400 shrink-0 mt-0.5" />
              <span>Flash Printz Creative Hub, Oil Mill, Kattur, Trichy</span>
            </p>
            <a
              href="https://wa.me/917708750906"
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-slate-400 hover:text-white flex items-center gap-2.5 transition-colors"
            >
              <Phone className="w-4 h-4 text-emerald-400 shrink-0" />
              <span className="tabular-nums">WhatsApp: +91 77087 50906</span>
            </a>
            <a
              href="mailto:flashprintztrichy@gmail.com"
              className="text-sm text-slate-400 hover:text-white flex items-center gap-2.5 transition-colors"
            >
              <Mail className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>flashprintztrichy@gmail.com</span>
            </a>

            <div className="pt-3 flex flex-wrap items-center gap-2 text-xs">
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-300 font-medium">
                UPI / GPay
              </span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 font-medium">
                Razorpay Ready
              </span>
            </div>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 border-t border-slate-900 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500">
          <p>© {new Date().getFullYear()} Flash Printz — Precision Prints &amp; Custom Stickers.</p>
          <Link
            to="/admin"
            className="text-slate-500 hover:text-slate-300 inline-flex items-center gap-1.5 transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Admin Portal</span>
          </Link>
        </div>
      </footer>

      <a
        href="https://www.instagram.com/flash_printz_trichy"
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Follow Flash Printz on Instagram"
        className="fixed bottom-[4.75rem] md:bottom-6 right-3 sm:right-5 z-30 rounded-full bg-gradient-to-r from-brand-600 via-pink-500 to-amber-500 text-white px-4 py-2 shadow-xl hover:scale-[1.03] transition-transform flex items-center gap-2.5"
      >
        <span className="relative flex items-center justify-center">
          <InstagramIcon className="w-5 h-5" />
          <span className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-amber-300" />
        </span>
        <span className="flex flex-col text-left leading-none">
          <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-95">
            Follow Us On
          </span>
          <span className="text-xs font-extrabold mt-0.5">Instagram</span>
        </span>
      </a>
    </>
  );
}
