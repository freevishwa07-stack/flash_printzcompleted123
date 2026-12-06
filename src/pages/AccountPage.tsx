import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Heart,
  LogOut,
  MapPin,
  Package,
  Plus,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { AuthFormPanel } from '../components/auth/MandatoryAuthGate';
import ProductCard from '../components/products/ProductCard';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { formatINR } from '../lib/pricing';
import type { Address } from '../types';

export default function AccountPage() {
  const { isAuthenticated, profile, user, signOut, updateProfile } = useAuth();
  const { orders, products, wishlist, cancelOrder, deleteOrder, showToast } = useStore();
  const { pathname } = useLocation();

  const [activeTab, setActiveTab] = useState<'orders' | 'addresses' | 'wishlist' | 'settings'>(
    pathname === '/wishlist' ? 'wishlist' : 'orders'
  );

  // Cancel modal
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');

  // Address form
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrName, setAddrName] = useState(profile?.name || '');
  const [addrPhone, setAddrPhone] = useState(profile?.phone || '');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('Tamil Nadu');
  const [addrPin, setAddrPin] = useState('');

  // Profile form
  const [editName, setEditName] = useState(profile?.name || '');
  const [editPhone, setEditPhone] = useState(profile?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    if (pathname === '/wishlist') {
      setActiveTab('wishlist');
    }
  }, [pathname]);

  useEffect(() => {
    if (!profile) return;
    setAddrName((prev) => prev || profile.name || '');
    setAddrPhone((prev) => prev || profile.phone || '');
    setEditName((prev) => prev || profile.name || '');
    setEditPhone((prev) => prev || profile.phone || '');
  }, [profile]);

  useEffect(() => {
    if (!cancelOrderId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCancelOrderId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cancelOrderId]);

  const wishlistedProducts = products.filter((p) => wishlist.includes(p.id));
  const myOrders = orders.filter((o) => !user || o.user_id === user.id);

  const handleAddAddress = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (addrPhone.replace(/\D/g, '').length < 10) {
      showToast('Please enter a valid 10-digit phone number.', 'error');
      return;
    }
    if (!/^\d{6}$/.test(addrPin.trim())) {
      showToast('Please enter a valid 6-digit PIN code.', 'error');
      return;
    }
    const nextAddress: Address = {
      id: `addr-${Date.now()}`,
      label: addrLabel.trim() || 'Home',
      fullName: addrName.trim(),
      phone: addrPhone.trim(),
      line1: addrLine1.trim(),
      city: addrCity.trim(),
      state: addrState.trim(),
      postalCode: addrPin.trim(),
    };
    try {
      await updateProfile({ addresses: [...profile.addresses, nextAddress] });
      setAddrLine1('');
      setAddrCity('');
      setAddrPin('');
      showToast('Address saved to your profile.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to save address.', 'error');
    }
  };

  const handleRemoveAddress = async (id: string) => {
    if (!profile) return;
    try {
      await updateProfile({
        addresses: profile.addresses.filter((a) => a.id !== id),
      });
      showToast('Address removed.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to remove address.', 'error');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      await updateProfile({ name: editName.trim(), phone: editPhone.trim() });
      showToast('Profile updated.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Update failed.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmCancel = async (e: FormEvent) => {
    e.preventDefault();
    if (!cancelOrderId) return;
    try {
      await cancelOrder(cancelOrderId, cancelReason);
      showToast('Order cancelled.', 'info');
      setCancelOrderId(null);
      setCancelReason('');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not cancel order.', 'error');
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12">
        <AuthFormPanel
          defaultTab="signin"
          title="My Flash Printz Account"
          subtitle="Sign in or create an account to view orders, saved addresses, and your wishlist."
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <div className="rounded-3xl bg-slate-950 text-white p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-brand-400">
            {profile?.role === 'admin' ? 'Administrator Account' : 'Customer Account'}
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight mt-0.5">
            {profile?.name || user?.email || 'Flash Printz Member'}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {profile?.email || user?.email} {profile?.phone ? `· ${profile.phone}` : ''}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void signOut()}
          className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold inline-flex items-center gap-2"
        >
          <LogOut className="w-4 h-4" />
          <span>Sign Out</span>
        </button>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            { id: 'orders', label: 'My Orders', icon: Package },
            { id: 'addresses', label: 'Saved Addresses', icon: MapPin },
            { id: 'wishlist', label: `My Wishlist (${wishlistedProducts.length})`, icon: Heart },
            { id: 'settings', label: 'Profile Settings', icon: Settings },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                activeTab === tab.id
                  ? 'bg-brand-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'orders' && (
        <div className="space-y-4">
          {myOrders.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200/80 p-10 text-center space-y-3">
              <p className="text-base font-bold text-slate-900">No orders placed yet</p>
              <Link
                to="/shop"
                className="inline-block px-5 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-semibold"
              >
                Explore Sticker Catalog
              </Link>
            </div>
          ) : (
            myOrders.map((order) => (
              <div
                key={order.id}
                className="rounded-2xl bg-white border border-slate-200/80 p-5 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div>
                    <p className="text-sm font-extrabold text-slate-900">
                      Order #{order.order_number}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(order.created_at).toLocaleDateString('en-IN')} · Status:{' '}
                      <span className="font-semibold text-brand-700">{order.status}</span> ·
                      Payment: <span className="font-semibold">{order.payment_status}</span>
                    </p>
                  </div>
                  {order.total_amount > 0 && (
                    <span className="text-base font-extrabold text-slate-900 tabular-nums">
                      {formatINR(order.total_amount)}
                    </span>
                  )}
                </div>

                <div className="space-y-2">
                  {order.items.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between text-xs text-slate-700">
                      <span>
                        {it.title} ({it.sizeLabel} · {it.finishName}) × {it.quantity}
                      </span>
                      {it.lineTotal > 0 && (
                        <span className="font-semibold tabular-nums">{formatINR(it.lineTotal)}</span>
                      )}
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    {(order.status === 'payment_pending' || order.status === 'order_placed') && (
                      <button
                        type="button"
                        onClick={() => setCancelOrderId(order.id)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"
                      >
                        Cancel Order
                      </button>
                    )}
                    {order.status === 'cancelled' && (
                      <button
                        type="button"
                        onClick={() => void deleteOrder(order.id)}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-rose-600 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-3">
            {!profile || profile.addresses.length === 0 ? (
              <div className="rounded-2xl bg-white border border-slate-200/80 p-8 text-center text-sm text-slate-500">
                No saved addresses yet. Add one using the form.
              </div>
            ) : (
              profile.addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="rounded-2xl bg-white border border-slate-200/80 p-4 flex items-start justify-between gap-3"
                >
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-slate-900">
                      {addr.label} · {addr.fullName}
                    </p>
                    <p className="text-slate-600">
                      {addr.line1}, {addr.city}, {addr.state} - {addr.postalCode}
                    </p>
                    <p className="text-slate-500">{addr.phone}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRemoveAddress(addr.id)}
                    aria-label="Remove address"
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>

          <form
            onSubmit={handleAddAddress}
            className="lg:col-span-5 rounded-3xl bg-white border border-slate-200/80 p-6 space-y-3"
          >
            <h2 className="text-sm font-bold text-slate-900 inline-flex items-center gap-1.5">
              <Plus className="w-4 h-4 text-brand-600" />
              <span>Add Delivery Address</span>
            </h2>
            <input
              type="text"
              required
              value={addrLabel}
              onChange={(e) => setAddrLabel(e.target.value)}
              placeholder="Label (Home, Studio)"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={addrName}
              onChange={(e) => setAddrName(e.target.value)}
              placeholder="Recipient Name"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="tel"
              required
              value={addrPhone}
              onChange={(e) => setAddrPhone(e.target.value)}
              placeholder="Phone Number"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={addrLine1}
              onChange={(e) => setAddrLine1(e.target.value)}
              placeholder="Street Address"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={addrCity}
                onChange={(e) => setAddrCity(e.target.value)}
                placeholder="City"
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={addrState}
                onChange={(e) => setAddrState(e.target.value)}
                placeholder="State"
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={addrPin}
                onChange={(e) => setAddrPin(e.target.value)}
                placeholder="PIN"
                className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
            >
              Save Address
            </button>
          </form>
        </div>
      )}

      {activeTab === 'wishlist' && (
        <div>
          {wishlistedProducts.length === 0 ? (
            <div className="rounded-3xl bg-white border border-slate-200/80 p-10 text-center space-y-3">
              <p className="text-base font-bold text-slate-900">Your wishlist is empty</p>
              <Link
                to="/shop"
                className="inline-block px-5 py-2.5 rounded-xl bg-brand-600 text-white text-xs font-semibold"
              >
                Discover Stickers
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {wishlistedProducts.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'settings' && (
        <form
          onSubmit={handleSaveProfile}
          className="max-w-lg rounded-3xl bg-white border border-slate-200/80 p-6 space-y-4"
        >
          <h2 className="text-base font-bold text-slate-900">Profile Settings</h2>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Phone Number</label>
            <input
              type="tel"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={savingProfile}
            className="px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold"
          >
            {savingProfile ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      )}

      {cancelOrderId && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 border border-slate-200 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Cancel Order</h3>
              <button
                type="button"
                onClick={() => setCancelOrderId(null)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="space-y-4">
              <textarea
                required
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (e.g., updating artwork, wrong size)..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold"
              >
                Confirm Cancellation
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
