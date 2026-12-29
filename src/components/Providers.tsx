'use client';

import { MotionConfig } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { ToastProvider } from '@/components/ui/Toast';
import { StoreProvider } from '@/lib/store';

/** Pages that work without a loaded workspace: account steps before the app opens, and platform admin. */
const STANDALONE = ['/login', '/app-login', '/family', '/teach', '/signup', '/verify-email', '/billing', '/forgot-password', '/reset-password', '/onboarding', '/admin', '/c', '/d', '/r'];

export function Providers({ children, publicPage }: { children: React.ReactNode; publicPage?: boolean }) {
  const pathname = usePathname() ?? '/';
  // A center's own domain shows the results page at "/", so the path alone can't tell.
  const standalone = publicPage || STANDALONE.some((p) => pathname === p || pathname.startsWith(`${p}/`));
  return (
    <MotionConfig reducedMotion="user">
      <ToastProvider>{standalone ? children : <StoreProvider>{children}</StoreProvider>}</ToastProvider>
    </MotionConfig>
  );
}
