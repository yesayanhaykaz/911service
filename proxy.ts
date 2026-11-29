import { NextResponse, type NextRequest } from 'next/server';

export async function proxy(request: NextRequest) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return NextResponse.next();

  const origin = process.env.INTERNAL_API_URL || 'http://127.0.0.1:8080';
  const lookup = new URL('/api/public/redirect', origin);
  lookup.searchParams.set('path', request.nextUrl.pathname);
  try {
    const response = await fetch(lookup, { cache: 'no-store', signal: AbortSignal.timeout(800) });
    if (response.ok) {
      const { toPath, statusCode } = await response.json();
      if (typeof toPath === 'string' && /^\/(?:[A-Za-z0-9._~-]+(?:\/[A-Za-z0-9._~-]+)*)?$/.test(toPath) &&
          toPath !== request.nextUrl.pathname && [301, 302, 307, 308].includes(statusCode)) {
        const target = new URL(toPath, process.env.PUBLIC_ORIGIN || request.nextUrl.origin);
        target.search = request.nextUrl.search;
        return NextResponse.redirect(target, statusCode);
      }
    }
  } catch {
    // Keep serving the original URL if the redirect service is unavailable.
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!api(?:/|$)|admin(?:/|$)|_next(?:/|$)|sitemaps(?:/|$)|robots\\.txt$|sitemap\\.xml$|logo\\.jpg$|icon\\.jpg$|vardan-contact\\.vcf$).*)'],
};
