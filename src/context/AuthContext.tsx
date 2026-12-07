import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import type { Address, UserProfile } from '../types';

interface SignUpPayload {
  name: string;
  email: string;
  phone: string;
  password: string;
}

export type AuthModalTab = 'signin' | 'signup' | 'admin';

interface AuthContextValue {
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  adminToken: string | null;
  loading: boolean;
  isConfigured: boolean;
  isAuthenticated: boolean;
  isAdmin: boolean;
  authModalOpen: boolean;
  authModalTab: AuthModalTab;
  openAuthModal: (tab?: AuthModalTab) => void;
  closeAuthModal: () => void;
  signInCustomer: (email: string, password: string) => Promise<void>;
  signUpCustomer: (payload: SignUpPayload) => Promise<{ needsEmailConfirmation: boolean }>;
  signInWithGoogle: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  verifyAdminKey: (securityKey: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateProfile: (updates: {
    name?: string;
    phone?: string;
    avatar?: string;
    addresses?: Address[];
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function normalizeProfile(row: Record<string, unknown>): UserProfile {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    phone: String(row.phone ?? ''),
    role: row.role === 'admin' ? 'admin' : 'customer',
    avatar: String(row.avatar ?? ''),
    addresses: Array.isArray(row.addresses) ? (row.addresses as Address[]) : [],
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    updated_at: typeof row.updated_at === 'string' ? row.updated_at : undefined,
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('signin');

  const openAuthModal = useCallback((tab: AuthModalTab = 'signin') => {
    setAuthModalTab(tab);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const fetchOrCreateProfile = useCallback(async (authUser: User | null): Promise<UserProfile | null> => {
    if (!supabase || !authUser) {
      setProfile(null);
      return null;
    }

    const { data, error } = await supabase
      .from('users')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (error) {
      console.error('Failed to fetch user profile:', error.message);
      const fallback: UserProfile = {
        id: authUser.id,
        name: String(
          authUser.user_metadata?.full_name ||
            authUser.user_metadata?.name ||
            authUser.email?.split('@')[0] ||
            'Customer'
        ),
        email: authUser.email || '',
        phone: String(authUser.user_metadata?.phone || ''),
        role: 'customer',
        avatar: String(authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || ''),
        addresses: [],
      };
      setProfile(fallback);
      return fallback;
    }

    if (data) {
      const normalized = normalizeProfile(data as Record<string, unknown>);
      setProfile(normalized);
      return normalized;
    }

    const insertRow = {
      id: authUser.id,
      name: String(
        authUser.user_metadata?.full_name ||
          authUser.user_metadata?.name ||
          authUser.email?.split('@')[0] ||
          'Customer'
      ),
      email: authUser.email || '',
      phone: String(authUser.user_metadata?.phone || ''),
      role: 'customer',
      avatar: String(authUser.user_metadata?.avatar_url || authUser.user_metadata?.picture || ''),
      addresses: [],
    };

    const { data: created, error: insertErr } = await supabase
      .from('users')
      .insert(insertRow)
      .select('*')
      .maybeSingle();

    if (insertErr || !created) {
      const fallback: UserProfile = {
        ...insertRow,
        role: 'customer',
        avatar: '',
        addresses: [],
      };
      setProfile(fallback);
      return fallback;
    }

    const normalized = normalizeProfile(created as Record<string, unknown>);
    setProfile(normalized);
    return normalized;
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    supabase.auth
      .getSession()
      .then(async ({ data }) => {
        if (!active) return;
        const currentSession = data.session ?? null;
        setSession(currentSession);
        setUser(currentSession?.user ?? null);
        if (currentSession?.user) {
          await fetchOrCreateProfile(currentSession.user);
        } else {
          setProfile(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setSession(null);
        setUser(null);
        setProfile(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);
      if (nextSession?.user) {
        void fetchOrCreateProfile(nextSession.user);
      } else {
        setProfile(null);
      }
    });

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [fetchOrCreateProfile]);

  const signInCustomer = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      throw new Error('Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    }
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    if (data.user) {
      await fetchOrCreateProfile(data.user);
    }
  }, [fetchOrCreateProfile]);

  const signUpCustomer = useCallback(async ({ name, email, phone, password }: SignUpPayload) => {
    if (!supabase) {
      throw new Error('Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    }

    const cleanEmail = email.trim();
    const cleanName = name.trim();
    const cleanPhone = phone.trim();

    // Try direct confirmed signup via server API when SUPABASE_SERVICE_ROLE_KEY is available
    const apiResp = await fetch('/api/auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: cleanName,
        email: cleanEmail,
        phone: cleanPhone,
        password,
      }),
    }).catch(() => null);

    if (apiResp) {
      const apiData = (await apiResp.json().catch(() => ({}))) as {
        directSignupSupported?: boolean;
        created?: boolean;
        error?: string;
      };

      if (apiData.directSignupSupported) {
        if (!apiResp.ok || !apiData.created) {
          throw new Error(apiData.error || 'Could not create customer account.');
        }
        const { data: signInData, error: signInErr } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (signInErr) throw new Error(signInErr.message);
        if (signInData.user) {
          await fetchOrCreateProfile(signInData.user);
        }
        return { needsEmailConfirmation: false };
      }
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          name: cleanName,
          phone: cleanPhone,
        },
      },
    });
    if (error) throw new Error(error.message);

    if (data.session && data.user) {
      await fetchOrCreateProfile(data.user);
      return { needsEmailConfirmation: false };
    }
    return { needsEmailConfirmation: true };
  }, [fetchOrCreateProfile]);

  const signInWithGoogle = useCallback(async () => {
    if (!supabase) {
      throw new Error('Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) throw new Error(error.message);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    if (!supabase) {
      throw new Error('Supabase is not configured. Please set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
    }
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Enter your email address first to receive a password reset link.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    if (error) throw new Error(error.message);
  }, []);

  const verifyAdminKey = useCallback(async (securityKey: string): Promise<boolean> => {
    const resp = await fetch('/api/auth/verify-admin-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ securityKey }),
    });
    const payload = (await resp.json().catch(() => ({}))) as {
      verified?: boolean;
      adminToken?: string;
      error?: string;
    };
    if (!resp.ok || !payload.verified || !payload.adminToken) {
      throw new Error(payload.error || 'Invalid admin security key.');
    }
    setAdminToken(payload.adminToken);
    setProfile({
      id: 'studio-admin',
      name: 'Flash Printz Admin',
      email: 'studio-admin@flashprintz.in',
      phone: '',
      role: 'admin',
      avatar: '',
      addresses: [],
    });
    return true;
  }, []);

  const signOut = useCallback(async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setAdminToken(null);
    setSession(null);
    setUser(null);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    await fetchOrCreateProfile(user);
  }, [fetchOrCreateProfile, user]);

  const updateProfile = useCallback(
    async (updates: { name?: string; phone?: string; avatar?: string; addresses?: Address[] }) => {
      if (!supabase || !user) {
        throw new Error('You must be signed in to update your profile.');
      }
      const { data, error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', user.id)
        .select('*')
        .single();

      if (error) throw new Error(error.message);
      if (data) {
        setProfile(normalizeProfile(data as Record<string, unknown>));
      }
    },
    [user]
  );

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      session,
      user,
      profile,
      adminToken,
      loading,
      isConfigured: isSupabaseConfigured,
      isAuthenticated: Boolean(session?.user) || Boolean(adminToken),
      isAdmin: profile?.role === 'admin' || Boolean(adminToken),
      authModalOpen,
      authModalTab,
      openAuthModal,
      closeAuthModal,
      signInCustomer,
      signUpCustomer,
      signInWithGoogle,
      resetPassword,
      verifyAdminKey,
      signOut,
      refreshProfile,
      updateProfile,
    }),
    [
      adminToken,
      authModalOpen,
      authModalTab,
      closeAuthModal,
      loading,
      openAuthModal,
      profile,
      refreshProfile,
      resetPassword,
      session,
      signInCustomer,
      signOut,
      signUpCustomer,
      signInWithGoogle,
      updateProfile,
      user,
      verifyAdminKey,
    ]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider.');
  }
  return ctx;
}
