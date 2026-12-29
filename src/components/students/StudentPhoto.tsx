'use client';

import { Camera, Crop, Loader2, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Avatar } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { photoUrl } from '@/lib/format';
import { photoFromUrl, photoToBlob, readPhoto, type PhotoFrame } from '@/lib/image';
import { useStore } from '@/lib/store';
import type { Student } from '@/lib/types';
import { PhotoEditor } from './PhotoEditor';

/**
 * The student's photo on their profile, with a camera button to add or change it (on a phone this
 * offers the camera too) and a way to remove it. Each photo is positioned, zoomed and turned
 * upright in the editor, then squared and shrunk before upload.
 */
export function StudentPhoto({ student }: { student: Student }) {
  const { saveStudent } = useStore();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState<HTMLImageElement | null>(null);

  async function choose(file: File | undefined) {
    if (input.current) input.current.value = '';
    if (!file) return;
    try {
      setEditing(await readPhoto(file));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t open that photo.', 'error');
    }
  }

  async function adjust() {
    setMenu(false);
    const url = photoUrl(student);
    if (!url) return;
    setBusy(true);
    try {
      setEditing(await photoFromUrl(url));
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t load the photo.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function upload(image: HTMLImageElement, frame: PhotoFrame) {
    setBusy(true);
    try {
      const blob = await photoToBlob(image, frame);
      const res = await fetch(`/api/photos/${encodeURIComponent(student.id)}`, { method: 'PUT', headers: { 'Content-Type': blob.type }, body: blob });
      const json = (await res.json().catch(() => ({}))) as { version?: string; error?: string };
      if (!res.ok || !json.version) throw new Error(json.error || 'Couldn’t save the photo.');
      saveStudent({ ...student, photo: json.version });
      setEditing(null);
      toast('Photo saved');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Couldn’t save the photo.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setMenu(false);
    setBusy(true);
    const res = await fetch(`/api/photos/${encodeURIComponent(student.id)}`, { method: 'DELETE' }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return toast('Couldn’t remove the photo.', 'error');
    saveStudent({ ...student, photo: '' });
    toast('Photo removed');
  }

  return (
    <span className="relative inline-flex shrink-0">
      <Avatar name={student.name} size="lg" dark photo={photoUrl(student)} />
      <button
        type="button"
        onClick={() => (student.photo ? setMenu((m) => !m) : input.current?.click())}
        disabled={busy}
        className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-cream-soft bg-white text-ink shadow-soft hover:bg-cream-soft"
        aria-label={student.photo ? 'Change or remove photo' : 'Add photo'}
        title={student.photo ? 'Change or remove photo' : 'Add photo'}
      >
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" strokeWidth={2} />}
      </button>
      {menu && (
        <span className="absolute left-0 top-full z-20 mt-2 w-48 rounded-2xl bg-white p-1.5 text-sm font-normal tracking-normal shadow-lift ring-1 ring-ink/10">
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-cream-soft"
            onClick={() => {
              setMenu(false);
              input.current?.click();
            }}
          >
            <Camera className="h-4 w-4" strokeWidth={1.8} /> Change photo
          </button>
          <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left hover:bg-cream-soft" onClick={adjust}>
            <Crop className="h-4 w-4" strokeWidth={1.8} /> Adjust or rotate
          </button>
          <button type="button" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-danger hover:bg-cream-soft" onClick={remove}>
            <Trash2 className="h-4 w-4" strokeWidth={1.8} /> Remove photo
          </button>
        </span>
      )}
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
      <PhotoEditor image={editing} onClose={() => setEditing(null)} onSave={(frame) => (editing ? upload(editing, frame) : Promise.resolve())} />
    </span>
  );
}
