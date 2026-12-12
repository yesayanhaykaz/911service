import assert from 'node:assert/strict';

const origin = process.env.PUBLIC_ORIGIN || 'http://localhost:3000';
const email = process.env.SMOKE_EMAIL;
const password = process.env.SMOKE_PASSWORD;
assert(email && password, 'Use a dedicated test database and provide SMOKE_EMAIL and SMOKE_PASSWORD.');

async function request(path, { method = 'GET', data, cookie, expect = 200 } = {}) {
  const response = await fetch(origin + path, {
    method,
    headers: {
      'User-Agent': 'Googlebot',
      ...(method === 'GET' || method === 'HEAD' ? {} : { Origin: origin }),
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: data === undefined ? undefined : JSON.stringify(data),
    redirect: 'manual',
    signal: AbortSignal.timeout(20000),
  });
  assert.equal(response.status, expect, method + ' ' + path + ' returned ' + response.status);
  return response;
}
const text = async (path, options) => (await request(path, options)).text();
const json = async (path, options) => (await request(path, options)).json();

const services = ['kofei-aparatneri-veranorogum', 'elektriki-carayutyun', 'robot-poshekulneri-veranorogum',
  'elektromeqenaneri-licqavorichner', 'tesaxcikneri-texadrum'].map((slug) => '/' + slug);
const paths = ['', '/about', '/contact', '/terms', '/privacy', ...services];

for (const language of ['hy', 'ru', 'en']) {
  const base = language === 'hy' ? '' : '/' + language;
  for (const path of paths) {
    const html = await text(base + path || '/');
    assert(html.includes('<html lang="' + language + '"'));
    const canonical = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert(canonical, 'Missing canonical for ' + (base + path || '/'));
    assert.equal(new URL(canonical).href, new URL(base + path || '/', origin).href);
    assert.match(html, /hreflang="ru"/i);
    assert(html.includes('application/ld+json') && html.includes('LocalBusiness'));
  }
}
await request('/hy/contact', { expect: 308 });
await request('/ru/does-not-exist', { expect: 404 });
assert.match(await text('/robots.txt'), /Disallow: \/admin/);
assert.match(await text('/sitemap.xml'), /sitemaps\/hy\.xml/);
assert.match(await text('/sitemaps/en.xml'), /\/en\/contact/);
assert.match(await text('/vardan-contact.vcf'), /TEL;TYPE=CELL:/);
assert.match(await text('/admin'), /<meta name="robots" content="noindex, nofollow"/);
await request('/api/admin/products', { expect: 401 });
const catalog = await json('/api/public/catalog');
for (const path of services) {
  assert(catalog.some(({ slug, published }) => published && path === '/' + slug), 'Seeded product missing: ' + path);
}
// Earlier service addresses redirect permanently to the new pages.
assert.equal(new URL((await request('/services/coffee-machine', { expect: 301 })).headers.get('location'), origin).pathname, '/kofei-aparatneri-veranorogum');
assert.equal(new URL((await request('/en/services/microwave', { expect: 301 })).headers.get('location'), origin).pathname, '/en');
assert.equal(new URL((await request('/ru/pricing', { expect: 301 })).headers.get('location'), origin).pathname, '/ru');

await request('/api/admin/bookings', { expect: 401 });
const smokeKey = crypto.randomUUID();
const created = await json('/api/public/bookings', {
  method: 'POST', expect: 201,
  data: { name: 'Smoke Test', phone: '+37455123456', device: 'Coffee machine', fault: 'No water', address: 'Arabkir', problem: 'No water', locale: 'en', requestKey: smokeKey },
});
// A request's photos are uploaded with the key the browser generated for it.
const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const upload = (key) => fetch(origin + '/api/public/booking-photos?key=' + key, {
  method: 'POST', headers: { Origin: origin, 'Content-Type': 'image/png' }, body: pixel, signal: AbortSignal.timeout(20000),
});
assert.equal((await upload(smokeKey)).status, 201);
assert.equal((await upload(crypto.randomUUID())).status, 404);
const login = await request('/api/auth/login', { method: 'POST', data: { email, password } });
const setCookie = login.headers.get('set-cookie');
const cookie = setCookie?.split(';')[0];
assert(cookie, 'Sign-in must set a session cookie');
assert.match(setCookie, /; HttpOnly/i);
if (origin.startsWith('https://')) {
  assert.match(setCookie, /^__Host-service911_session=/);
  assert.match(setCookie, /; Secure/i);
}
try {
  const slug = 'smoke-product-' + Date.now();
  const route = '/en/' + slug;
  const copy = {
    name: 'Smoke catalog repair', description: 'Catalog-managed description', heroTagline: 'Appliance service',
    waMsg: 'Please check my appliance', problems: [{ title: 'Power issue', desc: 'Will not start' }],
    repairTypes: ['Diagnostics'], brands: ['Philips'],
  };
  const draft = {
    slug, image: '/logo.jpg', price: '7,000 AMD', sortOrder: 1, published: false,
    translations: { hy: { ...copy, name: 'Փորձնական վերանորոգում' }, ru: { ...copy, name: 'Пробный ремонт' }, en: copy },
  };
  const product = await json('/api/admin/products', { method: 'POST', cookie, data: draft, expect: 201 });
  const productAPI = '/api/admin/products/' + product.id;
  try {
    await request(route, { expect: 404 });
    const productsBefore = await json('/api/admin/products', { cookie });
    assert(productsBefore.some(({ id, published }) => id === product.id && !published));
    await request(productAPI, { method: 'PUT', cookie, data: { ...draft, published: true } });
    const detail = await text(route);
    assert(detail.includes('Smoke catalog repair') && detail.includes('7,000 AMD') && detail.includes('Catalog-managed description'));
    assert(detail.includes(origin + route) && detail.includes('"@type":"Service"'));
    assert((await text('/ru/' + slug)).includes('Пробный ремонт'));
    assert((await text('/en')).includes(route));
    assert((await text('/en/contact')).includes('Smoke catalog repair'));
    assert((await text('/sitemaps/en.xml')).includes(origin + route));
    const redirectedPath = '/ru/' + slug;
    const redirect = await json('/api/admin/seo/redirects', { method: 'POST', cookie, expect: 201, data: {
      fromPath: redirectedPath, toPath: route, statusCode: 301, enabled: true,
    } });
    try {
      const moved = await request(redirectedPath + '?ref=smoke', { expect: 301 });
      assert.equal(new URL(moved.headers.get('location'), origin).href, origin + route + '?ref=smoke');
      assert(!(await text('/sitemaps/ru.xml')).includes(origin + redirectedPath));
      assert(!/<link[^>]*hreflang="ru"/i.test(await text(route)));
    } finally {
      await request('/api/admin/seo/redirects/' + redirect.id, { method: 'DELETE', cookie });
    }
    assert((await text('/sitemaps/ru.xml')).includes(origin + redirectedPath));
    const edited = { ...draft, translations: { ...draft.translations, en: { ...copy, name: 'Edited catalog repair' } } };
    await request(productAPI, { method: 'PUT', cookie, data: { ...edited, published: true } });
    assert((await text(route)).includes('Edited catalog repair'));
    await request(productAPI, { method: 'PUT', cookie, data: edited });
    await request(route, { expect: 404 });
    assert(!(await text('/sitemaps/en.xml')).includes(origin + route));
    await request(productAPI, { method: 'PUT', cookie, data: { ...edited, published: true } });
  } finally {
    await request(productAPI, { method: 'DELETE', cookie, expect: 204 });
  }
  await request(route, { expect: 404 });
  assert(!(await text('/en')).includes(route));

  const postSlug = 'smoke-guide-' + Date.now();
  const postData = {
    kind: 'guide', slug: postSlug, status: 'draft', publishedAt: null, categoryId: null, author: 'Smoke Author', coverImage: '/logo.jpg',
    featured: false, noindex: false, sources: [{ title: 'Manual', url: 'https://example.com/manual' }], relatedIds: [], productSlugs: ['kofei-aparatneri-veranorogum'],
    translations: { en: { title: 'Smoke descaling guide', excerpt: 'Smoke summary', body: '## First step\n\nUnplug the machine.\n\n## Second step\n\nRinse.\n\n### Detail\n\n<script>alert(1)</script>', seoTitle: '', seoDescription: '', coverAlt: 'Coffee machine', tags: ['Smoke'] } },
  };
  const post = await json('/api/admin/posts', { method: 'POST', cookie, data: postData, expect: 201 });
  const postRoute = '/en/guides/' + postSlug;
  try {
    await request(postRoute, { expect: 404 });
    await request('/api/admin/posts/' + post.id, { method: 'PUT', cookie, data: { ...postData, status: 'published' } });
    const article = await text(postRoute);
    assert(article.includes('Smoke descaling guide') && article.includes('id="first-step"') && article.includes('"@type":"Article"'));
    assert(article.includes('rel="canonical" href="' + origin + postRoute + '"') && !article.includes('<script>alert(1)</script>'));
    assert(!/hreflang="ru"/.test(article));
    assert((await text('/en/guides')).includes(postRoute));
    assert((await text('/en/kofei-aparatneri-veranorogum')).includes(postRoute));
    assert((await text('/sitemaps/en.xml')).includes(origin + postRoute));
    assert(!(await text('/sitemaps/ru.xml')).includes(postSlug));
    assert.match(await text('/ru/guides/' + postSlug), /<meta name="robots" content="noindex, follow"/);
    await request('/api/admin/posts/' + post.id, { method: 'PUT', cookie, data: { ...postData, status: 'published', slug: postSlug + '-moved' } });
    const moved = await request(postRoute, { expect: 301 });
    assert.equal(new URL(moved.headers.get('location'), origin).pathname, postRoute + '-moved');
  } finally {
    await request('/api/admin/posts/' + post.id, { method: 'DELETE', cookie, expect: 204 });
  }
  await request(postRoute + '-moved', { expect: 404 });

  const bookings = await json('/api/admin/bookings?status=new', { cookie });
  const saved = bookings.find((booking) => booking.id === created.id);
  assert.equal(saved?.problem, 'No water');
  assert.equal(saved?.address, 'Arabkir');
  assert.equal(saved?.photos.length, 1);
  const photo = await request('/api/admin/bookings/' + created.id + '/photos/' + saved.photos[0], { cookie });
  assert.equal(photo.headers.get('content-type'), 'image/png');
  await request('/api/admin/bookings/' + created.id, {
    method: 'PATCH', cookie, data: { status: 'confirmed', notes: 'Called', version: saved.version },
  });
  const confirmed = await json('/api/admin/bookings?status=confirmed', { cookie });
  assert(confirmed.some((item) => item.id === created.id && item.notes === 'Called'));

  const page = '/api/admin/seo/contact/en';
  await request(page, { method: 'PUT', cookie, data: {
    title: 'Managed search title', h1: 'Managed contact heading', noindex: true,
    body: 'Legacy page text',
    jsonLd: { '@context': 'https://schema.org', '@type': 'WebPage', name: '</script><script>test</script>' },
    faqs: [{ question: 'Where do you repair?', answer: 'Yerevan' }],
  } });
  try {
    const html = await text('/en/contact');
    assert(html.includes('<title>Managed search title</title>') && html.includes('Managed contact heading'));
    assert(html.includes('Where do you repair?') && html.includes('FAQPage'));
    assert(html.includes('Legacy page text'));
    assert(!html.includes('</script><script>test</script>'));
    assert(!((await text('/sitemaps/en.xml')).includes(origin + '/en/contact')));
    await request(page, { method: 'PATCH', cookie, data: {
      bodyMarkdown: '## Managed section\n\n**Formatted safely**\n\n# No duplicate heading\n\n![Blocked image](/logo.jpg)\n\n[Unsafe link](javascript:confirm%281%29)\n\n<iframe src="https://example.com/"></iframe>',
    } });
    const formatted = await text('/en/contact');
    assert(formatted.includes('<h2>Managed section</h2>') && formatted.includes('<strong>Formatted safely</strong>'));
    assert(!formatted.includes('<h1>No duplicate heading</h1>'));
    assert(!/<img[^>]*alt="Blocked image"/.test(formatted));
    assert(!/<a[^>]*href="javascript:/.test(formatted));
    assert(!/<iframe[^>]*src="https:\/\/example\.com\//.test(formatted));
  } finally {
    await request(page, { method: 'DELETE', cookie });
  }
  assert((await text('/sitemaps/en.xml')).includes(origin + '/en/contact'));
  await request('/api/admin/seo/indexing', { method: 'PUT', cookie, data: { siteIndexable: false } });
  try {
    assert(!((await text('/robots.txt')).includes('Sitemap:')));
    assert.match(await text('/en/contact'), /<meta name="robots" content="noindex, nofollow"/);
    assert(!((await text('/sitemap.xml')).includes('sitemaps/en.xml')));
  } finally {
    await request('/api/admin/seo/indexing', { method: 'PUT', cookie, data: { siteIndexable: true } });
  }

} finally {
  await request('/api/auth/logout', { method: 'POST', cookie, expect: 204 });
}
await request('/api/auth/me', { cookie, expect: 401 });
console.log('Verified 42 localized pages, product CRUD and publication, guides, blog and news publishing, redirects, crawler endpoints, vCard, staff sessions, booking persistence and safe SEO publishing.');
