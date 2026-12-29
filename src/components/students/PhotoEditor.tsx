'use client';

import { Loader2, RotateCcw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/ui/Modal';
import { drawPhoto, photoSlack, type PhotoFrame } from '@/lib/image';

const STAGE = 264;
const MAX_ZOOM = 4;
const START: PhotoFrame = { rotate: 0, zoom: 1, x: 0, y: 0 };

/**
 * Lets staff straighten and centre a student's photo before it's saved: drag to move,
 * zoom in on the face, and turn it a quarter at a time. The circle shows what lists will show.
 */
export function PhotoEditor({
  image,
  onClose,
  onSave,
}: {
  image: HTMLImageElement | null;
  onClose: () => void;
  onSave: (frame: PhotoFrame) => Promise<void>;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; from: PhotoFrame } | null>(null);
  const [frame, setFrame] = useState<PhotoFrame>(START);
  const [saving, setSaving] = useState(false);

  useEffect(() => setFrame(START), [image]);

  // Redraw on every change, sharp on high-density screens.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !image) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const size = Math.round(STAGE * dpr);
    if (c.width !== size) c.width = c.height = size;
    const ctx = c.getContext('2d');
    if (ctx) drawPhoto(ctx, image, frame, size);
  }, [image, frame]);

  /** Keeps the photo filling the frame whatever the move, zoom or turn. */
  function fit(f: PhotoFrame): PhotoFrame {
    if (!image) return f;
    const zoom = Math.min(MAX_ZOOM, Math.max(1, f.zoom));
    const slack = photoSlack(image, { rotate: f.rotate, zoom });
    const clamp = (v: number, m: number) => Math.min(m, Math.max(-m, v));
    return { rotate: ((f.rotate % 360) + 360) % 360, zoom, x: clamp(f.x, slack.x), y: clamp(f.y, slack.y) };
  }

  const update = (change: Partial<PhotoFrame>) => setFrame((f) => fit({ ...f, ...change }));
  const turn = (by: number) =>
    // Turning swaps the photo's sides, so the offset turns with it.
    setFrame((f) => fit({ ...f, rotate: f.rotate + by, x: by > 0 ? -f.y : f.y, y: by > 0 ? f.x : -f.x }));

  async function save() {
    setSaving(true);
    try {
      await onSave(frame);
    } finally {
      setSaving(false);
    }
  }

  if (typeof document === 'undefined') return null;
  // Rendered at the page root: the photo sits inside the profile heading, which can't hold a dialog.
  return createPortal(
    <Modal
      open={!!image}
      onClose={() => !saving && onClose()}
      title="Adjust photo"
      description="Drag to move · zoom in on the face · turn it upright."
      size="sm"
      footer={
        <>
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="btn-primary" onClick={save} disabled={saving}>
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save photo
          </button>
        </>
      }
    >
      <div className="flex flex-col items-center gap-4">
        <div className="relative overflow-hidden rounded-3xl bg-cream-soft" style={{ width: STAGE, height: STAGE }}>
          <canvas
            ref={canvas}
            className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
            aria-label="Photo — drag to move it"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, from: frame };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d || d.id !== e.pointerId) return;
              setFrame(fit({ ...d.from, x: d.from.x + (e.clientX - d.x) / STAGE, y: d.from.y + (e.clientY - d.y) / STAGE }));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
            onWheel={(e) => update({ zoom: frame.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08) })}
          />
          {/* The circle is what lists show; the dimmed corners still appear on the report card. */}
          <div className="pointer-events-none absolute inset-0 rounded-full ring-2 ring-white" style={{ boxShadow: '0 0 0 999px rgba(28,25,23,0.35)' }} />
        </div>

        <div className="flex w-full max-w-[264px] items-center gap-2.5">
          <ZoomOut className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
          <input
            type="range"
            min={1}
            max={MAX_ZOOM}
            step={0.01}
            value={frame.zoom}
            onChange={(e) => update({ zoom: Number(e.target.value) })}
            className="w-full accent-[#1C1917]"
            aria-label="Zoom"
          />
          <ZoomIn className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
        </div>

        <div className="flex items-center gap-2">
          <button type="button" className="btn-ghost btn-sm" onClick={() => turn(-90)}>
            <RotateCcw className="h-4 w-4" strokeWidth={1.8} /> Turn left
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => turn(90)}>
            <RotateCw className="h-4 w-4" strokeWidth={1.8} /> Turn right
          </button>
          <button type="button" className="btn-sm rounded-full px-3 py-1.5 text-[13px] font-medium text-ink-muted hover:text-ink" onClick={() => setFrame(START)}>
            Reset
          </button>
        </div>
      </div>
    </Modal>,
    document.body,
  );
}
