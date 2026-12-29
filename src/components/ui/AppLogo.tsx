/** The Power My Tutor mark (graduation cap over the "P"). Decorative: pair it with the name. */
export function AppLogo({ size = 32, className = '' }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a tiny static file; no optimisation needed
    <img src="/brand/logo-160.png" alt="" width={size} height={size} className={`shrink-0 select-none ${className}`} draggable={false} />
  );
}
