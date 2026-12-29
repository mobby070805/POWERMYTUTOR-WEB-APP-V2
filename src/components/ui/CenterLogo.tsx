'use client';

import type { Center } from '@/lib/types';

/**
 * The center's uploaded logo, or — until one is added — a monogram tile from its short code,
 * so documents never have an empty corner.
 */
export function CenterLogo({ center, size = 56, className = '' }: { center: Center; size?: number; className?: string }) {
  const logo = center.branding?.logo;
  if (logo) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- data URL, nothing for next/image to optimise
      <img
        src={logo}
        alt={`${center.name} logo`}
        className={`shrink-0 object-contain ${className}`}
        style={{ height: size, width: 'auto', maxWidth: size * 3 }}
      />
    );
  }
  const mark = (center.code || center.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || '·';
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-2xl bg-ink font-display font-extrabold tracking-tight text-white ${className}`}
      style={{ height: size, width: size, fontSize: size * (mark.length > 2 ? 0.3 : 0.38) }}
      aria-hidden
    >
      {mark}
    </span>
  );
}
