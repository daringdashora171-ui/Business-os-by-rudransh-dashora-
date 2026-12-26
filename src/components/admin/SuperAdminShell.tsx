import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  BookOpen,
  Building2,
  Command,
  CreditCard,
  Globe,
  Inbox,
  LogOut,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
  X,
} from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import { OscarAvatar } from './OscarAvatar';
import { OscarPanel } from './OscarPanel';
import { CommandPalette } from './CommandPalette';
import { AdminOverviewView } from './AdminOverviewView';
import { AdminUsersView } from './AdminUsersView';
import { AdminBusinessesView } from './AdminBusinessesView';
import { AdminBillingView } from './AdminBillingView';
import { AdminCmsView } from './AdminCmsView';
import { AdminNotificationsView } from './AdminNotificationsView';
import { AdminSettingsView } from './AdminSettingsView';
import { AdminSecurityView } from './AdminSecurityView';
import { AdminFounderInboxView } from './AdminFounderInboxView';
import { AdminResearchView } from './AdminResearchView';
import type {
  AdminOverviewPayload,
  AdminSection,
  PricingPlan,
  UserProfile,
} from '../../types';

const NAV_ITEMS: Array<{
  id: AdminSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'oscar', label: 'OSCAR AI', icon: Sparkles },
  { id: 'research', label: 'Research Engine', icon: BookOpen },
  { id: 'founder_inbox', label: 'Founder Inbox', icon: Inbox },
  { id: 'businesses', label: 'Businesses', icon: Building2 },
  { id: 'billing', label: 'Billing & Revenue', icon: CreditCard },
  { id: 'cms', label: 'Website CMS', icon: Globe },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Platform Settings', icon: Settings },
  { id: 'security', label: 'Security & Audit', icon: ShieldCheck },
];

const THEME_KEY = 'businessos_admin_theme';

export function SuperAdminShell({
  user,
  plans,
  onPlansUpdated,
  onCmsPublished,
  onBackToWorkspace,
  onBackToSite,
  onSignOut,
}: {
  user: UserProfile;
  plans: PricingPlan[];
  onPlansUpdated: (plans: PricingPlan[]) => void;
  onCmsPublished?: () => void;
  onBackToWorkspace: () => void;
  onBackToSite: () => void;
  onSignOut: () => void;
}) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      return localStorage.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  const [overview, setOverview] = useState<AdminOverviewPayload | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [unreadFounderCount, setUnreadFounderCount] = useState(0);

  const [paletteOpen, setPaletteOpen] = useState(false);
  const [oscarDockedOpen, setOscarDockedOpen] = useState(false);
  const [oscarPromptQueue, setOscarPromptQueue] = useState<string | null>(null);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_KEY, next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  // Global Cmd/Ctrl + K shortcut
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const res = await authFetch('/api/admin/overview');
      if (res.ok) {
        const data = (await res.json()) as AdminOverviewPayload;
        setOverview(data);
        setUnreadCount(data.kpis.unreadNotifications ?? 0);
        setUnreadFounderCount(data.kpis.unreadFounderInquiries ?? 0);
      }
    } finally {
      setLoadingOverview(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleAskOscar = useCallback((prompt: string) => {
    setOscarPromptQueue(prompt);
    setSection('oscar');
    setOscarDockedOpen(false);
  }, []);

  const currentNav = NAV_ITEMS.find((n) => n.id === section) ?? NAV_ITEMS[0];

  const sidebar = (
    <div className="flex flex-col h-full bg-[#FAFBFD] dark:bg-[#0B1220] border-r border-[#E6E9EF] dark:border-slate-800">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#ECEFF4] dark:border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-display font-bold text-base tracking-tight text-[#0B0F19] dark:text-white">
            BusinessOS
          </span>
          <span className="text-[10px] font-mono uppercase tracking-wider text-[#2563EB] dark:text-blue-400">
            Admin
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="lg:hidden h-8 w-8 inline-flex items-center justify-center rounded-md text-[#525D6D] dark:text-slate-400"
          aria-label="Close admin sidebar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSection(item.id);
                setMobileOpen(false);
              }}
              className={cn(
                'w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors',
                active
                  ? 'bg-white dark:bg-[#0F172A] text-[#0B0F19] dark:text-white border border-[#E2E6EE] dark:border-slate-700 shadow-[0_1px_2px_rgba(11,15,25,0.04)]'
                  : 'text-[#525D6D] dark:text-slate-400 hover:text-[#0B0F19] dark:hover:text-white hover:bg-[#F1F3F7] dark:hover:bg-slate-800/60 border border-transparent',
              )}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={cn(
                    'w-4 h-4 shrink-0',
                    active ? 'text-[#2563EB] dark:text-blue-400' : 'text-[#647082] dark:text-slate-500',
                  )}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadCount > 0 && (
                <span className="font-mono text-[10px] font-semibold text-white bg-[#2563EB] rounded-full px-1.5 py-0.5 tabular-nums">
                  {unreadCount}
                </span>
              )}
              {item.id === 'founder_inbox' && unreadFounderCount > 0 && (
                <span className="font-mono text-[10px] font-semibold text-white bg-[#0B0F19] dark:bg-blue-500 rounded-full px-1.5 py-0.5 tabular-nums">
                  {unreadFounderCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#ECEFF4] dark:border-slate-800 space-y-2.5">
        <button
          type="button"
          onClick={onBackToWorkspace}
          className="w-full h-9 inline-flex items-center justify-center gap-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-[#374151] dark:text-slate-200 hover:bg-[#F4F6FA] dark:hover:bg-slate-800 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Business Workspace
        </button>

        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#0B0F19] dark:text-white truncate">
              {user.displayName}
            </p>
            <p className="text-[11px] text-[#647082] dark:text-slate-400 truncate">
              Owner · {user.email}
            </p>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-[#525D6D] dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-[#F1F3F7] dark:hover:bg-slate-800"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className={cn(theme === 'dark' && 'dark')}>
      <div className="min-h-screen bg-[#F7F8FA] dark:bg-[#020617] text-[#0B0F19] dark:text-[#F1F5F9] flex transition-colors duration-200">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">{sidebar}</aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div className="fixed inset-0 bg-[#0B0F19]/50" onClick={() => setMobileOpen(false)} />
            <div className="relative w-64 max-w-[85vw] h-full">{sidebar}</div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="sticky top-0 z-30 h-16 bg-white/90 dark:bg-[#0B1220]/90 backdrop-blur border-b border-[#E6E9EF] dark:border-slate-800 px-6 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileOpen(true)}
                aria-label="Open menu"
                className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#DCE1EA] dark:border-slate-700"
              >
                <Menu className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-2 text-sm min-w-0">
                <span className="text-[#647082] dark:text-slate-400 hidden sm:inline">Control Center</span>
                <span className="text-[#CBD5E1] dark:text-slate-700 hidden sm:inline">/</span>
                <h1 className="font-display font-semibold truncate">{currentNav.label}</h1>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPaletteOpen(true)}
                className="h-9 px-3 inline-flex items-center gap-2 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-[#FAFBFD] dark:bg-slate-900 text-xs text-[#525D6D] dark:text-slate-300 hover:border-[#2563EB]/50 transition-colors"
              >
                <Command className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Commands</span>
                <kbd className="hidden md:inline font-mono text-[10px] text-[#8A94A3] dark:text-slate-500 ml-1">
                  ⌘K
                </kbd>
              </button>

              <button
                type="button"
                onClick={() => setSection('notifications')}
                aria-label="Notifications"
                className="relative h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[#525D6D] dark:text-slate-300 hover:bg-[#F7F8FA] dark:hover:bg-slate-800"
              >
                <Bell className="w-4 h-4" />
                {unreadCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB]" />
                )}
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle dark mode"
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#DCE1EA] dark:border-slate-700 text-[#525D6D] dark:text-slate-300 hover:bg-[#F7F8FA] dark:hover:bg-slate-800"
              >
                {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>

              <button
                type="button"
                onClick={onBackToSite}
                className="hidden sm:inline text-xs font-medium text-[#525D6D] dark:text-slate-400 hover:text-[#0B0F19] dark:hover:text-white ml-2"
              >
                Live site
              </button>
            </div>
          </header>

          <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
            {section === 'overview' && (
              <AdminOverviewView
                overview={overview}
                loading={loadingOverview}
                onRefresh={() => void loadOverview()}
                onNavigate={setSection}
                isDark={theme === 'dark'}
              />
            )}
            {section === 'users' && (
              <AdminUsersView
                currentAdminId={user.id}
                onDataChanged={() => void loadOverview()}
              />
            )}
            {section === 'oscar' && (
              <OscarPanel
                mode="fullscreen"
                initialPrompt={oscarPromptQueue}
                onConsumeInitialPrompt={() => setOscarPromptQueue(null)}
                onNavigate={setSection}
                onDataChanged={() => void loadOverview()}
                onClose={() => setSection('overview')}
              />
            )}
            {section === 'research' && <AdminResearchView />}
            {section === 'founder_inbox' && (
              <AdminFounderInboxView
                onUnreadChange={setUnreadFounderCount}
                onOpenSettings={() => setSection('settings')}
              />
            )}
            {section === 'businesses' && (
              <AdminBusinessesView onDataChanged={() => void loadOverview()} />
            )}
            {section === 'billing' && (
              <AdminBillingView
                overview={overview}
                plans={plans}
                onPlansUpdated={onPlansUpdated}
                onDataChanged={() => void loadOverview()}
              />
            )}
            {section === 'cms' && <AdminCmsView onPublished={onCmsPublished} />}
            {section === 'notifications' && (
              <AdminNotificationsView onUnreadChange={setUnreadCount} />
            )}
            {section === 'settings' && (
              <AdminSettingsView onSaved={() => void loadOverview()} />
            )}
            {section === 'security' && <AdminSecurityView />}
          </main>
        </div>

        {/* Floating Docked OSCAR Assistant (hidden on full OSCAR view) */}
        {section !== 'oscar' && (
          <div className="fixed bottom-5 right-5 z-40">
            {oscarDockedOpen ? (
              <OscarPanel
                mode="docked"
                onNavigate={setSection}
                onDataChanged={() => void loadOverview()}
                onExpandToWorkspace={() => {
                  setOscarDockedOpen(false);
                  setSection('oscar');
                }}
                onClose={() => setOscarDockedOpen(false)}
              />
            ) : (
              <button
                type="button"
                onClick={() => setOscarDockedOpen(true)}
                aria-label="Open OSCAR AI assistant"
                className="group flex items-center gap-2.5 pl-2 pr-4 py-2 rounded-full bg-[#0B0F19] dark:bg-white text-white dark:text-[#0B0F19] shadow-[0_12px_36px_-10px_rgba(11,15,25,0.45)] hover:scale-[1.02] transition-transform"
              >
                <OscarAvatar state="idle" size="xs" />
                <span className="text-xs font-semibold tracking-tight">Ask OSCAR</span>
              </button>
            )}
          </div>
        )}

        {/* Global Cmd/Ctrl + K Command Center */}
        <CommandPalette
          open={paletteOpen}
          onClose={() => setPaletteOpen(false)}
          onNavigate={setSection}
          onAskOscar={handleAskOscar}
          onToggleTheme={toggleTheme}
          theme={theme}
        />
      </div>
    </div>
  );
}
