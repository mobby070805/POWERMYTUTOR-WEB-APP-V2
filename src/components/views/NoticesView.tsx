'use client';

import { Megaphone, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { type AppFile, Attachments, useAttachPicker } from '@/components/app/Attachments';
import { CardHeader, EmptyState, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useOwnerData } from '@/lib/appApi';

interface Notice { id: string; centerId: string | null; audience: string; title: string; body: string; files: AppFile[]; at: string }
const AUDIENCE = [
  { id: 'all', label: 'Everyone' },
  { id: 'teachers', label: 'Teachers' },
  { id: 'families', label: 'Parents & students' },
];

/** "3 hours ago", "2 days ago", or the date. */
export function ago(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} day${s < 2 * 86400 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Branches of this academy, for "All branches / one branch" pickers. */
export function centersOf(data: { collections: Record<string, unknown[]> } | null) {
  return ((data?.collections.centers ?? []) as { id: string; name: string }[]).map((c) => ({ id: c.id, name: c.name }));
}

/** Chips to pick one option (same look as the phone app's choice chips). */
export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          onClick={() => onChange(o.id)}
          className={`rounded-full border px-3.5 py-1.5 text-[13px] font-medium transition ${o.id === value ? 'border-brand bg-brand text-white' : 'border-cream-line bg-white text-ink hover:border-ink/30'}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Same as the phone app's Admin "Notices": post an announcement (with photos / PDFs) to teachers, parents or everyone. */
export function NoticesView() {
  const toast = useToast();
  const { data, error: dataError } = useOwnerData();
  const [list, setList] = useState<Notice[] | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [centerId, setCenterId] = useState('all');
  const [audience, setAudience] = useState('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const att = useAttachPicker();

  const load = useCallback(() => appApi<{ notices: Notice[] }>('/api/app/owner/notices').then((r) => setList(r.notices)).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (data) load();
  }, [data, load]);

  const centers = centersOf(data);
  const branchName = (id: string | null) => (id ? centers.find((c) => c.id === id)?.name ?? 'One branch' : centers.length > 1 ? 'All branches' : '');

  async function post(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!title.trim()) return setError('Write a short title.');
    if (att.failed) return setError('Some files didn’t upload.');
    setBusy(true);
    try {
      await appApi('/api/app/owner/notices', { body: { action: 'post', title: title.trim(), body: body.trim(), audience, centerId: centerId === 'all' ? null : centerId, fileIds: att.ids } });
      setTitle('');
      setBody('');
      att.clear();
      toast('Notice posted', 'success');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(n: Notice) {
    if (!window.confirm(`Delete this notice?\n\n${n.title}`)) return;
    await appApi('/api/app/owner/notices', { body: { action: 'delete', id: n.id } }).catch((err) => toast((err as Error).message, 'error'));
    load();
  }

  if (dataError) return <div className="card card-pad text-sm text-danger">{dataError}</div>;

  return (
    <div>
      <PageHeader title="Notices"/>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form className="card card-pad h-fit" onSubmit={post}>
          <CardHeader title="New notice" />
          <div className="mt-4 space-y-3">
            <Field label="Title"><input className="input" maxLength={120} placeholder="e.g. Holiday on Monday" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Message (optional)"><textarea className="input min-h-[110px]" maxLength={2000} placeholder="Write the details" value={body} onChange={(e) => setBody(e.target.value)} /></Field>
            <div>
              <span className="label">Photo or PDF (optional)</span>
              {att.picker}
            </div>
            <div>
              <span className="label">Send to</span>
              <Chips value={audience} options={AUDIENCE} onChange={setAudience} />
            </div>
            {centers.length > 1 && (
              <div>
                <span className="label">Branch</span>
                <Chips value={centerId} options={[{ id: 'all', label: 'All branches' }, ...centers.map((c) => ({ id: c.id, label: c.name }))]} onChange={setCenterId} />
              </div>
            )}
            {error && <p className="text-sm text-danger">{error}</p>}
            <button className="btn btn-primary w-full" disabled={busy || att.uploading}>
              <Megaphone className="h-4 w-4" /> {att.uploading ? 'Uploading…' : busy ? 'Posting…' : 'Post notice'}
            </button>
          </div>
        </form>

        <div>
          <h2 className="h2 mb-3">Posted</h2>
          {list === null ? (
            <div className="card card-pad text-sm text-ink-muted">Loading…</div>
          ) : list.length === 0 ? (
            <div className="card"><EmptyState icon={Megaphone} title="No notices yet" /></div>
          ) : (
            <div className="space-y-3">
              {list.map((n) => (
                <div key={n.id} className="card card-pad flex gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-ink">{n.title}</div>
                    {n.body && <p className="mt-1 whitespace-pre-line text-sm text-ink-soft">{n.body}</p>}
                    <Attachments files={n.files} compact />
                    <div className="mt-2 text-[12px] text-ink-muted">{[AUDIENCE.find((a) => a.id === n.audience)?.label, branchName(n.centerId), ago(n.at)].filter(Boolean).join(' · ')}</div>
                  </div>
                  <button type="button" className="icon-btn h-fit" aria-label="Delete notice" onClick={() => remove(n)}><Trash2 className="h-4 w-4" /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
