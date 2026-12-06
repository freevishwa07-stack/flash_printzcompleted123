import { useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Package,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/pricing';
import type { OrderStatus } from '../types';

const STAGES: Array<{ id: OrderStatus; label: string }> = [
  { id: 'order_placed', label: 'Order Placed' },
  { id: 'artwork_approved', label: 'Artwork Approved' },
  { id: 'in_production', label: 'In Production' },
  { id: 'quality_checked', label: 'Quality Checked' },
  { id: 'shipped', label: 'Shipped' },
  { id: 'delivered', label: 'Delivered' },
];

export default function TrackOrderPage() {
  const { isAuthenticated, openAuthModal } = useAuth();
  const { orders } = useStore();
  const [searchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('order') || '');

  const matchedOrder = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orders[0] || null;
    return (
      orders.find(
        (o) =>
          o.order_number.toLowerCase() === q ||
          o.tracking_number.toLowerCase() === q ||
          o.shipping_address?.phone?.toLowerCase().includes(q)
      ) || null
    );
  }, [orders, query]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
  };

  const stageIndex = matchedOrder
    ? STAGES.findIndex((s) => s.id === matchedOrder.status)
    : -1;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8">
      <div className="text-center space-y-2">
        <p className="text-xs font-semibold text-brand-700">Live Print Tracking</p>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Track Your Flash Printz Order
        </h1>
        <p className="text-sm text-slate-600">
          Search by Order ID (e.g. FP-123456), Courier Tracking Number, or Phone Number.
        </p>
      </div>

      <form onSubmit={handleSearch} className="flex gap-2 max-w-xl mx-auto">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Order ID, tracking number, or mobile phone..."
            className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-4 py-3 text-sm text-slate-900 focus:outline-none focus:border-brand-500"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
        >
          Track
        </button>
      </form>

      {!matchedOrder ? (
        <div className="rounded-3xl bg-white border border-slate-200/80 p-10 text-center space-y-3">
          <Package className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="text-base font-bold text-slate-900">
            {isAuthenticated ? 'No matching order found' : 'Sign in to view and track your orders'}
          </p>
          <p className="text-xs text-slate-500">
            {isAuthenticated
              ? 'Verify your Order ID or view all your orders under My Account.'
              : 'Sign in with your customer account to view live order status and courier tracking.'}
          </p>
          {!isAuthenticated && (
            <button
              type="button"
              onClick={() => openAuthModal('signin')}
              className="mt-1 px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
            >
              Sign In to Track Orders
            </button>
          )}
        </div>
      ) : (
        <div className="rounded-3xl bg-white border border-slate-200/80 p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <p className="text-xs font-semibold text-brand-700">Order #{matchedOrder.order_number}</p>
              <h2 className="text-xl font-extrabold text-slate-900">
                {matchedOrder.shipping_address?.fullName || matchedOrder.customer_email}
              </h2>
            </div>
            <div className="text-right">
              <p className="text-lg font-extrabold text-slate-900 tabular-nums">
                {formatINR(matchedOrder.total_amount)}
              </p>
              <p className="text-xs text-slate-500">
                Payment: <span className="font-semibold">{matchedOrder.payment_status}</span>
              </p>
            </div>
          </div>

          {matchedOrder.status === 'payment_pending' && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-900">
              <Clock className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="font-bold">Awaiting Payment Verification (payment_pending)</p>
                <p>
                  Once your UPI payment is verified by Flash Printz Studio, your order enters
                  Artwork Approval and Production.
                </p>
              </div>
            </div>
          )}

          {matchedOrder.status === 'cancelled' && (
            <div className="rounded-2xl bg-rose-50 border border-rose-200 p-4 flex items-start gap-3 text-xs text-rose-900">
              <XCircle className="w-5 h-5 text-rose-600 shrink-0" />
              <div>
                <p className="font-bold">Order Cancelled</p>
                <p>{matchedOrder.cancellation_reason || 'This order was cancelled.'}</p>
              </div>
            </div>
          )}

          {matchedOrder.status !== 'cancelled' && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
              {STAGES.map((stage, idx) => {
                const reached = stageIndex >= idx;
                return (
                  <div
                    key={stage.id}
                    className={`rounded-2xl border p-3 text-center space-y-1.5 ${
                      reached
                        ? 'border-brand-600 bg-brand-50 text-brand-900'
                        : 'border-slate-200 bg-slate-50 text-slate-400'
                    }`}
                  >
                    <div className="flex justify-center">
                      {reached ? (
                        <CheckCircle2 className="w-5 h-5 text-brand-600" />
                      ) : (
                        <AlertCircle className="w-5 h-5 text-slate-300" />
                      )}
                    </div>
                    <p className="text-[11px] font-bold leading-tight">{stage.label}</p>
                  </div>
                );
              })}
            </div>
          )}

          {matchedOrder.tracking_number && (
            <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                <Truck className="w-4 h-4 text-brand-600" />
                <span>
                  {matchedOrder.courier_name || 'Courier'}: {matchedOrder.tracking_number}
                </span>
              </span>
              {matchedOrder.estimated_delivery && (
                <span className="text-slate-500">ETA: {matchedOrder.estimated_delivery}</span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
