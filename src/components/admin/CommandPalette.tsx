import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  Command,
  CreditCard,
  Globe,
  Inbox,
  Moon,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Users,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import type { AdminSection } from '../../types';

interface CommandItem {
  id: string;
  label: string;
  group: 'Navigation' | 'Quick Actions';
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
}

const HISTORY_KEY = 'businessos_admin_cmd_history';

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onAskOscar,
  onToggleTheme,
  theme,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: AdminSection) => void;
  onAskOscar: (prompt: string) => void;
  onToggleTheme: () => void;
  theme: 'light' | 'dark';
}) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
      if (Array.isArray(saved)) setRecent(saved.slice(0, 5));
    } catch {
      // Ignore storage failures
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  const items: CommandItem[] = useMemo(
    () => [
      { id: 'nav-overview', label: 'Go to Global Overview', group: 'Navigation', keywords: 'dashboard kpi mrr home', icon: Activity, run: () => onNavigate('overview') },
      { id: 'nav-users', label: 'Manage Users & Auth Database', group: 'Navigation', keywords: 'users accounts login verification export csv suspend trial', icon: Users, run: () => onNavigate('users') },
      { id: 'nav-oscar', label: 'Open OSCAR Control Workspace', group: 'Navigation', keywords: 'ai robot assistant voice', icon: Sparkles, run: () => onNavigate('oscar') },
      { id: 'nav-research', label: 'Open Global Research Engine', group: 'Navigation', keywords: 'research knowledge base citations sources rag updates ifrs gst tax', icon: BookOpen, run: () => onNavigate('research') },
      { id: 'nav-founder-inbox', label: 'Open Founder Inbox', group: 'Navigation', keywords: 'founder contact rudransh messages inquiries email', icon: Inbox, run: () => onNavigate('founder_inbox') },
      { id: 'nav-businesses', label: 'Manage Businesses & Customers', group: 'Navigation', keywords: 'tenants accounts users suspend trial', icon: Building2, run: () => onNavigate('businesses') },
      { id: 'nav-billing', label: 'Billing, Revenue & Coupons', group: 'Navigation', keywords: 'stripe razorpay invoices payments plans', icon: CreditCard, run: () => onNavigate('billing') },
      { id: 'nav-cms', label: 'Website Content Manager (CMS)', group: 'Navigation', keywords: 'landing hero faq seo publish draft', icon: Globe, run: () => onNavigate('cms') },
      { id: 'nav-notifications', label: 'Notifications & Alerts Center', group: 'Navigation', keywords: 'alerts unread warnings errors', icon: Bell, run: () => onNavigate('notifications') },
      { id: 'nav-settings', label: 'Platform Settings & Feature Flags', group: 'Navigation', keywords: 'maintenance currencies trial email limits', icon: Settings, run: () => onNavigate('settings') },
      { id: 'nav-security', label: 'Security, Audit Logs & Errors', group: 'Navigation', keywords: 'audit rbac logs exceptions health', icon: ShieldCheck, run: () => onNavigate('security') },
      {
        id: 'act-theme',
        label: theme === 'dark' ? 'Switch Admin Theme to Light Mode' : 'Switch Admin Theme to Dark Mode',
        group: 'Quick Actions',
        keywords: 'theme appearance dark light mode',
        icon: theme === 'dark' ? Sun : Moon,
        run: onToggleTheme,
      },
      {
        id: 'act-mrr',
        label: 'Ask OSCAR: Platform Revenue & MRR Summary',
        group: 'Quick Actions',
        keywords: 'revenue mrr arr failed payments briefing',
        icon: Sparkles,
        run: () => onAskOscar('Give me a concise briefing of current MRR, ARR, collected revenue, failed payments, and active users.'),
      },
      {
        id: 'act-trials',
        label: 'Ask OSCAR: Inspect Expiring Trials',
        group: 'Quick Actions',
        keywords: 'trials expiring soon convert',
        icon: Sparkles,
        run: () => onAskOscar('Which businesses are currently on trial or have expired trials?'),
      },
    ],
    [onAskOscar, onNavigate, onToggleTheme, theme],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.keywords.toLowerCase().includes(q),
    );
  }, [items, query]);

  function recordHistory(entry: string) {
    const next = [entry, ...recent.filter((r) => r !== entry)].slice(0, 5);
    setRecent(next);
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage failures
    }
  }

  function executeCommand(item: CommandItem) {
    recordHistory(item.label);
    onClose();
    item.run();
  }

  function executeNaturalLanguage() {
    const q = query.trim();
    if (!q) return;
    recordHistory(q);
    onClose();
    onAskOscar(q);
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(i + 1, Math.max(filtered.length - 1, 0)));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(i - 1, 0));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (filtered[activeIndex]) executeCommand(filtered[activeIndex]);
        else executeNaturalLanguage();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-[#0B0F19]/50 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Admin Command Center"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-2xl bg-white dark:bg-[#0F172A] border border-[#DCE1EA] dark:border-slate-700/80 shadow-[0_24px_80px_-20px_rgba(11,15,25,0.45)] overflow-hidden"
      >
        {/* Search / Natural language bar */}
        <div className="flex items-center gap-3 px-4 h-14 border-b border-[#ECEFF4] dark:border-slate-800">
          <Search className="w-4 h-4 text-[#647082] dark:text-slate-400 shrink-0" />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump anywhere, run an action, or type a command for OSCAR…"
            className="flex-1 bg-transparent text-sm text-[#0B0F19] dark:text-white placeholder:text-[#8A94A3] dark:placeholder:text-slate-500 focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-[#E2E6EE] dark:border-slate-700 text-[10px] font-mono text-[#647082] dark:text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-[380px] overflow-y-auto p-2 space-y-1">
          {filtered.length > 0 ? (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeCommand(item)}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left text-xs transition-colors',
                    active
                      ? 'bg-[#EEF2FF] dark:bg-blue-950/60 text-[#1D4ED8] dark:text-blue-300'
                      : 'text-[#374151] dark:text-slate-200 hover:bg-[#F7F8FA] dark:hover:bg-slate-800/70',
                  )}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0 opacity-80" />
                    <span className="truncate font-medium">{item.label}</span>
                  </span>
                  <span className="text-[10px] text-[#647082] dark:text-slate-500 shrink-0">
                    {item.group}
                  </span>
                </button>
              );
            })
          ) : (
            <button
              type="button"
              onClick={executeNaturalLanguage}
              className="w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl bg-blue-50 dark:bg-blue-950/50 text-left text-xs text-[#1D4ED8] dark:text-blue-300"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  Send to OSCAR: <strong className="font-semibold">"{query.trim()}"</strong>
                </span>
              </span>
              <ArrowRight className="w-4 h-4 shrink-0" />
            </button>
          )}

          {query.trim() && filtered.length > 0 && (
            <button
              type="button"
              onClick={executeNaturalLanguage}
              className="w-full mt-1 flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border-t border-[#ECEFF4] dark:border-slate-800 text-left text-xs text-[#2563EB] dark:text-blue-400 hover:bg-[#F7F8FA] dark:hover:bg-slate-800/60"
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span className="truncate">Ask OSCAR: "{query.trim()}"</span>
              </span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          )}

          {!query && recent.length > 0 && (
            <div className="pt-2 mt-2 border-t border-[#ECEFF4] dark:border-slate-800 px-2 pb-1">
              <p className="text-[10px] font-medium uppercase tracking-wider text-[#647082] dark:text-slate-500 px-1 mb-1">
                Recent commands
              </p>
              <div className="space-y-0.5">
                {recent.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      onClose();
                      onAskOscar(r);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11px] text-[#525D6D] dark:text-slate-400 hover:bg-[#F7F8FA] dark:hover:bg-slate-800/60 text-left truncate"
                  >
                    <Command className="w-3 h-3 shrink-0 opacity-60" />
                    <span className="truncate">{r}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
