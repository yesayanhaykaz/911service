import { NextResponse, type NextRequest } from 'next/server';
import { contentSecurityPolicy, emptySEOSettings, loadSEOSettings, trackersForHost, type SEOSettings } from '@/lib/seo-settings';

async function settings(): Promise<SEOSettings | undefined> {
  try { return await loadSEOSettings(); }
  catch { return undefined; }
}

function secure(request: NextRequest, response: NextResponse, config: SEOSettings | undefined) {
  // Development needs eval for fast refresh, so the policy applies to production builds.
  if (process.env.NODE_ENV === 'production') {
    response.headers.set('Content-Security-Policy', contentSecurityPolicy(trackersForHost(config || emptySEOSettings, request.headers.get('host'))));
  }
  if (config?.hideSite) response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return response;
}

export async function proxy(request: NextRequest) {
  const config = await settings();
  if (request.method !== 'GET' && request.method !== 'HEAD') return secure(request, NextResponse.next(), config);

  // Verification files, the OpenAI challenge and the IndexNow key are served at their exact paths.
  const file = config?.files.find(({ path }) => path === request.nextUrl.pathname);
  if (file) {
    return new NextResponse(request.method === 'HEAD' ? null : file.content, { headers: {
      'Content-Type': file.contentType,
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
    } });
  }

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
  return secure(request, NextResponse.next(), config);
}

export const config = {
  matcher: ['/((?!api(?:/|$)|admin(?:/|$)|_next(?:/|$)|sitemaps(?:/|$)|robots\\.txt$|sitemap\\.xml$|logo\\.jpg$|icon\\.jpg$|vardan-contact\\.vcf$).*)'],
};
