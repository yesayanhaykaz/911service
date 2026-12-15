// Search-engine and tracking settings edited at /admin/seo/settings.
// The API resolves environment-variable defaults, so this is the effective configuration.

export type MetaTag = { name: string; content: string };
export type PublicFile = { path: string; content: string; contentType: string };

export type SEOSettings = {
  googleVerification: string[] | null;
  bingVerification: string;
  yandexVerification: string;
  pinterestVerification: string;
  facebookDomainVerification: string;
  otherMeta: MetaTag[] | null;
  files: PublicFile[];
  ga4: string;
  gtm: string;
  metaPixel: string;
  tiktokPixel: string;
  yandexMetrica: string;
  clarity: string;
  serverEvents: boolean;
  shareImage: string;
  socialProfiles: string[] | null;
  twitterHandle: string;
  streetAddress: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  priceRange: string;
  openingHours: string[] | null;
  hideSite: boolean;
  blockAITraining: boolean;
  disallowPaths: string[] | null;
  customRobots: string;
  sitemapExtraURLs: string[] | null;
  sitemapExcludePaths: string[] | null;
  indexNowKey: string;
};

export type Trackers = Pick<SEOSettings, 'ga4' | 'gtm' | 'metaPixel' | 'tiktokPixel' | 'yandexMetrica' | 'clarity' | 'serverEvents'>;

export const emptySEOSettings: SEOSettings = {
  googleVerification: [], bingVerification: '', yandexVerification: '', pinterestVerification: '',
  facebookDomainVerification: '', otherMeta: [], files: [], ga4: '', gtm: '', metaPixel: '', tiktokPixel: '',
  yandexMetrica: '', clarity: '', serverEvents: false, shareImage: '', socialProfiles: [], twitterHandle: '',
  streetAddress: '', postalCode: '', latitude: '', longitude: '', priceRange: '', openingHours: [],
  hideSite: false, blockAITraining: false, disallowPaths: [], customRobots: '', sitemapExtraURLs: [],
  sitemapExcludePaths: [], indexNowKey: '',
};

const TTL = 15_000;
let cached: { value: SEOSettings; expires: number } | undefined;
let pending: Promise<SEOSettings> | undefined;

async function fetchSettings(): Promise<SEOSettings> {
  const base = process.env.INTERNAL_API_URL || 'http://127.0.0.1:8080';
  const response = await fetch(new URL('/api/public/seo-settings', base), { cache: 'no-store', signal: AbortSignal.timeout(2500) });
  if (!response.ok) throw new Error('SEO settings API returned ' + response.status);
  return { ...emptySEOSettings, ...(await response.json()) };
}

// Cached in memory for about 15 seconds. A failed refresh keeps serving the last good copy.
export async function loadSEOSettings(): Promise<SEOSettings> {
  const now = Date.now();
  if (cached && cached.expires > now) return cached.value;
  pending ??= fetchSettings().then((value) => {
    cached = { value, expires: Date.now() + TTL };
    return value;
  }).catch((error) => {
    if (cached) {
      cached = { value: cached.value, expires: Date.now() + 5000 };
      return cached.value;
    }
    throw error;
  }).finally(() => { pending = undefined; });
  return pending;
}

export function trackersOf(s: SEOSettings): Trackers {
  return { ga4: s.ga4, gtm: s.gtm, metaPixel: s.metaPixel, tiktokPixel: s.tiktokPixel, yandexMetrica: s.yandexMetrica, clarity: s.clarity, serverEvents: s.serverEvents };
}

// Google Analytics counts visits to the live domain only, not localhost, previews or other hosts.
const GA4_HOST = '911service.am';

export function trackersForHost(s: SEOSettings, host: string | null): Trackers {
  const trackers = trackersOf(s);
  return host?.toLowerCase().replace(/:\d+$/, '') === GA4_HOST ? trackers : { ...trackers, ga4: '' };
}

export function hasTrackers(t: Trackers) {
  return Boolean(t.ga4 || t.gtm || t.metaPixel || t.tiktokPixel || t.yandexMetrica || t.clarity);
}

// Hosts each tag needs, added to the Content-Security-Policy only when that tag is configured.
export function cspSources(t: Trackers) {
  const script = new Set<string>(), connect = new Set<string>(), img = new Set<string>(), frame = new Set<string>();
  if (t.ga4 || t.gtm) {
    script.add('https://www.googletagmanager.com');
    for (const host of ['https://*.google-analytics.com', 'https://*.analytics.google.com', 'https://*.googletagmanager.com']) { connect.add(host); img.add(host); }
    img.add('https://www.google.com'); img.add('https://www.google.am');
    connect.add('https://www.google.com');
  }
  if (t.gtm) { script.add('https://tagmanager.google.com'); frame.add('https://www.googletagmanager.com'); }
  if (t.metaPixel) {
    script.add('https://connect.facebook.net');
    connect.add('https://www.facebook.com'); connect.add('https://connect.facebook.net');
    img.add('https://www.facebook.com');
  }
  if (t.tiktokPixel) {
    script.add('https://analytics.tiktok.com');
    connect.add('https://analytics.tiktok.com'); connect.add('https://*.tiktok.com'); connect.add('https://*.tiktokw.us');
    img.add('https://analytics.tiktok.com');
  }
  if (t.yandexMetrica) {
    script.add('https://mc.yandex.ru'); script.add('https://yastatic.net');
    for (const host of ['https://mc.yandex.ru', 'https://mc.yandex.com', 'https://mc.yandex.am']) { connect.add(host); img.add(host); }
    connect.add('wss://mc.yandex.ru'); connect.add('wss://mc.yandex.com');
    img.add('https://yandex.ru'); img.add('https://yandex.com');
    frame.add('https://mc.yandex.ru'); frame.add('https://mc.yandex.com');
  }
  if (t.clarity) {
    script.add('https://www.clarity.ms'); script.add('https://*.clarity.ms');
    connect.add('https://*.clarity.ms'); img.add('https://*.clarity.ms'); img.add('https://c.bing.com');
  }
  const list = (set: Set<string>) => (set.size ? ' ' + [...set].join(' ') : '');
  return { script: list(script), connect: list(connect), img: list(img), frame: list(frame) };
}

export function contentSecurityPolicy(t: Trackers) {
  const s = cspSources(t);
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'" + s.script,
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://i.pinimg.com https://images.unsplash.com" + s.img,
    "connect-src 'self'" + s.connect,
    'frame-src https://www.google.com' + s.frame,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

// Crawlers that collect content for model training. AI search and user-triggered fetchers
// (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, Claude-User, PerplexityBot) stay allowed.
export const aiTrainingCrawlers = [
  'GPTBot', 'ClaudeBot', 'anthropic-ai', 'Google-Extended', 'Applebot-Extended', 'CCBot', 'Bytespider',
  'meta-externalagent', 'FacebookBot', 'cohere-ai', 'cohere-training-data-crawler', 'Diffbot', 'Omgilibot',
  'omgili', 'ImagesiftBot', 'Timpibot', 'AI2Bot', 'PanguBot', 'Amazonbot', 'MistralAI-Training',
  'Google-CloudVertexBot', 'Kangaroo Bot', 'Webzio-Extended',
];

export function excludedFromSitemap(url: string, patterns: string[] | null) {
  if (!patterns?.length) return false;
  const path = new URL(url).pathname;
  return patterns.some((pattern) => pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : path === pattern || path === pattern.replace(/\/$/, ''));
}

// Google Consent Mode v2 defaults, rendered before any Google tag can load. A returning visitor's
// saved choice (see components/Tracking.tsx) is applied here too, so the first page view has it.
export const consentDefaults = "window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;" +
  "gtag('consent','default',{ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied',analytics_storage:'denied'," +
  "functionality_storage:'granted',security_storage:'granted',wait_for_update:500});gtag('set','ads_data_redaction',true);" +
  "(function(){var m=document.cookie.match(/(?:^|; )site_consent=a([01])\\.m([01])(?:;|$)/);if(!m)return;" +
  "var a=m[1]==='1'?'granted':'denied',d=m[2]==='1'?'granted':'denied';" +
  "gtag('consent','update',{analytics_storage:a,ad_storage:d,ad_user_data:d,ad_personalization:d});})();";

// The standard gtag.js snippet. Search Console verifies ownership by finding it in the <head> of the page source.
export const ga4ScriptURL = (id: string) => 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(id);
export const ga4Snippet = (id: string) =>
  "window.dataLayer = window.dataLayer || [];\nfunction gtag(){dataLayer.push(arguments);}\ngtag('js', new Date());\n\ngtag('config', '" + encodeURIComponent(id) + "');";
