import React, { useCallback, useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import type { PlatformSettingsMap } from '../../types';

interface IntegrationStatus {
  geminiConfigured: boolean;
  stripeConfigured: boolean;
  stripeWebhookConfigured: boolean;
  razorpayConfigured: boolean;
  razorpayWebhookConfigured: boolean;
  email?: {
    resendConfigured: boolean;
    smtpConfigured: boolean;
    founderEmailEnvConfigured: boolean;
    emailFromConfigured: boolean;
    activeProvider: 'resend' | 'smtp' | 'none';
  };
}

export function AdminSettingsView({ onSaved }: { onSaved?: () => void }) {
  const [settings, setSettings] = useState<PlatformSettingsMap | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [currenciesText, setCurrenciesText] = useState('USD, EUR, INR, GBP');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/admin/settings');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load settings.');
      setSettings(data.settings as PlatformSettingsMap);
      setIntegrations(data.integrations as IntegrationStatus);
      setCurrenciesText(((data.settings?.supportedCurrencies as string[]) ?? ['USD']).join(', '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    const parsedCurrencies = currenciesText
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s.length >= 3 && s.length <= 6);
    try {
      const res = await authFetch('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settings,
          supportedCurrencies: parsedCurrencies.length > 0 ? parsedCurrencies : ['USD'],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save settings.');
      setSettings(data.settings as PlatformSettingsMap);
      setNotice('Platform settings saved and audit-logged.');
      onSaved?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  if (loading || !settings) {
    return (
      <div className="py-12 text-center text-xs text-[#647082] dark:text-slate-400">
        Loading platform settings…
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Platform Settings
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
            Global branding, feature flags, trial policies, maintenance mode, and AI rate limits.
          </p>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="h-9 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-medium disabled:opacity-50 self-start sm:self-auto"
        >
          <Save className="w-3.5 h-3.5" /> {saving ? 'Saving…' : 'Save Settings'}
        </button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800/70 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/70 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {/* Branding & Core */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Platform Name
          </label>
          <input
            value={settings.platformName}
            onChange={(e) => setSettings({ ...settings, platformName: e.target.value })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[#0B0F19] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Support Email
          </label>
          <input
            type="email"
            value={settings.supportEmail}
            onChange={(e) => setSettings({ ...settings, supportEmail: e.target.value })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[#0B0F19] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Founder Notification Email (Private)
          </label>
          <input
            type="email"
            placeholder="Used only for server-side inquiry alerts"
            value={settings.founderEmail ?? ''}
            onChange={(e) => setSettings({ ...settings, founderEmail: e.target.value })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[#0B0F19] dark:text-white"
          />
        </div>
        <label className="flex items-center justify-between gap-3 rounded-lg border border-[#ECEFF4] dark:border-slate-800 px-3 py-2 cursor-pointer self-end h-9">
          <span className="text-[11px] font-medium text-[#0B0F19] dark:text-slate-200 truncate">
            Email alerts for Founder Inbox
          </span>
          <input
            type="checkbox"
            checked={settings.founderEmailNotificationsEnabled !== false}
            onChange={(e) =>
              setSettings({ ...settings, founderEmailNotificationsEnabled: e.target.checked })
            }
            className="h-4 w-4 accent-[#2563EB] shrink-0"
          />
        </label>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Tagline
          </label>
          <input
            value={settings.tagline}
            onChange={(e) => setSettings({ ...settings, tagline: e.target.value })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[#0B0F19] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Default Language
          </label>
          <input
            value={settings.defaultLanguage}
            onChange={(e) => setSettings({ ...settings, defaultLanguage: e.target.value })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-[#0B0F19] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Supported Currencies (comma-separated)
          </label>
          <input
            value={currenciesText}
            onChange={(e) => setCurrenciesText(e.target.value)}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono text-[#0B0F19] dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            Default Trial Duration (days)
          </label>
          <input
            type="number"
            min={1}
            max={90}
            value={settings.trialDurationDays}
            onChange={(e) => setSettings({ ...settings, trialDurationDays: Number(e.target.value) || 14 })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono text-[#0B0F19] dark:text-white tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[11px] font-medium text-[#525D6D] dark:text-slate-400 mb-1">
            AI Rate Limit (requests / hour)
          </label>
          <input
            type="number"
            min={5}
            max={5000}
            value={settings.aiRateLimitPerHour}
            onChange={(e) => setSettings({ ...settings, aiRateLimitPerHour: Number(e.target.value) || 60 })}
            className="w-full h-9 rounded-lg border border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 px-3 font-mono text-[#0B0F19] dark:text-white tabular-nums"
          />
        </div>
        <label className="flex items-center justify-between gap-4 sm:col-span-2 pt-3 border-t border-[#ECEFF4] dark:border-slate-800 cursor-pointer">
          <div>
            <p className="font-semibold text-[#0B0F19] dark:text-white">Maintenance Mode Banner</p>
            <p className="text-[11px] text-[#647082] dark:text-slate-400">
              Displays a clear maintenance notice on the public site during scheduled upgrades.
            </p>
          </div>
          <input
            type="checkbox"
            checked={settings.maintenanceMode}
            onChange={(e) => setSettings({ ...settings, maintenanceMode: e.target.checked })}
            className="h-4 w-4 accent-[#2563EB]"
          />
        </label>
      </div>

      {/* Feature Flags */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3 text-xs">
        <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">Feature Flags</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(Object.keys(settings.featureFlags) as Array<keyof PlatformSettingsMap['featureFlags']>).map((key) => (
            <label
              key={key}
              className="flex items-center justify-between px-3 py-2.5 rounded-lg border border-[#ECEFF4] dark:border-slate-800 cursor-pointer"
            >
              <span className="capitalize text-[#0B0F19] dark:text-slate-200 font-medium">
                {key.replace(/([A-Z])/g, ' $1')}
              </span>
              <input
                type="checkbox"
                checked={settings.featureFlags[key]}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    featureFlags: { ...settings.featureFlags, [key]: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#2563EB]"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Read-only Integration Checklist */}
      {integrations && (
        <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 space-y-3 text-xs">
          <div>
            <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
              Server Integration Status (Read-only)
            </h3>
            <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
              Secrets are managed strictly in server environment variables and are never exposed to the browser.
            </p>
          </div>
          <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
            {[
              ['Gemini AI API Key', integrations.geminiConfigured],
              ['Email Delivery (Resend API)', Boolean(integrations.email?.resendConfigured)],
              ['Email Delivery (SMTP Server)', Boolean(integrations.email?.smtpConfigured)],
              ['FOUNDER_EMAIL Env Override', Boolean(integrations.email?.founderEmailEnvConfigured)],
              ['Stripe Secret Key', integrations.stripeConfigured],
              ['Stripe Webhook Secret', integrations.stripeWebhookConfigured],
              ['Razorpay API Keys', integrations.razorpayConfigured],
              ['Razorpay Webhook Secret', integrations.razorpayWebhookConfigured],
            ].map(([label, configured]) => (
              <div key={String(label)} className="py-2.5 flex items-center justify-between">
                <span className="text-[#374151] dark:text-slate-200">{String(label)}</span>
                <span className={configured ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-[#647082] dark:text-slate-400'}>
                  {configured ? 'Configured' : 'Not set'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}
