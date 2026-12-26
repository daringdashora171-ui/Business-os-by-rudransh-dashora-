import React, { useCallback, useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import type { AuditLogEntry, PlatformErrorRecord } from '../../types';

export function AdminSecurityView() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [errors, setErrors] = useState<PlatformErrorRecord[]>([]);
  const [actorFilter, setActorFilter] = useState<'all' | 'admin' | 'oscar_ai' | 'system'>('all');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [logRes, errRes] = await Promise.all([
        authFetch('/api/admin/audit-logs'),
        authFetch('/api/admin/errors'),
      ]);
      if (logRes.ok) {
        const d = await logRes.json();
        setLogs(d.logs ?? []);
      }
      if (errRes.ok) {
        const d = await errRes.json();
        setErrors(d.errors ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredLogs = actorFilter === 'all' ? logs : logs.filter((l) => l.actorType === actorFilter);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
          Security, Audit Logs & Errors
        </h2>
        <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
          Every Super Admin mutation and OSCAR AI tool execution is permanently logged here.
        </p>
      </div>

      {/* RBAC & Security Posture Summary */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        <div className="flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-[#0B0F19] dark:text-white">Server-Side RBAC</p>
            <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
              All /api/admin/* endpoints verify Firebase ID tokens and PostgreSQL role = 'admin'.
            </p>
          </div>
        </div>
        <div>
          <p className="font-semibold text-[#0B0F19] dark:text-white">OSCAR Confirmation Gates</p>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
            Sensitive mutations (plan changes, suspensions, trial extensions) require explicit owner approval before execution.
          </p>
        </div>
        <div>
          <p className="font-semibold text-[#0B0F19] dark:text-white">Account Security & MFA</p>
          <p className="text-[11px] text-[#647082] dark:text-slate-400 mt-0.5">
            Enforce 2-Step Verification on your Google owner account and Firebase Console authentication settings.
          </p>
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEFF4] dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
            Audit Trail ({filteredLogs.length})
          </h3>
          <div className="flex items-center gap-1.5 text-[11px]">
            {(['all', 'admin', 'oscar_ai', 'system'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setActorFilter(f)}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-colors capitalize',
                  actorFilter === f
                    ? 'bg-[#0B0F19] dark:bg-blue-600 text-white'
                    : 'text-[#647082] dark:text-slate-400 hover:bg-[#F1F3F7] dark:hover:bg-slate-800',
                )}
              >
                {f.replace('_', ' ')}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left bg-[#FAFBFD] dark:bg-[#0B1220] text-[#647082] dark:text-slate-400 border-b border-[#ECEFF4] dark:border-slate-800">
                <th className="py-2.5 px-4 font-medium">Action</th>
                <th className="py-2.5 px-4 font-medium">Actor</th>
                <th className="py-2.5 px-4 font-medium">Target</th>
                <th className="py-2.5 px-4 font-medium text-right">Time</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
              {loading && filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#647082] dark:text-slate-400">
                    Loading audit log…
                  </td>
                </tr>
              ) : filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-8 text-center text-[#647082] dark:text-slate-400">
                    No matching audit entries recorded.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((l) => (
                  <tr key={l.id}>
                    <td className="py-2.5 px-4 font-mono text-[11px] font-medium text-[#0B0F19] dark:text-white">
                      {l.action}
                    </td>
                    <td className="py-2.5 px-4 text-[#525D6D] dark:text-slate-300">
                      {l.actorEmail} · {l.actorType}
                    </td>
                    <td className="py-2.5 px-4 text-[#647082] dark:text-slate-400">
                      {l.targetType} {l.targetId ? `#${l.targetId}` : ''}
                    </td>
                    <td className="py-2.5 px-4 text-right text-[#647082] dark:text-slate-400 tabular-nums">
                      {new Date(l.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Platform Errors */}
      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#ECEFF4] dark:border-slate-800">
          <h3 className="text-sm font-semibold text-[#0B0F19] dark:text-white">
            Platform Error Log ({errors.length})
          </h3>
        </div>
        {errors.length === 0 ? (
          <p className="p-6 text-xs text-[#647082] dark:text-slate-400">
            No recent backend errors recorded.
          </p>
        ) : (
          <div className="divide-y divide-[#ECEFF4] dark:divide-slate-800">
            {errors.map((e) => (
              <div key={e.id} className="p-4 flex items-start justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <p className="font-mono text-[11px] text-red-600 dark:text-red-400">
                    {e.statusCode} · {e.method} {e.route}
                  </p>
                  <p className="text-[#374151] dark:text-slate-200 mt-0.5 break-words">{e.message}</p>
                </div>
                <span className="text-[11px] text-[#647082] dark:text-slate-400 tabular-nums shrink-0">
                  {new Date(e.createdAt).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
