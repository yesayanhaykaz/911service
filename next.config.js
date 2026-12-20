/** @type {import('next').NextConfig} */
module.exports = {
  output: 'standalone',
  poweredByHeader: false,
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'i.pinimg.com' },
    ],
    formats: ['image/webp', 'image/avif'],
    qualities: [75, 80, 85],
    maximumRedirects: 0,
  },
  async redirects() {
    return [{ source: '/hy/:path*', destination: '/:path*', permanent: true }];
  },
  async rewrites() {
    const api = process.env.INTERNAL_API_URL || 'http://127.0.0.1:8080';
    return { beforeFiles: [
      { source: '/', destination: '/hy' },
      { source: '/:page(about|contact|terms|privacy|guides|blog|news)', destination: '/hy/:page' },
      { source: '/:section(guides|blog|news)/:path*', destination: '/hy/:section/:path*' },
      { source: '/api/:path*', destination: api + '/api/:path*' },
      { source: '/vardan-contact.vcf', destination: api + '/api/public/vcard' },
      // Armenian service pages, such as /kofei-aparatneri-veranorogum. Language prefixes are left alone.
      { source: '/:slug((?!hy$|ru$|en$|api$|admin$)[a-z0-9]+(?:-[a-z0-9]+)*)', destination: '/hy/:slug' },
    ] };
  },
  async headers() {
    return [
      { source: '/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        // SAMEORIGIN lets the admin click heatmap frame public pages; /admin itself is DENY below.
        { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ] },
      // Public pages get a Content-Security-Policy from proxy.ts that includes configured tag hosts.
      { source: '/admin/:path*', headers: [
        ...(process.env.NODE_ENV === 'production' ? [{
          key: 'Content-Security-Policy',
          value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        }] : []),
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Cache-Control', value: 'private, no-store' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ] },
    ];
  },
};
