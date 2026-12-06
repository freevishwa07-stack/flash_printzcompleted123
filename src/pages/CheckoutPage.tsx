import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import confetti from 'canvas-confetti';
import { CheckCircle2, CreditCard, Lock, ShieldCheck } from 'lucide-react';
import { AuthFormPanel } from '../components/auth/MandatoryAuthGate';
import UpiPayment from '../components/checkout/UpiPayment';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { insertOrderResiliently } from '../lib/orderInsert';
import { formatINR } from '../lib/pricing';
import { loadRazorpayCheckoutScript } from '../lib/razorpay';
import { supabase } from '../lib/supabase';
import type { CheckoutSessionResponse, Order } from '../types';

export default function CheckoutPage() {
  const { session, user, profile } = useAuth();
  const {
    cart,
    couponCode,
    deliverySpeed,
    cartTotals,
    clearCart,
    refreshOrders,
    showToast,
  } = useStore();

  const savedAddr = profile?.addresses[0];
  const [fullName, setFullName] = useState(savedAddr?.fullName || profile?.name || '');
  const [phone, setPhone] = useState(savedAddr?.phone || profile?.phone || '');
  const [line1, setLine1] = useState(savedAddr?.line1 || '');
  const [city, setCity] = useState(savedAddr?.city || 'Trichy');
  const [stateName, setStateName] = useState(savedAddr?.state || 'Tamil Nadu');
  const [postalCode, setPostalCode] = useState(savedAddr?.postalCode || '620019');

  const [checkoutSession, setCheckoutSession] = useState<CheckoutSessionResponse | null>(null);
  const [loadingSession, setLoadingSession] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'upi'>('upi');
  const userToggledMethodRef = useRef(false);
  const [upiTransactionId, setUpiTransactionId] = useState('');
  const [paymentProofUrl, setPaymentProofUrl] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);
  const [paymentStepLabel, setPaymentStepLabel] = useState('');
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [verificationMsg, setVerificationMsg] = useState('');
  const [checkingVerification, setCheckingVerification] = useState(false);

  useEffect(() => {
    if (!profile) return;
    const addr = profile.addresses[0];
    setFullName((prev) => prev || addr?.fullName || profile.name || '');
    setPhone((prev) => prev || addr?.phone || profile.phone || '');
    if (addr) {
      setLine1((prev) => prev || addr.line1 || '');
      if (addr.city) setCity((prev) => (prev === 'Trichy' ? addr.city : prev || addr.city));
      if (addr.state)
        setStateName((prev) => (prev === 'Tamil Nadu' ? addr.state : prev || addr.state));
      if (addr.postalCode)
        setPostalCode((prev) => (prev === '620019' ? addr.postalCode : prev || addr.postalCode));
    }
  }, [profile]);

  useEffect(() => {
    if (!session?.access_token || cart.length === 0 || placedOrder) return;

    let cancelled = false;
    setLoadingSession(true);

    fetch('/api/checkout/create-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        items: cart.map((item) => ({
          productId: item.productId,
          sizeLabel: item.sizeLabel,
          finishName: item.finishName,
          quantity: item.quantity,
        })),
        couponCode,
        deliverySpeed,
      }),
    })
      .then(async (resp) => {
        const data = (await resp.json().catch(() => ({}))) as CheckoutSessionResponse & {
          error?: string;
        };
        if (!resp.ok) {
          throw new Error(data.error || 'Could not verify checkout session prices on server.');
        }
        if (!cancelled) {
          setCheckoutSession(data);
          if (data.razorpayEnabled && !userToggledMethodRef.current) {
            setPaymentMethod('razorpay');
          }
        }
      })
      .catch(() => {
        // Fallback smoothly to client-calculated totals if session lookup cannot complete
      })
      .finally(() => {
        if (!cancelled) setLoadingSession(false);
      });

    return () => {
      cancelled = true;
    };
  }, [cart, couponCode, deliverySpeed, placedOrder, session?.access_token]);

  const handleCheckVerification = async () => {
    if (!session?.access_token) return;
    setCheckingVerification(true);
    try {
      const resp = await fetch('/api/checkout/verify-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          sessionId: checkoutSession?.sessionId,
          orderNumber: placedOrder?.order_number,
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as {
        verified?: boolean;
        status?: string;
        paymentStatus?: string;
        message?: string;
      };
      setVerificationMsg(
        data.message ||
          `Status: ${data.status || 'payment_pending'} (${data.paymentStatus || 'unverified'})`
      );
    } catch (err) {
      setVerificationMsg(
        err instanceof Error ? err.message : 'Unable to check verification status.'
      );
    } finally {
      setCheckingVerification(false);
    }
  };

  const handlePlaceOrder = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !session?.access_token) {
      showToast('Please sign in to submit your order.', 'error');
      return;
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (phoneDigits.length < 10) {
      showToast('Please enter a valid 10-digit mobile phone number.', 'error');
      return;
    }

    if (!/^\d{6}$/.test(postalCode.trim())) {
      showToast('Please enter a valid 6-digit PIN code.', 'error');
      return;
    }

    if (paymentMethod === 'razorpay') {
      setPlacingOrder(true);
      setPaymentStepLabel('Preparing Razorpay Test Checkout...');
      try {
        let activeSession = checkoutSession;
        if (
          !activeSession?.razorpayEnabled ||
          !activeSession.razorpayOrderId ||
          !activeSession.razorpayKeyId
        ) {
          const sessResp = await fetch('/api/checkout/create-session', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              items: cart.map((item) => ({
                productId: item.productId,
                sizeLabel: item.sizeLabel,
                finishName: item.finishName,
                quantity: item.quantity,
              })),
              couponCode,
              deliverySpeed,
            }),
          });
          const sessData = (await sessResp.json().catch(() => ({}))) as CheckoutSessionResponse & {
            error?: string;
          };
          if (!sessResp.ok) {
            throw new Error(sessData.error || 'Could not create Razorpay test order.');
          }
          setCheckoutSession(sessData);
          activeSession = sessData;
        }

        if (
          !activeSession?.razorpayEnabled ||
          !activeSession.razorpayOrderId ||
          !activeSession.razorpayKeyId
        ) {
          throw new Error(
            activeSession?.razorpayMessage ||
              'Razorpay Test Mode keys are not configured on the server.'
          );
        }

        const scriptReady = await loadRazorpayCheckoutScript();
        if (!scriptReady || !window.Razorpay) {
          throw new Error('Could not load Razorpay Checkout SDK. Check your internet connection.');
        }

        const shippingPayload = {
          fullName: fullName.trim(),
          phone: phone.trim(),
          line1: line1.trim(),
          city: city.trim(),
          state: stateName.trim(),
          postalCode: postalCode.trim(),
        };

        const rzp = new window.Razorpay({
          key: activeSession.razorpayKeyId,
          amount: activeSession.amountInPaise,
          currency: activeSession.currency || 'INR',
          name: 'Flash Printz',
          description: `Test Mode Order (${cart.length} item${cart.length === 1 ? '' : 's'})`,
          order_id: activeSession.razorpayOrderId,
          prefill: {
            name: shippingPayload.fullName,
            email: user.email || '',
            contact: phoneDigits.slice(-10),
          },
          notes: {
            mode: 'test',
            session_id: activeSession.sessionId,
          },
          theme: {
            color: '#7c3aed',
          },
          modal: {
            ondismiss: () => {
              setPlacingOrder(false);
              setPaymentStepLabel('');
              showToast('Razorpay test payment popup closed before completion.', 'info');
            },
          },
          handler: async (rzpResponse) => {
            setPaymentStepLabel('Verifying Razorpay Test Payment...');
            try {
              const verifyResp = await fetch('/api/checkout/verify-session', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({
                  razorpay_order_id: rzpResponse.razorpay_order_id,
                  razorpay_payment_id: rzpResponse.razorpay_payment_id,
                  razorpay_signature: rzpResponse.razorpay_signature,
                  items: cart.map((item) => ({
                    productId: item.productId,
                    sizeLabel: item.sizeLabel,
                    finishName: item.finishName,
                    quantity: item.quantity,
                    customArtworkUrl: item.customArtworkUrl,
                    customNotes: item.customNotes,
                  })),
                  couponCode,
                  deliverySpeed,
                  shippingAddress: shippingPayload,
                }),
              });

              const verifyData = (await verifyResp.json().catch(() => ({}))) as {
                verified?: boolean;
                order?: Order;
                error?: string;
              };

              if (!verifyResp.ok || !verifyData.verified || !verifyData.order) {
                throw new Error(
                  verifyData.error || 'Razorpay payment signature verification failed.'
                );
              }

              setPlacedOrder(verifyData.order);
              clearCart();
              await refreshOrders();
              confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
              showToast(
                `Payment verified! Order #${verifyData.order.order_number} placed successfully.`,
                'success'
              );
            } catch (err) {
              showToast(
                err instanceof Error ? err.message : 'Payment verification failed.',
                'error'
              );
            } finally {
              setPlacingOrder(false);
              setPaymentStepLabel('');
            }
          },
        });

        rzp.on('payment.failed', (failure) => {
          setPlacingOrder(false);
          setPaymentStepLabel('');
          showToast(
            failure?.error?.description || 'Razorpay test payment failed. Please try again.',
            'error'
          );
        });

        rzp.open();
      } catch (err) {
        setPlacingOrder(false);
        setPaymentStepLabel('');
        showToast(
          err instanceof Error ? err.message : 'Could not initialize Razorpay checkout.',
          'error'
        );
      }
      return;
    }

    setPlacingOrder(true);
    setPaymentStepLabel('Creating Order...');
    try {
      const subtotal = checkoutSession?.subtotal ?? cartTotals.subtotal;
      const discount = checkoutSession?.discount ?? cartTotals.discount;
      const deliveryFee = checkoutSession?.deliveryFee ?? cartTotals.deliveryFee;
      const tax = checkoutSession?.tax ?? cartTotals.tax;
      const totalAmount = checkoutSession?.totalAmount ?? cartTotals.totalAmount;
      const appliedCoupon = checkoutSession?.couponCode ?? cartTotals.appliedCoupon;

      const orderNumber = `FP-${Date.now().toString().slice(-6)}`;
      const data = await insertOrderResiliently({
        order_number: orderNumber,
        user_id: user.id,
        customer_email: user.email || '',
        status: 'payment_pending',
        payment_method: 'upi',
        payment_status: 'pending',
        delivery_speed: deliverySpeed,
        subtotal,
        discount,
        coupon_code: appliedCoupon,
        delivery_fee: deliveryFee,
        tax,
        total_amount: totalAmount,
        upi_transaction_id: upiTransactionId.trim(),
        payment_proof_url: paymentProofUrl,
        razorpay_order_id: null,
        razorpay_payment_id: null,
        razorpay_signature: null,
        shipping_address: {
          id: `addr-${Date.now()}`,
          label: 'Checkout Delivery',
          fullName: fullName.trim(),
          phone: phone.trim(),
          line1: line1.trim(),
          city: city.trim(),
          state: stateName.trim(),
          postalCode: postalCode.trim(),
        },
        items: cart.map((item) => ({
          productId: item.productId,
          title: item.title,
          image: item.image,
          sizeLabel: item.sizeLabel,
          finishName: item.finishName,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          lineTotal: item.unitPrice * item.quantity,
          customArtworkUrl: item.customArtworkUrl,
          customNotes: item.customNotes,
        })),
      });

      setPlacedOrder(data);
      clearCart();
      await refreshOrders();
      confetti({ particleCount: 90, spread: 70, origin: { y: 0.6 } });
      showToast(`Your order #${orderNumber} has been placed successfully!`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Checkout submission failed.', 'error');
    } finally {
      setPlacingOrder(false);
      setPaymentStepLabel('');
    }
  };

  if (placedOrder) {
    return (
      <div className="max-w-xl mx-auto px-4 py-14">
        <div className="rounded-3xl bg-white border border-slate-200/80 p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold text-slate-900">
              Your order has been placed successfully!
            </h1>
            <p className="text-base font-extrabold text-brand-700">
              Order ID: #{placedOrder.order_number}
            </p>
            <p className="text-sm text-slate-600">
              Thank you for shopping with Flash Printz. Your order details have been received
              successfully.
            </p>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-200 p-4 text-xs text-slate-700 space-y-2 text-left">
            {placedOrder.items.map((item, idx) => (
              <div key={idx} className="flex items-center justify-between gap-2">
                <span className="font-medium truncate">
                  {item.title} ({item.sizeLabel}) × {item.quantity}
                </span>
                <span className="font-bold tabular-nums shrink-0">
                  {formatINR(item.lineTotal)}
                </span>
              </div>
            ))}
            <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-sm font-extrabold text-slate-900">
              <span>Total Amount</span>
              <span className="tabular-nums">{formatINR(placedOrder.total_amount)}</span>
            </div>
            {placedOrder.razorpay_payment_id && (
              <div className="pt-1 flex items-center justify-between gap-2 text-[11px] text-emerald-700 font-semibold">
                <span>Razorpay Payment ID (Test Mode)</span>
                <span className="font-mono">{placedOrder.razorpay_payment_id}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Link
              to="/account"
              className="flex-1 py-2.5 px-4 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold"
            >
              View My Orders
            </Link>
            <Link
              to="/shop"
              className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">Your cart is empty</h1>
        <Link
          to="/shop"
          className="inline-block px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold"
        >
          Browse Stickers
        </Link>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 space-y-6">
        <div className="text-center space-y-1.5">
          <p className="text-xs font-semibold text-brand-700">Checkout · {cart.length} Item{cart.length === 1 ? '' : 's'} Saved</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Sign In to Complete Your Order
          </h1>
          <p className="text-sm text-slate-600">
            Your cart items stay saved while you sign in or create your customer account.
          </p>
        </div>
        <AuthFormPanel
          defaultTab="signup"
          title="Continue to Checkout"
          subtitle="Create a quick account or sign in to complete your order."
        />
      </div>
    );
  }

  const displayTotal = checkoutSession?.totalAmount ?? cartTotals.totalAmount;
  const displaySubtotal = checkoutSession?.subtotal ?? cartTotals.subtotal;
  const displayDiscount = checkoutSession?.discount ?? cartTotals.discount;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-brand-700">Checkout</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
            Order Details &amp; Payment
          </h1>
        </div>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          <div className="rounded-3xl bg-white border border-slate-200/80 p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900">1. Customer &amp; Contact Details</h2>

            {profile && profile.addresses.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {profile.addresses.map((addr) => (
                  <button
                    key={addr.id}
                    type="button"
                    onClick={() => {
                      setFullName(addr.fullName);
                      setPhone(addr.phone);
                      setLine1(addr.line1);
                      setCity(addr.city);
                      setStateName(addr.state);
                      setPostalCode(addr.postalCode);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-slate-200 hover:border-brand-500 text-xs font-semibold text-slate-700"
                  >
                    Use {addr.label} ({addr.city})
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Phone</label>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Street Address &amp; Landmark
              </label>
              <input
                type="text"
                required
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                placeholder="House/Flat No, Street, Area"
                className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">State</label>
                <input
                  type="text"
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">PIN Code</label>
                <input
                  type="text"
                  required
                  value={postalCode}
                  onChange={(e) => setPostalCode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-900"
                />
              </div>
            </div>
          </div>

          <div className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-slate-900">2. Choose Payment Method</h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                Server-Verified Pricing
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  userToggledMethodRef.current = true;
                  setPaymentMethod('razorpay');
                }}
                className={`p-4 rounded-2xl border text-left transition-all space-y-1.5 ${
                  paymentMethod === 'razorpay'
                    ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                    <CreditCard className="w-4 h-4 text-brand-600" />
                    Razorpay Checkout
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 text-[10px] font-extrabold uppercase">
                    Test Mode
                  </span>
                </div>
                <p className="text-xs text-slate-600">
                  Cards, UPI, NetBanking &amp; Wallets via Razorpay Standard Checkout.
                </p>
              </button>

              <button
                type="button"
                onClick={() => {
                  userToggledMethodRef.current = true;
                  setPaymentMethod('upi');
                }}
                className={`p-4 rounded-2xl border text-left transition-all space-y-1.5 ${
                  paymentMethod === 'upi'
                    ? 'border-brand-600 bg-brand-50/60 ring-1 ring-brand-600/20'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-slate-900">Direct UPI QR / UTR</span>
                </div>
                <p className="text-xs text-slate-600">
                  Scan QR or open any UPI app directly and attach UTR reference.
                </p>
              </button>
            </div>
          </div>

          {paymentMethod === 'razorpay' ? (
            <div className="rounded-3xl bg-white border border-slate-200/80 p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    Razorpay Standard Checkout (Test Mode)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Secure popup supporting test cards, test UPI IDs, and instant signature verification.
                  </p>
                </div>
                <span className="text-lg font-extrabold text-brand-700 tabular-nums">
                  {formatINR(displayTotal)}
                </span>
              </div>

              {checkoutSession?.razorpayEnabled ? (
                <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-3.5 flex items-start gap-2.5 text-xs text-emerald-900">
                  <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <p className="font-bold">Razorpay Test Mode Ready</p>
                    <p className="text-emerald-800">
                      Click <strong>Pay with Razorpay (Test)</strong> below to open the Razorpay
                      checkout modal. No real money is charged in Test Mode.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 space-y-1">
                  <p className="font-bold">Razorpay Test Mode Not Enabled Yet</p>
                  <p>
                    {checkoutSession?.razorpayMessage ||
                      'Set RAZORPAY_KEY_ID (rzp_test_...) and RAZORPAY_KEY_SECRET in your Vercel environment variables, or use Direct UPI QR / UTR.'}
                  </p>
                </div>
              )}
            </div>
          ) : (
            <UpiPayment
              amount={displayTotal}
              upiIntentUrl={
                checkoutSession?.upiIntentUrl ||
                `upi://pay?pa=flashprintz@upi&pn=Flash%20Printz&am=${displayTotal.toFixed(
                  2
                )}&cu=INR`
              }
              qrImagePath={checkoutSession?.qrImagePath || '/images/flash-printz-upi-qr.jpg'}
              upiTransactionId={upiTransactionId}
              onUpiTransactionIdChange={setUpiTransactionId}
              paymentProofUrl={paymentProofUrl}
              onPaymentProofUrlChange={setPaymentProofUrl}
              onCheckVerification={handleCheckVerification}
              verificationStatusMessage={verificationMsg}
              checkingVerification={checkingVerification}
            />
          )}
        </div>

        <aside className="lg:col-span-5 rounded-3xl bg-white border border-slate-200/80 p-6 space-y-5 lg:sticky lg:top-28">
          <h2 className="text-base font-bold text-slate-900">Order Summary</h2>

          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {cart.map((item) => (
              <div key={item.cartItemId} className="flex items-center gap-3 text-xs">
                {item.image ? (
                  <img
                    src={item.image}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover bg-slate-100 shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-slate-100 shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-slate-900 truncate">{item.title}</p>
                  <p className="text-slate-500 truncate">
                    {item.sizeLabel} · {item.finishName} × {item.quantity}
                  </p>
                </div>
                <span className="font-bold text-slate-900 tabular-nums">
                  {formatINR(item.unitPrice * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="space-y-2 text-sm border-t border-slate-100 pt-4">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {loadingSession ? 'Calculating...' : formatINR(displaySubtotal)}
              </span>
            </div>
            {displayDiscount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Promo Discount</span>
                <span className="font-semibold tabular-nums">-{formatINR(displayDiscount)}</span>
              </div>
            )}
            <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-extrabold text-slate-900">
              <span>Total Payable</span>
              <span className="tabular-nums">{formatINR(displayTotal)}</span>
            </div>
          </div>

          <button
            type="submit"
            disabled={
              placingOrder ||
              loadingSession ||
              (paymentMethod === 'razorpay' && !checkoutSession?.razorpayEnabled)
            }
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 disabled:opacity-50 text-white text-sm font-bold shadow-sm"
          >
            {placingOrder
              ? paymentStepLabel || 'Processing...'
              : paymentMethod === 'razorpay'
              ? `Pay ${formatINR(displayTotal)} via Razorpay (Test)`
              : `Place Order (${formatINR(displayTotal)})`}
          </button>
        </aside>
      </form>
    </div>
  );
}
