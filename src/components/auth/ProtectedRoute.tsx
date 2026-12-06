import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, LogOut, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  adminOnly?: boolean;
  redirectTo?: string;
}

export default function ProtectedRoute({
  children,
  adminOnly = false,
  redirectTo = '/',
}: ProtectedRouteProps) {
  const { isAuthenticated, isAdmin, loading, signOut, openAuthModal } = useAuth();
  const navigate = useNavigate();

  if (loading) {
    return null;
  }

  if (adminOnly && !isAdmin) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center px-4 py-16">
        <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200/80 p-8 text-center space-y-5 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-brand-50 border border-brand-200 flex items-center justify-center text-brand-600">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">
              {isAuthenticated ? 'Admin Access Restricted' : 'Admin Studio Login'}
            </h1>
            <p className="text-sm text-slate-600">
              {isAuthenticated
                ? 'Your current session has customer permissions. Unlock with the Admin Security Key to open Business Studio.'
                : 'Enter your Flash Printz Admin Security Key to manage stickers, images, pricing, availability, and orders.'}
            </p>
          </div>
          <div className="flex flex-col gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => openAuthModal('admin')}
              className="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-brand-600 to-indigo-600 hover:from-brand-700 hover:to-indigo-700 text-white text-sm font-semibold transition-all inline-flex items-center justify-center gap-2"
            >
              <KeyRound className="w-4 h-4" />
              <span>Unlock with Admin Security Key</span>
            </button>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => navigate(redirectTo)}
                className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors"
              >
                Return to Store
              </button>
              {isAuthenticated && (
                <button
                  type="button"
                  onClick={async () => {
                    await signOut();
                    navigate(redirectTo);
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
