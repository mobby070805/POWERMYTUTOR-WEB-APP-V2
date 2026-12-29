'use client';

import { FileText, Paperclip, X } from 'lucide-react';
import { useRef, useState } from 'react';

/** A photo / PDF attached to a notice, event, leave request or homework (same shape as in the phone app). */
export interface AppFile { id: string; name: string; mime: string; url: string; size?: number }

/** Shows attached files: photos as pictures, PDFs and videos as rows. They open in a new tab. */
export function Attachments({ files, compact }: { files?: AppFile[]; compact?: boolean }) {
  if (!files?.length) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      {files.map((f) =>
        f.mime.startsWith('image/') ? (
          <a key={f.id} href={f.url} target="_blank" rel="noreferrer" title={f.name}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={f.url} alt={f.name} className={`rounded-xl border border-cream-line object-cover ${compact ? 'h-24 w-32' : 'h-40 w-56'}`} />
          </a>
        ) : (
          <a key={f.id} href={f.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-cream-line px-3 py-2 text-sm hover:bg-cream-soft">
            <FileText className="h-4 w-4 text-brand" /> <span className="max-w-[220px] truncate">{f.name}</span>
          </a>
        ),
      )}
    </div>
  );
}

type Att = { key: string; id?: string; name: string; status: 'uploading' | 'done' | 'error'; error?: string; preview?: string };

/** "Attach photo or PDF": uploads each file at once and keeps its id for saving. */
/** `portal`: used on the teacher / parent web pages (their own sign-in). */
export function useAttachPicker({ videos = false, portal = false }: { videos?: boolean; portal?: boolean } = {}) {
  const [files, setFiles] = useState<Att[]>([]);
  const input = useRef<HTMLInputElement>(null);

  async function upload(f: File) {
    const key = `${Date.now()}-${Math.random()}`;
    const preview = f.type.startsWith('image/') ? URL.createObjectURL(f) : undefined;
    setFiles((cur) => [...cur, { key, name: f.name, status: 'uploading', preview }]);
    try {
      const form = new FormData();
      form.append('file', f);
      const res = await fetch('/api/app/files', { method: 'POST', body: form, credentials: 'same-origin', headers: portal ? { 'x-pmt-portal': '1' } : undefined });
      const data = (await res.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!res.ok || !data.id) throw new Error(data.error || 'Upload failed.');
      setFiles((cur) => cur.map((x) => (x.key === key ? { ...x, id: data.id, status: 'done' } : x)));
    } catch (e) {
      setFiles((cur) => cur.map((x) => (x.key === key ? { ...x, status: 'error', error: (e as Error).message } : x)));
    }
  }

  const picker = (
    <div>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={`image/jpeg,image/png,image/webp,application/pdf${videos ? ',video/mp4' : ''}`}
        onChange={(e) => {
          for (const f of Array.from(e.target.files ?? [])) upload(f);
          e.target.value = '';
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {files.map((f) => (
          <span key={f.key} className={`inline-flex items-center gap-2 rounded-xl border px-2.5 py-1.5 text-[13px] ${f.status === 'error' ? 'border-danger text-danger' : 'border-cream-line'}`} title={f.error}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {f.preview ? <img src={f.preview} alt="" className="h-7 w-7 rounded object-cover" /> : <FileText className="h-4 w-4" />}
            <span className="max-w-[160px] truncate">{f.status === 'uploading' ? 'Uploading…' : f.status === 'error' ? f.error : f.name}</span>
            <button type="button" aria-label="Remove file" onClick={() => setFiles((cur) => cur.filter((x) => x.key !== f.key))}>
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ))}
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => input.current?.click()}>
          <Paperclip className="h-4 w-4" /> Attach {videos ? 'photo, PDF or video' : 'photo or PDF'}
        </button>
      </div>
    </div>
  );

  return {
    picker,
    ids: files.filter((f) => f.status === 'done' && f.id).map((f) => f.id!),
    uploading: files.some((f) => f.status === 'uploading'),
    failed: files.some((f) => f.status === 'error'),
    clear: () => setFiles([]),
  };
}
