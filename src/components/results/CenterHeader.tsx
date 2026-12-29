'use client';

import { useEffect, useState } from 'react';
import type { ResultSnapshot } from '@/lib/results';

/**
 * The center's branding at the top of the parents' page. A wide logo (a banner with the name in it)
 * is shown large on its own; a square logo, or none, sits beside the center's name.
 */
/** "Exam results 2026–27" — the page's title under the logo: bold, with the year as the one green accent. */
function Title({ title, year, center: centered }: { title: string; year: string; center?: boolean }) {
  return (
    <p
      className={`inline-flex items-center gap-2 rounded-full bg-cream-soft px-4 py-1.5 font-display text-[15px] font-extrabold tracking-tight text-ink sm:text-base ${
        centered ? 'mt-3' : 'mt-1'
      }`}
    >
      {title}
      {year && <span className="text-green">{year}</span>}
    </p>
  );
}

export function CenterHeader({ center, title, year }: { center: ResultSnapshot['center']; title: string; year: string }) {
  const [wide, setWide] = useState(false);

  // Measure the logo once it's available (a data URL is often decoded before the page is interactive).
  useEffect(() => {
    if (!center.logo) return;
    const img = new Image();
    img.onload = () => setWide(img.naturalWidth / Math.max(1, img.naturalHeight) >= 1.8);
    img.src = center.logo;
  }, [center.logo]);

  if (center.logo && wide) {
    return (
      <header className="rounded-3xl bg-white px-4 py-4 text-center ring-1 ring-ink/[0.06] sm:px-6">
        {/* eslint-disable-next-line @next/next/no-img-element -- the center's own uploaded logo (data URL) */}
        <img src={center.logo} alt={center.name} className="mx-auto max-h-24 w-auto max-w-full object-contain sm:max-h-28" />
        <Title title={title} year={year} center />
      </header>
    );
  }

  return (
    <header className="flex items-center gap-3">
      {center.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- the center's own uploaded logo (data URL)
        <img
          src={center.logo}
          alt=""
          className="h-12 w-12 shrink-0 rounded-2xl bg-white object-contain p-1 ring-1 ring-ink/[0.06]"
        />
      ) : (
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white font-display text-lg font-extrabold text-ink ring-1 ring-ink/[0.06]">
          {center.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <div className="min-w-0">
        <p className="truncate font-display text-[17px] font-extrabold">{center.name}</p>
        <Title title={title} year={year} />
      </div>
    </header>
  );
}
