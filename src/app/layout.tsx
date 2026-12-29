import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import { Inter, Sora } from 'next/font/google';
import { Providers } from '@/components/Providers';
import './globals.css';

const sora = Sora({ subsets: ['latin'], weight: ['600', '700', '800'], variable: '--font-sora', display: 'swap' });
const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Power My Tutor', template: '%s · Power My Tutor' },
  description: 'Run your tuition center: students, batches, exams, marks, performance and report cards in one place.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: '#FFFFFF',
  width: 'device-width',
  initialScale: 1,
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Set by the middleware on a center's own domain (results.yourcenter.in): a public page, no account.
  const publicPage = (await headers()).get('x-pmt-public') === '1';
  return (
    <html lang="en-IN" className={`${sora.variable} ${inter.variable}`}>
      <body>
        <Providers publicPage={publicPage}>{children}</Providers>
      </body>
    </html>
  );
}
