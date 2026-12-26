import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Bot,
  Headphones,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MailCheck,
  Megaphone,
  Menu,
  PiggyBank,
  Settings,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { auth, authFetch, resendVerificationEmail } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import { OverviewView } from './OverviewView';
import { AiAssistantView } from './AiAssistantView';
import { CrmView } from './CrmView';
import { MarketingView } from './MarketingView';
import { FinanceView } from './FinanceView';
import { InvestmentsView } from './InvestmentsView';
import { BusinessChatbot } from './BusinessChatbot';
import { AnalyticsView } from './AnalyticsView';
import { TasksView } from './TasksView';
import { SupportView } from './SupportView';
import { SettingsView } from './SettingsView';
import type {
  Business,
  DashboardSection,
  OverviewPayload,
  PricingPlan,
  UserProfile,
} from '../../types';

const NAV_ITEMS: Array<{
  id: DashboardSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'assistant', label: 'AI Assistant', icon: Bot },
  { id: 'crm', label: 'CRM & Customers', icon: Users },
  { id: 'marketing', label: 'Marketing Studio', icon: Megaphone },
  { id: 'finance', label: 'Finance', icon: Wallet },
  { id: 'investments', label: 'Savings & Investments', icon: PiggyBank },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'tasks', label: 'Tasks & Team', icon: ListChecks },
  { id: 'support', label: 'Support', icon: Headphones },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function DashboardShell({
  user,
  businesses,
  activeBusiness,
  plans,
  initialSection,
  onSelectBusiness,
  onBusinessesChange,
  onPlansUpdated,
  onProfileRefresh,
  onSignOut,
  onBackToSite,
  onOpenAdmin,
}: {
  user: UserProfile;
  businesses: Business[];
  activeBusiness: Business;
  plans: PricingPlan[];
  initialSection: DashboardSection;
  onSelectBusiness: (biz: Business) => void;
  onBusinessesChange: (next: Business[], nextActive: Business) => void;
  onPlansUpdated: (plans: PricingPlan[]) => void;
  onProfileRefresh?: () => void;
  onSignOut: () => void;
  onBackToSite: () => void;
  onOpenAdmin?: () => void;
}) {
  const [section, setSection] = useState<DashboardSection>(initialSection);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [aiMonthlyLimit, setAiMonthlyLimit] = useState(25);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [verifyingBusy, setVerifyingBusy] = useState(false);
  const [verifyNotice, setVerifyNotice] = useState<string | null>(null);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    setBannerError(null);
    try {
      const res = await authFetch(`/api/businesses/${activeBusiness.id}/overview`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load workspace overview.');
      setOverview({
        metrics: data.metrics,
        hasSampleData: data.hasSampleData,
        monthlySeries: data.monthlySeries,
        expenseBreakdown: data.expenseBreakdown,
        pipelineByStage: data.pipelineByStage,
        upcomingTasks: data.upcomingTasks,
        recentTickets: data.recentTickets,
      });
      if (typeof data.aiMonthlyLimit === 'number') {
        setAiMonthlyLimit(data.aiMonthlyLimit);
      }
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to refresh workspace.');
    } finally {
      setLoadingOverview(false);
    }
  }, [activeBusiness.id]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  async function handleSeedSample() {
    setSeeding(true);
    setBannerError(null);
    try {
      const res = await authFetch(`/api/businesses/${activeBusiness.id}/seed-demo`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to load sample data.');
      await loadOverview();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to load sample data.');
    } finally {
      setSeeding(false);
    }
  }

  async function handleClearSample() {
    setSeeding(true);
    setBannerError(null);
    try {
      const res = await authFetch(`/api/businesses/${activeBusiness.id}/clear-demo`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Unable to clear sample data.');
      await loadOverview();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Unable to clear sample data.');
    } finally {
      setSeeding(false);
    }
  }

  function handleQuotaChange(used: number, limit: number) {
    setAiMonthlyLimit(limit);
    setOverview((prev) =>
      prev ? { ...prev, metrics: { ...prev.metrics, aiUsedThisMonth: used } } : prev,
    );
  }

  async function switchBusinessById(idStr: string) {
    const target = businesses.find((b) => String(b.id) === idStr);
    if (!target) return;
    onSelectBusiness(target);
    try {
      await authFetch(`/api/businesses/${target.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ setActive: true }),
      });
    } catch {
      // Non-blocking preference sync
    }
  }

  const currentNav = NAV_ITEMS.find((i) => i.id === section) ?? NAV_ITEMS[0];

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#14171E] border-r border-[#222733] text-[#EDEFF5]">
      <div className="h-16 px-6 flex items-center justify-between border-b border-[#222733]">
        <button
          type="button"
          onClick={onBackToSite}
          className="font-mono text-[1.1rem] font-bold tracking-[-0.04em] text-white inline-flex items-center gap-2.5"
        >
          <span className="w-2 h-2 rounded-[2px] bg-[#2563EB] shadow-[0_0_10px_#2563EB] shrink-0" />
          BusinessOS
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-md text-[#7E8696] hover:text-white"
          aria-label="Close sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Business Switcher */}
      <div className="px-5 py-4 border-b border-[#222733] bg-black/20">
        <label
          htmlFor="biz-switcher"
          className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#7E8696] mb-2"
        >
          <span>[01]</span>
          <span>Workspace</span>
        </label>
        <select
          id="biz-switcher"
          value={String(activeBusiness.id)}
          onChange={(e) => switchBusinessById(e.target.value)}
          className="w-full h-[38px] rounded-md border border-[#222733] bg-[#0D0F12] px-3 text-[13px] font-medium text-[#EDEFF5] focus-visible:outline-none focus-visible:border-[#343C4E] focus-visible:ring-2 focus-visible:ring-[#2563EB]/25"
        >
          {businesses.map((b) => (
            <option key={b.id} value={String(b.id)} className="bg-[#0D0F12] text-[#EDEFF5]">
              {b.name}
            </option>
          ))}
        </select>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileNavOpen(false);
              }}
              className={cn(
                'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-[13.5px] font-medium transition-colors border',
                active
                  ? 'bg-[#1B202B] text-white border-[#343C4E]'
                  : 'text-[#7E8696] hover:text-[#EDEFF5] hover:bg-[#1B202B]/50 border-transparent',
              )}
            >
              <Icon className={cn('w-4 h-4 shrink-0', active ? 'text-[#2563EB]' : 'text-[#7E8696]')} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Account Footer */}
      <div className="px-5 py-4 border-t border-[#222733] bg-black/25 space-y-3.5">
        <div className="flex items-center gap-3 min-w-0">
          {user.photoUrl ? (
            <img
              src={user.photoUrl}
              alt={user.displayName}
              referrerPolicy="no-referrer"
              className="w-[34px] h-[34px] rounded-md object-cover border border-[#343C4E] shrink-0"
            />
          ) : (
            <div className="w-[34px] h-[34px] rounded-md bg-[#1B202B] border border-[#343C4E] flex items-center justify-center text-xs font-semibold text-white shrink-0">
              {(user.displayName || user.email).slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 leading-tight">
            <p className="text-[13px] font-semibold text-white truncate">{user.displayName}</p>
            <p className="font-mono text-[10.5px] text-[#7E8696] tracking-[0.05em] truncate mt-0.5">
              {user.role === 'admin' ? 'admin' : activeBusiness.planTier} · {activeBusiness.currency}
            </p>
          </div>
        </div>

        {user.role === 'admin' && onOpenAdmin ? (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="w-full h-[34px] inline-flex items-center justify-center gap-2 rounded-md bg-[#2563EB] text-white font-mono text-[11px] font-bold uppercase tracking-[0.06em] hover:bg-[#1D4ED8] transition-colors"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Super Admin
          </button>
        ) : null}

        <button
          type="button"
          onClick={onSignOut}
          className="w-full h-[34px] inline-flex items-center justify-center gap-2 rounded-md border border-[#222733] bg-[#0D0F12] font-mono text-[11px] uppercase tracking-[0.06em] text-[#7E8696] hover:text-white hover:border-[#343C4E] transition-colors"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="dark bos-v2 min-h-screen flex bg-[#0D0F12] text-[#EDEFF5]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[290px] shrink-0 sticky top-0 h-screen">{sidebarContent}</aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-64 max-w-[85vw] h-full">{sidebarContent}</div>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col bos-v2-backdrop">
        <header className="sticky top-0 z-30 h-16 bg-[#0D0F12]/70 backdrop-blur-md border-b border-[#222733] px-5 lg:px-9 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open menu"
              className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-md border border-[#222733] bg-[#14171E] text-[#EDEFF5]"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2.5 text-sm min-w-0">
              <span className="font-mono text-xs text-[#7E8696] truncate hidden sm:inline">
                SYS // {activeBusiness.name}
              </span>
              <span className="text-[#343C4E] hidden sm:inline">/</span>
              <h1 className="font-semibold text-white text-[15px] truncate">{currentNav.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden sm:inline font-mono text-[11px] bg-[#1B202B] px-3 py-1.5 rounded border border-[#222733] text-[#7E8696] tracking-[0.05em] tabular-nums">
              AI {overview?.metrics.aiUsedThisMonth ?? 0}/{aiMonthlyLimit}
            </span>
            <button
              type="button"
              onClick={onBackToSite}
              className="font-mono text-[11.5px] uppercase tracking-[0.08em] text-[#7E8696] hover:text-white transition-colors whitespace-nowrap"
            >
              Landing page
            </button>
          </div>
        </header>

        <main className="flex-1 p-5 lg:p-9 max-w-[1440px] w-full mx-auto">
          {user.emailVerified === false && user.authProvider === 'password' ? (
            <div className="mb-6 rounded-lg bg-amber-950/35 border border-amber-800/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-100">
              <div className="flex items-center gap-2.5">
                <MailCheck className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {verifyNotice || 'Please verify your email address to secure your BusinessOS account.'}
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={verifyingBusy}
                  onClick={async () => {
                    setVerifyingBusy(true);
                    setVerifyNotice(null);
                    try {
                      await resendVerificationEmail();
                      setVerifyNotice('Verification email sent. Check your inbox and spam folder.');
                    } catch {
                      setVerifyNotice('Could not resend verification email right now. Try again shortly.');
                    } finally {
                      setVerifyingBusy(false);
                    }
                  }}
                  className="h-7 px-3 rounded border border-amber-700/70 bg-amber-900/40 hover:bg-amber-900/70 font-medium text-amber-100 disabled:opacity-50"
                >
                  Resend email
                </button>
                <button
                  type="button"
                  disabled={verifyingBusy}
                  onClick={async () => {
                    setVerifyingBusy(true);
                    try {
                      if (auth.currentUser) {
                        await auth.currentUser.reload();
                        await auth.currentUser.getIdToken(true);
                      }
                      onProfileRefresh?.();
                    } finally {
                      setVerifyingBusy(false);
                    }
                  }}
                  className="h-7 px-3 rounded bg-amber-500/20 hover:bg-amber-500/30 font-medium text-amber-200 disabled:opacity-50"
                >
                  Refresh status
                </button>
              </div>
            </div>
          ) : null}

          {bannerError ? (
            <div className="mb-6 rounded-lg bg-red-950/50 border border-red-900/70 px-4 py-3 text-xs text-red-200">
              {bannerError}
            </div>
          ) : null}

          {section === 'overview' && (
            <OverviewView
              business={activeBusiness}
              overview={overview}
              aiMonthlyLimit={aiMonthlyLimit}
              loading={loadingOverview}
              seeding={seeding}
              onSeedSample={handleSeedSample}
              onClearSample={handleClearSample}
              onNavigate={setSection}
            />
          )}
          {section === 'assistant' && (
            <AiAssistantView
              business={activeBusiness}
              onQuotaChange={handleQuotaChange}
              onNavigate={setSection}
            />
          )}
          {section === 'crm' && <CrmView business={activeBusiness} onDataChanged={loadOverview} />}
          {section === 'marketing' && (
            <MarketingView business={activeBusiness} onQuotaChange={handleQuotaChange} />
          )}
          {section === 'finance' && (
            <FinanceView
              business={activeBusiness}
              onDataChanged={loadOverview}
              onQuotaChange={handleQuotaChange}
            />
          )}
          {section === 'investments' && (
            <InvestmentsView
              business={activeBusiness}
              overview={overview}
              onQuotaChange={handleQuotaChange}
            />
          )}
          {section === 'analytics' && <AnalyticsView business={activeBusiness} overview={overview} />}
          {section === 'tasks' && <TasksView business={activeBusiness} onDataChanged={loadOverview} />}
          {section === 'support' && (
            <SupportView
              business={activeBusiness}
              onDataChanged={loadOverview}
              onQuotaChange={handleQuotaChange}
            />
          )}
          {section === 'settings' && (
            <SettingsView
              user={user}
              business={activeBusiness}
              businesses={businesses}
              plans={plans}
              hasSampleData={Boolean(overview?.hasSampleData)}
              onSeedSample={handleSeedSample}
              onClearSample={handleClearSample}
              onWorkspaceUpdated={(updated) => {
                const nextList = businesses.map((b) => (b.id === updated.id ? updated : b));
                onBusinessesChange(nextList, updated);
                loadOverview();
              }}
              onBusinessCreated={(created) => {
                onBusinessesChange([...businesses, created], created);
              }}
              onPlansUpdated={onPlansUpdated}
              onAccountDeleted={onSignOut}
            />
          )}
        </main>
      </div>

      {/* Floating Voice & Text Chatbot */}
      <BusinessChatbot
        business={activeBusiness}
        onNavigate={setSection}
        onQuotaChange={handleQuotaChange}
      />
    </div>
  );
}
