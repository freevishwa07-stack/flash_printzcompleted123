import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { useAuth, type AuthModalTab } from '../../context/AuthContext';

interface AuthFormPanelProps {
  defaultTab?: AuthModalTab;
  onSuccess?: () => void;
  onClose?: () => void;
  title?: string;
  subtitle?: string;
}

export function AuthFormPanel({
  defaultTab = 'signin',
  onSuccess,
  onClose,
  title,
  subtitle,
}: AuthFormPanelProps) {
  const {
    isConfigured,
    signInCustomer,
    signUpCustomer,
    signInWithGoogle,
    resetPassword,
    verifyAdminKey,
  } = useAuth();
  const navigate = useNavigate();

  const [tab, setTab] = useState<AuthModalTab>(defaultTab);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Admin key unlock state
  const [adminKeyInput, setAdminKeyInput] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminLoading, setAdminLoading] = useState(false);

  useEffect(() => {
    setTab(defaultTab);
    setErrorMsg('');
    setNoticeMsg('');
    setAdminError('');
  }, [defaultTab]);

  const handleCustomerSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setNoticeMsg('');

    if (tab === 'signup') {
      if (!fullName.trim()) {
        setErrorMsg('Please enter your full name.');
        return;
      }
      if (!phone.trim() || phone.trim().length < 8) {
        setErrorMsg('Please enter a valid mobile phone number.');
        return;
      }
      if (password.length < 6) {
        setErrorMsg('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      if (tab === 'signin') {
        await signInCustomer(email, password);
        onSuccess?.();
      } else {
        const result = await signUpCustomer({
          name: fullName,
          email,
          phone,
          password,
        });
        if (result.needsEmailConfirmation) {
          setNoticeMsg(
            'Account created! Please check your email inbox and click the confirmation link before signing in.'
          );
          setTab('signin');
          setPassword('');
          setConfirmPassword('');
        } else {
          onSuccess?.();
        }
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      if (/invalid login credentials/i.test(raw)) {
        setErrorMsg(
          'No matching account found for that email and password. If this is your first time here, switch to Create Account to register.'
        );
      } else if (/email not confirmed/i.test(raw)) {
        setErrorMsg(
          'This email is not confirmed yet. Check your inbox for the verification link to activate your account.'
        );
      } else {
        setErrorMsg(raw);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
      setSubmitting(false);
    }
  };

  const handleForgotPassword = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    setSubmitting(true);
    try {
      await resetPassword(email);
      setNoticeMsg(
        `Password reset email sent to ${email.trim()}. Check your inbox to set a new password.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send reset email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyKey = async (e: FormEvent) => {
    e.preventDefault();
    setAdminError('');
    setAdminLoading(true);
    try {
      await verifyAdminKey(adminKeyInput);
      setAdminKeyInput('');
      onSuccess?.();
      navigate('/admin', { replace: true });
    } catch (err) {
      setAdminError(err instanceof Error ? err.message : 'Invalid security key.');
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto rounded-3xl bg-slate-900 border border-slate-800 p-6 sm:p-8 shadow-2xl space-y-5 text-slate-100">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-brand-600 via-indigo-600 to-electric-pink flex items-center justify-center shadow-lg shrink-0">
            <Zap className="w-5 h-5 text-white" />
          </span>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-white">
              {title || (tab === 'admin' ? 'Admin Studio Access' : 'Flash Printz Account')}
            </h2>
            <p className="text-xs text-slate-400">
              {subtitle ||
                (tab === 'admin'
                  ? 'Enter your studio security key to manage products & orders.'
                  : 'Sign in or create an account to order & track custom prints.')}
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close authentication modal"
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {!isConfigured && tab !== 'admin' && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs text-amber-200 space-y-1">
          <p className="font-semibold text-amber-100">Customer Authentication Unavailable</p>
          <p>Supabase environment variables are not configured for customer accounts yet.</p>
        </div>
      )}

      {tab === 'admin' ? (
        <div className="space-y-4">
          <div className="rounded-2xl bg-brand-600/15 border border-brand-500/30 p-3.5 flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-600/25 flex items-center justify-center text-brand-300 shrink-0">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              Verified studio owners go straight to the Flash Printz Business Studio dashboard.
            </p>
          </div>

          {adminError && (
            <div className="flex items-start gap-2 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{adminError}</span>
            </div>
          )}

          <form onSubmit={handleVerifyKey} className="space-y-4 dark-auth-form">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Admin Security Key
              </label>
              <input
                type="password"
                required
                value={adminKeyInput}
                onChange={(e) => setAdminKeyInput(e.target.value)}
                placeholder="Enter studio security key"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
              />
            </div>
            <button
              type="submit"
              disabled={adminLoading}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 disabled:opacity-50 text-white text-sm font-semibold transition-all"
            >
              {adminLoading ? 'Verifying...' : 'Enter Business Studio'}
            </button>
          </form>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setAdminError('');
              }}
              className="text-slate-400 hover:text-white transition-colors"
            >
              ← Customer Sign In
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              onClick={() => {
                setTab('signin');
                setErrorMsg('');
                setNoticeMsg('');
              }}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'signin'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Customer Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('signup');
                setErrorMsg('');
                setNoticeMsg('');
              }}
              className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'signup'
                  ? 'bg-brand-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Create Account
            </button>
          </div>

          {noticeMsg && (
            <div className="flex items-start gap-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 text-xs text-emerald-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{noticeMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3.5 text-xs text-rose-200 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
              {tab === 'signin' && /create account/i.test(errorMsg) && (
                <button
                  type="button"
                  onClick={() => {
                    setTab('signup');
                    setErrorMsg('');
                  }}
                  className="ml-6 text-xs font-semibold text-brand-300 hover:text-brand-200 underline"
                >
                  Switch to Create Account →
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            disabled={submitting || !isConfigured}
            onClick={handleGoogleSignIn}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-100 disabled:opacity-50 disabled:cursor-not-allowed text-slate-900 text-sm font-semibold shadow-sm transition-colors flex items-center justify-center gap-2.5"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            <span>Continue with Google</span>
          </button>

          <div className="relative flex items-center py-0.5">
            <div className="flex-grow border-t border-slate-800" />
            <span className="px-3 text-[11px] uppercase tracking-wider text-slate-500 font-medium">
              or with email
            </span>
            <div className="flex-grow border-t border-slate-800" />
          </div>

          <form onSubmit={handleCustomerSubmit} className="space-y-4 dark-auth-form">
            {tab === 'signup' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Your full name"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1.5">
                    Mobile Phone
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-medium text-slate-300">Password</label>
                {tab === 'signin' && (
                  <button
                    type="button"
                    disabled={submitting || !isConfigured}
                    onClick={handleForgotPassword}
                    className="text-xs font-medium text-brand-400 hover:text-brand-300 disabled:opacity-50"
                  >
                    Forgot password?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 pr-10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {tab === 'signup' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-xl bg-slate-950 border border-slate-800 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-brand-500"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || !isConfigured}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-500 hover:to-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-lg transition-all flex items-center justify-center gap-2"
            >
              <Lock className="w-4 h-4" />
              <span>
                {submitting
                  ? 'Please wait...'
                  : tab === 'signin'
                  ? 'Sign In to Flash Printz'
                  : 'Create Customer Account'}
              </span>
            </button>
          </form>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>Flash Printz Studio · Trichy</span>
            <button
              type="button"
              onClick={() => {
                setTab('admin');
                setErrorMsg('');
                setNoticeMsg('');
              }}
              className="text-slate-400 hover:text-brand-400 transition-colors inline-flex items-center gap-1.5"
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Admin Security Key</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export default function AuthModal() {
  const { authModalOpen, authModalTab, closeAuthModal } = useAuth();

  useEffect(() => {
    if (!authModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeAuthModal();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Flash Printz Sign In"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeAuthModal();
      }}
    >
      <AuthFormPanel
        defaultTab={authModalTab}
        onSuccess={closeAuthModal}
        onClose={closeAuthModal}
      />
    </div>
  );
}
