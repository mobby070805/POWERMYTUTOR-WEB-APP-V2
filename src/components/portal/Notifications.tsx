'use client';

import { Bell, CheckCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '@/components/ui/primitives';
import { ago } from '@/components/views/NoticesView';
import { appApi } from '@/lib/appApi';
import { portalApi } from '@/lib/portalApi';

interface Item { id: string; kind: string; title: string; body: string; url: string; at: string; read: boolean }
type Call = <T>(path: string, opts?: { body?: unknown }) => Promise<T>;

/** Everyone's notifications list (the phone app's bell), newest first. Click one to mark it read. */
export function NotificationsList({ call }: { call: Call }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => call<{ items: Item[] }>('/api/app/inbox').then((r) => setItems(r.items)).catch((e) => setError((e as Error).message)), [call]);
  useEffect(() => {
    load();
  }, [load]);
  const read = (i: Item) => {
    if (i.read) return;
    setItems((list) => list?.map((x) => (x.id === i.id ? { ...x, read: true } : x)) ?? null);
    call('/api/app/inbox', { body: { action: 'read', id: i.id } }).catch(() => undefined);
  };
  const readAll = async () => {
    setItems((list) => list?.map((x) => ({ ...x, read: true })) ?? null);
    await call('/api/app/inbox', { body: { action: 'read-all' } }).catch(() => undefined);
  };
  if (!items) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
  const unread = items.filter((i) => !i.read).length;
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl font-extrabold">Notifications</h1>
        {unread > 0 && (
          <button className="btn-ghost btn-sm" onClick={readAll}>
            <CheckCheck className="h-4 w-4" strokeWidth={1.8} />
            Mark all read
          </button>
        )}
      </div>
      {items.length === 0 ? (
        <div className="card"><EmptyState icon={Bell} title="No notifications yet" description="No notifications yet" /></div>
      ) : (
        <ul className="card divide-y divide-ink/[0.06] overflow-hidden">
          {items.map((i) => (
            <li key={i.id}>
              <button onClick={() => read(i)} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-cream-soft">
                <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${i.read ? 'bg-transparent' : 'bg-brand'}`} aria-label={i.read ? undefined : 'Unread'} />
                <span className="min-w-0 flex-1">
                  <span className={`block text-sm ${i.read ? 'text-ink' : 'font-semibold text-ink'}`}>{i.title}</span>
                  {i.body && <span className="mt-0.5 block whitespace-pre-line text-[13px] text-ink-soft">{i.body}</span>}
                  <span className="mt-1 block text-[12px] text-ink-muted">{ago(i.at)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The Admin's list on the website (web sign-in). */
export function AdminNotifications() {
  return <NotificationsList call={appApi} />;
}
/** A teacher's or parent's list in the web portal. */
export function PortalNotifications() {
  return <NotificationsList call={portalApi} />;
}
