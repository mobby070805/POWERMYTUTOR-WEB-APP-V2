import { AppLogo } from '@/components/ui/AppLogo';

/** Shared shell of the public result pages parents open: cream page, narrow column, quiet footer. */
export function PublicFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-cream-soft">
      <main className="mx-auto max-w-3xl px-4 pb-14 pt-4 sm:px-6 sm:pt-10">
        {children}
        <p className="mt-10 flex items-center justify-center gap-2 text-[12px] text-ink-muted">
          <AppLogo size={18} />
          Shared with Power My Tutor
        </p>
      </main>
    </div>
  );
}

export function Unavailable({ title, text }: { title: string; text: string }) {
  return (
    <div className="mx-auto mt-16 max-w-md rounded-3xl bg-white p-8 text-center ring-1 ring-ink/[0.06]">
      <p className="font-display text-lg font-extrabold">{title}</p>
      <p className="mt-1 text-sm text-ink-muted">{text}</p>
    </div>
  );
}
