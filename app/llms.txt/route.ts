import { loadCatalog, loadPostsSafe, loadSite } from '@/lib/public-api';
import { kindOfSegment, listingPages, postLabels, postURL } from '@/lib/posts';
import { pageCopy, pageURL } from '@/lib/seo';
import { unavailableOnError } from '@/lib/sitemap';

export const dynamic = 'force-dynamic';

// A guide to the site for AI answer engines (llmstxt.org), built from the live catalog and posts.
// A file saved at /llms.txt in Search & tracking settings replaces it, because the proxy serves those first.
export function GET() {
  return unavailableOnError(build);
}

const line = (value: string) => value.replace(/\s+/g, ' ').trim();

async function build() {
  const [{ settings }, { content: en }, products, posts] = await Promise.all([loadSite('hy'), loadSite('en'), loadCatalog(), loadPostsSafe()]);
  if (!settings.siteIndexable) return new Response('Not found\n', { status: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  const published = products.filter(({ published }) => published);
  const out = [
    '# ' + settings.businessName,
    '',
    '> ' + line(en.home.hero.subtitle),
    '',
    line(`${settings.businessName} repairs household appliances and provides electrician, EV charger and security camera services in ${settings.city}, Armenia. Phone: ${settings.phoneLabel || settings.phone}.` +
      ' The site is in Armenian (default, no prefix), Russian (/ru) and English (/en).'),
    '',
    '## Services',
    ...published.map(({ slug, translations }) =>
      `- [${line(translations.en.name)}](${pageURL('services.' + slug, 'en')}): ${line(translations.en.description)}` +
      ` (Armenian: ${pageURL('services.' + slug, 'hy')}, Russian: ${pageURL('services.' + slug, 'ru')})`),
    '',
    '## Main pages',
    ...(['home', 'about', 'contact', 'terms', 'privacy'] as const).map((page) =>
      `- [${line(pageCopy(page, en).name)}](${pageURL(page, 'en')}) · Armenian: ${pageURL(page, 'hy')} · Russian: ${pageURL(page, 'ru')}`),
  ];
  for (const listing of listingPages) {
    const items = posts.filter((post) => post.kind === kindOfSegment(listing) && !post.noindex);
    if (!items.length) continue;
    out.push('', '## ' + postLabels.en.listingTitles[listing]);
    for (const post of items.slice(0, 50)) {
      const locale = post.translations.en?.title ? 'en' : post.translations.hy?.title ? 'hy' : 'ru';
      const text = post.translations[locale]!;
      out.push(`- [${line(text.title)}](${postURL(post, locale)})${text.excerpt ? ': ' + line(text.excerpt) : ''}`);
    }
  }
  out.push('', '## Optional', `- [Sitemap](${new URL('/sitemap.xml', pageURL('home', 'hy')).href})`);
  return new Response(out.join('\n') + '\n', {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300' },
  });
}
