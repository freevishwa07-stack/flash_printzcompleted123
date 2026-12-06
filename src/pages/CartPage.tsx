import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Minus, Plus, ShoppingBag, Tag, Trash2, X } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { evaluatePromoCode, formatINR } from '../lib/pricing';

export default function CartPage() {
  const {
    cart,
    updateCartQuantity,
    removeFromCart,
    couponCode,
    setCouponCode,
    cartTotals,
    showToast,
  } = useStore();
  const navigate = useNavigate();
  const [promoInput, setPromoInput] = useState(couponCode);

  useEffect(() => {
    setPromoInput(couponCode);
  }, [couponCode]);

  const handleApplyPromo = (e: FormEvent) => {
    e.preventDefault();
    const res = evaluatePromoCode(promoInput, cartTotals.subtotal);
    if (!res.valid) {
      showToast(res.message, 'error');
      return;
    }
    setCouponCode(res.code);
    showToast(res.message, 'success');
  };

  if (cart.length === 0) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center space-y-4">
        <div className="w-16 h-16 mx-auto rounded-2xl bg-brand-50 text-brand-600 flex items-center justify-center">
          <ShoppingBag className="w-8 h-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-slate-900">Your print bag is empty</h1>
        <p className="text-sm text-slate-600">
          Add sticker packs from the catalog or create custom die-cut prints in the Studio.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Link
            to="/shop"
            className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
          >
            Browse Catalog
          </Link>
          <Link
            to="/custom-print"
            className="px-5 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold"
          >
            Custom Studio
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
        Shopping Cart ({cart.reduce((s, i) => s + i.quantity, 0)} items)
      </h1>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-4">
          {cart.map((item) => (
            <div
              key={item.cartItemId}
              className="rounded-2xl bg-white border border-slate-200/80 p-4 sm:p-5 flex flex-col sm:flex-row gap-4"
            >
              {item.image ? (
                <img
                  src={item.image}
                  alt={item.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full sm:w-28 aspect-[4/3] sm:aspect-square rounded-xl object-cover bg-slate-100 border border-slate-200 shrink-0"
                />
              ) : (
                <div className="w-full sm:w-28 aspect-[4/3] sm:aspect-square rounded-xl bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center text-slate-400">
                  <ShoppingBag className="w-6 h-6" />
                </div>
              )}
              <div className="flex-1 min-w-0 flex flex-col justify-between gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Link
                      to={`/product/${item.slug}`}
                      className="text-base font-bold text-slate-900 hover:text-brand-600"
                    >
                      {item.title}
                    </Link>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.sizeLabel} · {item.finishName}
                    </p>
                    {item.customNotes && (
                      <p className="text-xs text-slate-600 mt-1">Note: {item.customNotes}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.cartItemId)}
                    aria-label="Remove item"
                    className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div className="inline-flex items-center rounded-xl border border-slate-200 bg-slate-50">
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.cartItemId, item.quantity - 1)}
                      className="p-2 text-slate-600 hover:text-slate-900"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-3 text-xs font-bold text-slate-900 tabular-nums">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.cartItemId, item.quantity + 1)}
                      className="p-2 text-slate-600 hover:text-slate-900"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <span className="text-base font-extrabold text-slate-900 tabular-nums">
                    {formatINR(item.unitPrice * item.quantity)}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        <aside className="lg:col-span-4 rounded-3xl bg-white border border-slate-200/80 p-6 space-y-5">
          <h2 className="text-base font-bold text-slate-900">Order Summary</h2>

          <form onSubmit={handleApplyPromo} className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700">Promo Code</label>
              {cartTotals.appliedCoupon && (
                <button
                  type="button"
                  onClick={() => {
                    setCouponCode('');
                    setPromoInput('');
                    showToast('Promo code removed.', 'info');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-700"
                >
                  <X className="w-3 h-3" />
                  <span>Remove {cartTotals.appliedCoupon}</span>
                </button>
              )}
            </div>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value)}
                  placeholder="FLASH20, PRINT50..."
                  className="w-full rounded-xl border border-slate-200 pl-8 pr-3 py-2 text-xs uppercase"
                />
              </div>
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold"
              >
                Apply
              </button>
            </div>
            <p className="text-[11px] text-slate-500">
              Codes: FLASH20 (20% off ₹299+), PRINT50 (₹50 off ₹399+), FREESHIP, BULK60 (30% off ₹1500+)
            </p>
          </form>

          <div className="space-y-2 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {formatINR(cartTotals.subtotal)}
              </span>
            </div>
            {cartTotals.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount ({cartTotals.appliedCoupon})</span>
                <span className="font-semibold tabular-nums">
                  -{formatINR(cartTotals.discount)}
                </span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-extrabold text-slate-900">
              <span>Total</span>
              <span className="tabular-nums">{formatINR(cartTotals.totalAmount)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/checkout')}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <span>Proceed to Checkout</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </aside>
      </div>
    </div>
  );
}
