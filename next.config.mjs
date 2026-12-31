/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Self-contained server bundle (only the files it needs) — smaller and lighter on memory in production.
  output: 'standalone',
  // Database drivers load as plain Node modules (PGlite ships WebAssembly that must not be bundled).
  serverExternalPackages: ['pg', '@electric-sql/pglite'],
  // Lets a second dev server (e.g. a verification run) build into its own folder: NEXT_DIST_DIR=.next-verify.
  distDir: process.env.NEXT_DIST_DIR || '.next',
  // "/" → /dashboard lives in src/middleware.ts, so a center's parents.* address can open the parent portal instead.
  // Browsers that have seen the app once always go straight to https (no http downgrade).
  async headers() {
    if (process.env.NODE_ENV !== 'production') return [];
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // No page can be shown inside another site's frame (stops click-tricking).
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      // Shared result links are for parents only — keep them out of search engines.
      { source: '/c/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] },
    ];
  },
};

export default nextConfig;
