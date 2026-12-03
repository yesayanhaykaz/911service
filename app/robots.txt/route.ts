import { loadSite } from '@/lib/public-api';
import { aiTrainingCrawlers, loadSEOSettings } from '@/lib/seo-settings';
import { siteURL } from '@/lib/site';
import { unavailableOnError } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

export function GET() {
  // A failed robots.txt must not read as "allow everything" or an outage of the whole site, so it is a retryable 503.
  return unavailableOnError(build);
}

async function build() {
  const [{ settings }, seo] = await Promise.all([loadSite('hy'), loadSEOSettings()]);
  // The hide-site switch is read live through the site settings, so it applies immediately.
  const hidden = !settings.siteIndexable;
  const lines = ['User-agent: *'];
  if (hidden) lines.push('Disallow: /');
  else {
    lines.push('Allow: /', 'Disallow: /api/', 'Disallow: /admin');
    for (const path of seo.disallowPaths || []) lines.push('Disallow: ' + path);
  }
  if (!hidden && seo.blockAITraining) {
    lines.push('', '# AI training crawlers. AI search and answer bots keep the default rules above.');
    for (const bot of aiTrainingCrawlers) lines.push('User-agent: ' + bot);
    lines.push('Disallow: /');
  }
  if (!hidden && seo.customRobots.trim()) lines.push('', '# Custom rules', seo.customRobots.trim());
  if (!hidden) lines.push('', 'Sitemap: ' + new URL('/sitemap.xml', siteURL).href);
  return new Response(lines.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=60' },
  });
}
