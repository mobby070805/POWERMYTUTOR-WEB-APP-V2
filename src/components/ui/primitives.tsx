'use client';

import { motion } from 'framer-motion';
import { ArrowUpRight, Check, TrendingDown, TrendingUp } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { InfoTip } from '@/components/ui/InfoTip';
import { STATUS_LABEL } from '@/lib/analytics';
import { initials } from '@/lib/format';
import type { ExamStatus } from '@/lib/types';

export function PageHeader({
  title,
  description,
  actions,
  back,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <div className="mb-5 sm:mb-7">
      {back && (
        <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[13px] font-medium text-ink-muted hover:text-ink">
          <span aria-hidden>←</span> {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h1 className="page-title">{title}</h1>
          {description && <p className="mt-1 text-sm text-ink-muted sm:text-[15px]">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function StatCard({
  label,
  value,
  sub,
  href,
  icon: Icon,
  delta,
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  href?: string;
  icon?: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  delta?: number | null;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-ink-muted sm:text-[13px]">{label}</span>
        {href ? (
          <ArrowUpRight className="h-4 w-4 text-ink-faint transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-ink" strokeWidth={1.8} />
        ) : Icon ? (
          <Icon className="h-4 w-4 text-ink-faint" strokeWidth={1.8} />
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
        <span className="num font-display text-[1.45rem] font-bold tracking-tight text-ink sm:text-[1.75rem]">{value}</span>
        {delta !== undefined && delta !== null && <Delta value={delta} />}
      </div>
      {sub && <div className="mt-0.5 truncate text-[12px] text-ink-muted sm:text-[13px]">{sub}</div>}
    </>
  );
  if (href) {
    return (
      <Link href={href} className="card-link card-pad group block">
        {body}
      </Link>
    );
  }
  return <div className="card card-pad">{body}</div>;
}

export function Delta({ value, suffix = ' pts' }: { value: number; suffix?: string }) {
  if (value === 0) return <span className="text-[12px] font-medium text-ink-muted">±0{suffix}</span>;
  const up = value > 0;
  return (
    <span className={`inline-flex items-center gap-0.5 whitespace-nowrap text-[12px] font-semibold ${up ? 'text-green' : 'text-danger'}`}>
      {up ? <TrendingUp className="h-3.5 w-3.5" strokeWidth={2} /> : <TrendingDown className="h-3.5 w-3.5" strokeWidth={2} />}
      {up ? '+' : '−'}
      {Math.abs(value)}
      {suffix}
    </span>
  );
}

export function StatusPill({ status, progress }: { status: ExamStatus; progress?: { entered: number; roster: number } }) {
  if (status === 'completed')
    return (
      <span className="pill-green">
        <Check className="h-3 w-3" strokeWidth={2.4} />
        {STATUS_LABEL[status]}
      </span>
    );
  if (status === 'partial')
    return (
      <span className="pill border border-ink font-semibold text-ink">
        {progress ? <span className="num">{progress.entered}/{progress.roster} entered</span> : STATUS_LABEL[status]}
      </span>
    );
  if (status === 'pending') return <span className="pill-ink">{STATUS_LABEL[status]}</span>;
  return <span className="pill-outline">{STATUS_LABEL[status]}</span>;
}

export function Avatar({ name, size = 'md', dark, photo }: { name: string; size?: 'sm' | 'md' | 'lg'; dark?: boolean; photo?: string }) {
  const s = size === 'sm' ? 'h-8 w-8 text-[11px]' : size === 'lg' ? 'h-14 w-14 text-base' : 'h-9 w-9 text-xs';
  const [broken, setBroken] = useState(false);
  if (photo && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small private photo from our own API, cached by the browser
      <img src={photo} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className={`shrink-0 rounded-full border border-ink/10 bg-cream-soft object-cover ${s}`} />
    );
  }
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold ${s} ${
        dark ? 'bg-brand/10 text-brand' : 'border border-ink/10 bg-cream-soft text-ink-soft'
      }`}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <Icon className="h-8 w-8 text-ink-faint" strokeWidth={1.5} />
      <p className="mt-3 font-display text-base font-bold text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ProgressBar({ value, max, tone = 'ink' }: { value: number; max: number; tone?: 'ink' | 'green' }) {
  const w = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink/[0.07]">
      <motion.div
        className={`h-full rounded-full ${tone === 'green' ? 'bg-green' : 'bg-brand'}`}
        initial={{ width: 0 }}
        animate={{ width: `${w}%` }}
        transition={{ duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
      />
    </div>
  );
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  id,
  size = 'md',
}: {
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: React.ReactNode }[];
  id: string;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="scrollbar-none -mx-1 overflow-x-auto px-1">
      <div className="inline-flex rounded-full border border-ink/10 bg-white p-1">
        {options.map((o) => {
          const active = o.value === value;
          return (
            <button
              key={o.value}
              onClick={() => onChange(o.value)}
              className={`relative whitespace-nowrap rounded-full font-medium transition-colors ${
                size === 'sm' ? 'px-3 py-1 text-[12px]' : 'px-3.5 py-1.5 text-[13px]'
              } ${active ? 'text-white' : 'text-ink-muted hover:text-ink'}`}
            >
              {active && (
                <motion.span
                  layoutId={`seg-${id}`}
                  className="absolute inset-0 rounded-full bg-brand"
                  transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                />
              )}
              <span className="relative">{o.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Field({
  label,
  error,
  hint,
  children,
  className = '',
  info,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
  /** Text for an (i) button next to the label. */
  info?: React.ReactNode;
}) {
  return (
    <label className={`block ${className}`}>
      <span className="label flex items-center gap-1">
        {label}
        {info && <InfoTip label={`About ${label.toLowerCase()}`}>{info}</InfoTip>}
      </span>
      {children}
      {error ? (
        <span className="mt-1 block text-[12px] text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-[12px] text-ink-muted">{hint}</span>
      ) : null}
    </label>
  );
}

export function CardHeader({
  title,
  sub,
  action,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="h2">{title}</h2>
        {sub && <p className="mt-0.5 text-[13px] text-ink-muted">{sub}</p>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="group inline-flex items-center gap-0.5 text-[13px] font-semibold text-ink hover:underline">
      {children}
      <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" strokeWidth={2} />
    </Link>
  );
}

export function ScoreText({ value, pass, className = '' }: { value: number | null; pass: number; className?: string }) {
  if (value === null) return <span className={`text-ink-faint ${className}`}>—</span>;
  return (
    <span className={`num font-semibold ${value < pass ? 'text-danger' : 'text-ink'} ${className}`}>
      {value.toFixed(1).replace(/\.0$/, '')}%
    </span>
  );
}
