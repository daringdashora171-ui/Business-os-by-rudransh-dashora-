import React, { useCallback, useEffect, useState } from 'react';
import { CheckCheck } from 'lucide-react';
import { authFetch } from '../../lib/firebase';
import { cn } from '../../lib/utils';
import type { AdminNotificationRecord } from '../../types';

export function AdminNotificationsView({ onUnreadChange }: { onUnreadChange?: (count: number) => void }) {
  const [items, setItems] = useState<AdminNotificationRecord[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch(`/api/admin/notifications?unread=${unreadOnly}`);
      const data = await res.json();
      if (res.ok) {
        const list = (data.notifications ?? []) as AdminNotificationRecord[];
        setItems(list);
        if (!unreadOnly) {
          onUnreadChange?.(list.filter((n) => !n.isRead).length);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [onUnreadChange, unreadOnly]);

  useEffect(() => {
    void load();
  }, [load]);

  async function markRead(id?: number) {
    const res = await authFetch('/api/admin/notifications/mark-read', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    });
    if (res.ok) {
      const data = await res.json();
      const all = (data.notifications ?? []) as AdminNotificationRecord[];
      setItems(unreadOnly ? all.filter((n) => !n.isRead) : all);
      onUnreadChange?.(all.filter((n) => !n.isRead).length);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-2xl font-bold tracking-tight text-[#0B0F19] dark:text-white">
            Notifications & Alerts
          </h2>
          <p className="text-xs text-[#647082] dark:text-slate-400 mt-0.5">
            Real-time billing events, security reviews, and operational alerts.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setUnreadOnly((v) => !v)}
            className={cn(
              'h-9 px-3 rounded-lg border text-xs font-medium transition-colors',
              unreadOnly
                ? 'border-[#2563EB] bg-blue-50 dark:bg-blue-950/50 text-[#2563EB] dark:text-blue-300'
                : 'border-[#DCE1EA] dark:border-slate-700 bg-white dark:bg-slate-900 text-[#374151] dark:text-slate-200',
            )}
          >
            {unreadOnly ? 'Showing unread' : 'Filter unread'}
          </button>
          <button
            type="button"
            onClick={() => void markRead()}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 rounded-lg bg-[#0B0F19] dark:bg-blue-600 text-white text-xs font-medium"
          >
            <CheckCheck className="w-3.5 h-3.5" /> Mark all read
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#E6E9EF] dark:border-slate-800 bg-white dark:bg-[#0F172A] divide-y divide-[#ECEFF4] dark:divide-slate-800">
        {loading && items.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#647082] dark:text-slate-400">
            Loading alerts…
          </p>
        ) : items.length === 0 ? (
          <p className="p-8 text-center text-xs text-[#647082] dark:text-slate-400">
            No {unreadOnly ? 'unread ' : ''}notifications right now.
          </p>
        ) : (
          items.map((n) => (
            <div
              key={n.id}
              className={cn(
                'p-4 flex items-start justify-between gap-4 text-xs',
                !n.isRead && 'bg-[#FAFBFD] dark:bg-slate-900/70',
              )}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      'font-mono uppercase text-[10px] font-semibold',
                      n.severity === 'critical' && 'text-red-600 dark:text-red-400',
                      n.severity === 'warning' && 'text-amber-600 dark:text-amber-400',
                      n.severity === 'info' && 'text-[#2563EB] dark:text-blue-400',
                    )}
                  >
                    {n.severity}
                  </span>
                  <span className="text-[#CBD5E1] dark:text-slate-700">·</span>
                  <span className="capitalize text-[#647082] dark:text-slate-400">{n.category}</span>
                  <span className="text-[#CBD5E1] dark:text-slate-700">·</span>
                  <span className="text-[#647082] dark:text-slate-400 tabular-nums">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <p className="font-semibold text-[#0B0F19] dark:text-white">{n.title}</p>
                <p className="text-[#525D6D] dark:text-slate-300 leading-relaxed">{n.message}</p>
              </div>
              {!n.isRead && (
                <button
                  type="button"
                  onClick={() => void markRead(n.id)}
                  className="text-[11px] font-medium text-[#2563EB] dark:text-blue-400 hover:underline shrink-0"
                >
                  Mark read
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
