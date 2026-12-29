import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-cream-soft px-6 text-center">
      <p className="eyebrow-text">404</p>
      <h1 className="mt-2 font-display text-3xl font-extrabold tracking-tight">
        This page doesn’t <span className="text-green">exist</span>
      </h1>
      <Link href="/dashboard" className="btn-primary mt-6">
        Back to dashboard
      </Link>
    </div>
  );
}
