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
      { source: '/services/:path*', destination: '/hy/services/:path*' },
      { source: '/:page(pricing|about|contact)', destination: '/hy/:page' },
      { source: '/api/:path*', destination: api + '/api/:path*' },
      { source: '/vardan-contact.vcf', destination: api + '/api/public/vcard' },
    ] };
  },
  async headers() {
    return [
      { source: '/:path*', headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ...(process.env.NODE_ENV === 'production' ? [{
          key: 'Content-Security-Policy',
          value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: https://mc.yandex.ru https://i.pinimg.com https://images.unsplash.com; connect-src 'self'; frame-src https://www.google.com; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
        }] : []),
      ] },
      { source: '/admin/:path*', headers: [
        { key: 'Cache-Control', value: 'private, no-store' },
        { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
      ] },
    ];
  },
};
