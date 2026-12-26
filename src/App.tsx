import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MotionConfig } from 'framer-motion';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { CheckCircle2, Eye, EyeOff, Loader2, ShieldAlert } from 'lucide-react';
import {
  auth,
  authFetch,
  logOut,
  requestPasswordReset,
  signInWithEmailPassword,
  signInWithGoogle,
  signUpWithEmailPassword,
} from './lib/firebase';
import { INTERNATIONAL_COUNTRIES } from './lib/founder-constants';
import { LandingPage, type PublicCmsPayload } from './components/landing/LandingPage';
import { DashboardShell } from './components/dashboard/DashboardShell';
import { SuperAdminShell } from './components/admin/SuperAdminShell';
import { Button, Dialog, Input, Label, Select } from './components/ui/primitives';
import type { Business, DashboardSection, PricingPlan, UserProfile } from './types';

type AuthMode = 'signin' | 'signup' | 'reset';

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in was canceled. Try again whenever you are ready.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/invalid-credential':
    case 'auth/user-not-found':
    case 'auth/wrong-password':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not enabled yet. Please continue with Google.';
    default:
      return err instanceof Error && err.message ? err.message : 'Authentication could not be completed. Please try again.';
  }
}

const FALLBACK_PRICING: PricingPlan[] = [
  {
    id: 1,
    slug: 'starter',
    name: 'Starter',
    audience: 'For solo founders & small shops',
    description: 'Core workspace to organize customers, finances, and everyday tasks without bloat.',
    monthlyPriceCents: 0,
    annualPriceCents: 0,
    aiMonthlyLimit: 25,
    features: [
      '1 business workspace',
      '25 AI assistant requests / month',
      'Basic CRM & contact profiles',
      'Revenue & expense ledger',
      'Essential KPI overview',
    ],
    highlighted: false,
    sortOrder: 1,
  },
  {
    id: 2,
    slug: 'growth',
    name: 'Growth',
    audience: 'For scaling businesses & agencies',
    description: 'Automate follow-ups, generate campaigns, and get deeper operational visibility.',
    monthlyPriceCents: 3900,
    annualPriceCents: 3100,
    aiMonthlyLimit: 250,
    features: [
      'Up to 3 business workspaces',
      '250 AI requests / month',
      'Smart Marketing Studio drafts',
      'Full sales pipeline & reminders',
      'AI support reply suggestions',
      'Profit & loss summary exports',
    ],
    highlighted: true,
    sortOrder: 2,
  },
  {
    id: 3,
    slug: 'business',
    name: 'Business',
    audience: 'For established teams & multi-location ops',
    description: 'Higher AI capacity, multi-entity control, and structured operational reporting.',
    monthlyPriceCents: 9900,
    annualPriceCents: 7900,
    aiMonthlyLimit: 1000,
    features: [
      'Unlimited business workspaces',
      '1,000 AI requests / month',
      'Team task workflows & recurrence',
      'Priority ticket escalation queue',
      'Advanced financial breakdown reports',
      'Priority email support',
    ],
    highlighted: false,
    sortOrder: 3,
  },
];

export default function App() {
  const [view, setView] = useState<'landing' | 'dashboard' | 'admin'>('landing');
  const [targetSection, setTargetSection] = useState<DashboardSection>('overview');
  const [plans, setPlans] = useState<PricingPlan[]>(FALLBACK_PRICING);
  const [cms, setCms] = useState<PublicCmsPayload | null>(null);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);

  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [businesses, setBusinesses] = useState<Business[]>([]);
  const [activeBusiness, setActiveBusiness] = useState<Business | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [accountSuspendedMsg, setAccountSuspendedMsg] = useState<string | null>(null);

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Email/password form fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [country, setCountry] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Prevent duplicate /api/auth/track-login during passive session restore
  const explicitAuthRef = useRef(false);

  const loadCms = useCallback(() => {
    fetch('/api/cms')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicCmsPayload | null) => {
        if (!data?.sections) return;
        setCms(data);
        const seo = data.sections.seo as
          | { siteTitle?: string; metaDescription?: string }
          | undefined;
        if (seo?.siteTitle) document.title = seo.siteTitle;
        if (seo?.metaDescription) {
          const meta = document.querySelector('meta[name="description"]');
          if (meta) meta.setAttribute('content', seo.metaDescription);
        }
      })
      .catch(() => {});
  }, []);

  const syncAccountFromServer = useCallback(async () => {
    setLoadingWorkspace(true);
    setAccountSuspendedMsg(null);
    try {
      const res = await authFetch('/api/me');
      const data = await res.json();
      if (res.status === 403 && data?.suspended) {
        setAccountSuspendedMsg(
          data.error || 'Your account has been suspended. Please contact BusinessOS support.',
        );
        setProfile(null);
        setBusinesses([]);
        setActiveBusiness(null);
        return false;
      }
      if (!res.ok) throw new Error(data.error || 'Failed to sync workspace.');
      setProfile(data.user);
      setBusinesses(data.businesses ?? []);
      setActiveBusiness(data.activeBusiness ?? data.businesses?.[0] ?? null);
      if (typeof data.aiConfigured === 'boolean') setAiConfigured(data.aiConfigured);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to sync account.');
      return false;
    } finally {
      setLoadingWorkspace(false);
    }
  }, []);

  // Load live pricing, public CMS, and server health on boot
  useEffect(() => {
    fetch('/api/pricing')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.plans?.length) setPlans(data.plans);
      })
      .catch(() => {});

    loadCms();

    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (typeof data?.aiConfigured === 'boolean') setAiConfigured(data.aiConfigured);
      })
      .catch(() => {});
  }, [loadCms]);

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setFbUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setBusinesses([]);
        setActiveBusiness(null);
        setAccountSuspendedMsg(null);
        setView('landing');
        return;
      }
      // If an explicit sign-in / sign-up handler is driving tracking, let it sync too.
      if (explicitAuthRef.current) return;
      await syncAccountFromServer();
    });
    return () => unsub();
  }, [syncAccountFromServer]);

  function openAuthModal(mode: AuthMode = 'signin') {
    setAuthMode(mode);
    setAuthError(null);
    setAuthNotice(null);
    setAuthModalOpen(true);
  }

  function handleStartAuth(section: DashboardSection = 'overview') {
    setTargetSection(section);
    if (fbUser && profile && activeBusiness) {
      setView('dashboard');
      return;
    }
    openAuthModal('signin');
  }

  async function recordExplicitLogin(extra?: { country?: string; displayName?: string }) {
    try {
      const res = await authFetch('/api/auth/track-login', {
        method: 'POST',
        body: JSON.stringify({
          ...(extra?.country ? { country: extra.country } : {}),
          ...(extra?.displayName ? { displayName: extra.displayName } : {}),
        }),
      });
      if (res.status === 403) {
        const data = await res.json().catch(() => ({}));
        setAccountSuspendedMsg(
          data.error || 'Your account has been suspended. Please contact BusinessOS support.',
        );
        return false;
      }
      return true;
    } catch {
      return true;
    }
  }

  async function handleGoogleSignIn() {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    explicitAuthRef.current = true;
    try {
      await signInWithGoogle();
      const allowed = await recordExplicitLogin();
      const synced = allowed ? await syncAccountFromServer() : false;
      if (synced) {
        setAuthModalOpen(false);
        setView('dashboard');
      }
    } catch (err: unknown) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      explicitAuthRef.current = false;
      setSigningIn(false);
    }
  }

  async function handleEmailAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthNotice(null);

    if (authMode === 'reset') {
      if (!email.trim()) {
        setAuthError('Please enter your account email address.');
        return;
      }
      setSigningIn(true);
      try {
        await requestPasswordReset(email);
        setAuthNotice('Password reset instructions have been sent to your email address.');
      } catch (err) {
        setAuthError(mapFirebaseAuthError(err));
      } finally {
        setSigningIn(false);
      }
      return;
    }

    if (authMode === 'signup') {
      if (fullName.trim().length < 2) {
        setAuthError('Please enter your full name.');
        return;
      }
      if (password.length < 6) {
        setAuthError('Password must be at least 6 characters long.');
        return;
      }
    }

    setSigningIn(true);
    explicitAuthRef.current = true;
    try {
      if (authMode === 'signup') {
        await signUpWithEmailPassword({
          email,
          password,
          displayName: fullName,
        });
        const allowed = await recordExplicitLogin({
          country: country || undefined,
          displayName: fullName.trim(),
        });
        const synced = allowed ? await syncAccountFromServer() : false;
        if (synced) {
          setAuthModalOpen(false);
          setPassword('');
          setView('dashboard');
        }
      } else {
        await signInWithEmailPassword(email, password);
        const allowed = await recordExplicitLogin();
        const synced = allowed ? await syncAccountFromServer() : false;
        if (synced) {
          setAuthModalOpen(false);
          setPassword('');
          setView('dashboard');
        }
      }
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err));
    } finally {
      explicitAuthRef.current = false;
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await logOut();
    setProfile(null);
    setBusinesses([]);
    setActiveBusiness(null);
    setAccountSuspendedMsg(null);
    setView('landing');
  }

  return (
    <MotionConfig reducedMotion="user">
      {accountSuspendedMsg && fbUser ? (
        <div className="min-h-screen flex items-center justify-center bg-[#0D0F12] text-[#EDEFF5] p-6">
          <div className="w-full max-w-md rounded-2xl border border-red-900/60 bg-[#14171E] p-7 space-y-4 text-center">
            <div className="mx-auto w-12 h-12 rounded-xl bg-red-950/60 border border-red-900/60 flex items-center justify-center text-red-400">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="text-lg font-semibold text-white">Account Suspended</h1>
            <p className="text-sm text-[#A1AABB] leading-relaxed">{accountSuspendedMsg}</p>
            <div className="pt-2 flex justify-center gap-3">
              <Button variant="secondary" onClick={() => void handleSignOut()}>
                Sign out
              </Button>
            </div>
          </div>
        </div>
      ) : view === 'admin' && fbUser && profile && profile.role === 'admin' ? (
        <SuperAdminShell
          user={profile}
          plans={plans}
          onPlansUpdated={setPlans}
          onCmsPublished={loadCms}
          onBackToWorkspace={() => setView('dashboard')}
          onBackToSite={() => setView('landing')}
          onSignOut={handleSignOut}
        />
      ) : view === 'dashboard' && fbUser && profile && activeBusiness ? (
        <DashboardShell
          user={profile}
          businesses={businesses}
          activeBusiness={activeBusiness}
          plans={plans}
          initialSection={targetSection}
          onSelectBusiness={(biz) => setActiveBusiness(biz)}
          onBusinessesChange={(nextList, nextActive) => {
            setBusinesses(nextList);
            setActiveBusiness(nextActive);
          }}
          onPlansUpdated={setPlans}
          onProfileRefresh={() => void syncAccountFromServer()}
          onSignOut={handleSignOut}
          onBackToSite={() => setView('landing')}
          onOpenAdmin={profile.role === 'admin' ? () => setView('admin') : undefined}
        />
      ) : view === 'dashboard' && loadingWorkspace ? (
        <div className="min-h-screen flex items-center justify-center bg-[#0D0F12] text-sm text-[#9AA3B2] gap-2.5">
          <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
          Loading your BusinessOS workspace…
        </div>
      ) : (
        <LandingPage
          plans={plans}
          aiConfigured={aiConfigured}
          onStartAuth={handleStartAuth}
          isAuthenticated={Boolean(fbUser && profile && activeBusiness)}
          cms={cms}
        />
      )}

      {/* Auth Modal */}
      <Dialog
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        title={
          authMode === 'signup'
            ? 'Create your BusinessOS account'
            : authMode === 'reset'
              ? 'Reset your password'
              : 'Sign in to BusinessOS'
        }
        description={
          authMode === 'signup'
            ? 'Get your private workspace with CRM, finance ledger, and AI assistant.'
            : authMode === 'reset'
              ? 'Enter the email address for your account to receive a reset link.'
              : 'Access your isolated business workspace, CRM, finance ledger, and AI assistant.'
        }
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          {authMode !== 'reset' && (
            <div className="grid grid-cols-2 rounded-lg bg-[#F1F3F7] p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={
                  authMode === 'signin'
                    ? 'h-8 rounded-md bg-white text-[#0B0F19] shadow-sm transition-all'
                    : 'h-8 rounded-md text-[#525D6D] hover:text-[#0B0F19] transition-all'
                }
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signup');
                  setAuthError(null);
                  setAuthNotice(null);
                }}
                className={
                  authMode === 'signup'
                    ? 'h-8 rounded-md bg-white text-[#0B0F19] shadow-sm transition-all'
                    : 'h-8 rounded-md text-[#525D6D] hover:text-[#0B0F19] transition-all'
                }
              >
                Create account
              </button>
            </div>
          )}

          {authError ? (
            <div className="rounded-lg bg-[#FEF2F2] border border-[#FECACA] px-3.5 py-2.5 text-xs text-[#991B1B]">
              {authError}
            </div>
          ) : null}

          {authNotice ? (
            <div className="rounded-lg bg-[#ECFDF5] border border-[#A7F3D0] px-3.5 py-2.5 text-xs text-[#065F46] flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{authNotice}</span>
            </div>
          ) : null}

          <form onSubmit={handleEmailAuthSubmit} className="space-y-3.5">
            {authMode === 'signup' && (
              <div>
                <Label htmlFor="auth-fullname">Full name</Label>
                <Input
                  id="auth-fullname"
                  type="text"
                  autoComplete="name"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Rudransh Dashora"
                />
              </div>
            )}

            <div>
              <Label htmlFor="auth-email">Email address</Label>
              <Input
                id="auth-email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
              />
            </div>

            {authMode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <Label htmlFor="auth-password" className="mb-0">
                    Password
                  </Label>
                  {authMode === 'signin' && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode('reset');
                        setAuthError(null);
                        setAuthNotice(null);
                      }}
                      className="text-[11px] font-medium text-[#2563EB] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={authMode === 'signup' ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'signup' ? 'At least 6 characters' : 'Enter your password'}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#647082] hover:text-[#0B0F19]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {authMode === 'signup' && (
              <div>
                <Label htmlFor="auth-country">Country (optional)</Label>
                <Select
                  id="auth-country"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                >
                  <option value="">Select country (optional)</option>
                  {INTERNATIONAL_COUNTRIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <Button type="submit" disabled={signingIn || !authReady} size="lg" className="w-full">
              {signingIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {authMode === 'signup'
                    ? 'Creating account…'
                    : authMode === 'reset'
                      ? 'Sending link…'
                      : 'Signing in…'}
                </>
              ) : authMode === 'signup' ? (
                'Create account'
              ) : authMode === 'reset' ? (
                'Send reset link'
              ) : (
                'Sign in with email'
              )}
            </Button>
          </form>

          {authMode === 'reset' ? (
            <button
              type="button"
              onClick={() => {
                setAuthMode('signin');
                setAuthError(null);
                setAuthNotice(null);
              }}
              className="w-full text-xs font-medium text-[#525D6D] hover:text-[#0B0F19]"
            >
              Back to sign in
            </button>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-[#E6E9EF]" />
                <span className="text-[11px] uppercase tracking-wider text-[#647082]">or</span>
                <div className="h-px flex-1 bg-[#E6E9EF]" />
              </div>

              <Button
                type="button"
                variant="secondary"
                onClick={handleGoogleSignIn}
                disabled={signingIn || !authReady}
                size="lg"
                className="w-full"
              >
                Continue with Google
              </Button>
            </>
          )}

          <p className="text-[11px] text-[#647082] leading-relaxed text-center">
            Passwords are securely hashed by our authentication provider and never stored in plain text. You can delete your account and all data anytime from Settings.
          </p>
        </div>
      </Dialog>
    </MotionConfig>
  );
}
