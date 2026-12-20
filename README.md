# 911 Service

Next.js renders the Armenian, Russian and English repair website and staff console. The Go API handles PostgreSQL migrations, content, SEO, bookings and staff authentication.

## Run locally

Use Node.js 20.20+ and Go 1.27.4+, with PostgreSQL 16. For native development, create a PostgreSQL database and export its connection string before starting either process.

```sh
export DATABASE_URL='postgres://USER:PASSWORD@127.0.0.1:5432/service911?sslmode=disable'
export PUBLIC_ORIGIN=http://localhost:3000
export INTERNAL_API_URL=http://127.0.0.1:8080

(cd backend && go run .)
# In a second shell with the same environment
npm ci
npm run dev
```

Open [the website](http://localhost:3000) or [the staff console](http://localhost:3000/admin). The API listens on `127.0.0.1:8080` by default. Use the exact `PUBLIC_ORIGIN` in your browser for same-origin request validation.

## Deploy with Docker Compose

1. Copy `.env.example` to `.env`. Set `POSTGRES_PASSWORD` to a randomly generated secret. Set `PUBLIC_ORIGIN` to your HTTPS origin (no trailing slash) and `CADDY_ADDRESS` to its hostname.
2. Point the hostname at the server and allow inbound TCP 80 and 443 so Caddy can issue and renew TLS certificates. Run `docker compose up -d --build --wait`. The API applies migrations and loads the initial website content before it becomes ready.
3. Provision the first administrator from a Bash or Zsh terminal using a password manager and a unique password of at least 12 bytes.

```sh
read -rs SERVICE911_ADMIN_PASSWORD
printf '%s\n' "$SERVICE911_ADMIN_PASSWORD" | docker compose exec -T api service911 create-admin admin@example.com
unset SERVICE911_ADMIN_PASSWORD
```

With the native process, run the same command using `(cd backend && go run . create-admin admin@example.com)` after the pipe. Only Caddy has published ports in Compose. Configure IP forwarding at the edge if operating behind a trusted upstream load balancer. Set `TRUST_EDGE_IP=true` only for an API reachable exclusively from an edge that overwrites `X-Real-IP`.

Store encrypted PostgreSQL backups outside the deployment host and test restoring them before launch. Keep the `pg_data` and `edge_data` volumes across upgrades. The API exposes `/health/live` and `/health/ready` on its private port for monitoring. For a managed PostgreSQL instance, give the application its own database and use `sslmode=verify-full` with the provider’s certificate configuration.

## Staff access

| Role | Access |
| --- | --- |
| Administrator | All sections, including product catalog, staff accounts, activity log, and search & tracking settings |
| Content editor | Localized site copy, settings, SEO, and guides, blog and news |
| SEO Specialist | Page metadata, page texts and FAQs, guides, blog and news, image library, redirects, and search & tracking settings |
| Booking operator | Filter requests, update status from intake to completion or cancellation, and record internal notes |

Manage existing and new repair products at `/admin/products`. Products have Armenian, Russian and English content, an image, display price, sort order, and a draft or published state. Published products are the main services: each has its own page at the top level of the site, such as `/kofei-aparatneri-veranorogum` (`/ru/…` and `/en/…` in the other languages), and appears in the navigation, the footer, eligible sitemaps and the request form. A slug cannot reuse a fixed page's address, such as `about` or `blog`. Other appliances are listed on the home page from the `home` content section. Choose the SEO Specialist role in Staff accounts to grant SEO access only.

Open `/admin/cms/seo` for metadata, social previews, structured data, the image library, redirects, and indexing. Use `/admin/cms/page-texts` for headings, introductions, Markdown content, and on-page FAQs. Saving one section preserves the other section’s changes.

Open `/admin/cms/posts` (administrators, content editors and SEO specialists) to write guides, blog articles and news stories. They are listed at `/guides`, `/blog` and `/news` and open at `/{section}/{slug}`, with `/ru` and `/en` versions. A post is published in every language that has a title, and a language without one shows the original with a note, marked noindex with a canonical link to the original. Each post has a Markdown body with a table of contents built from its `##` and `###` headings, a cover image from the image library, a category, an author, sources, tags, an SEO title and meta description per language, related services and related posts. Posts can be drafts, scheduled with a future publish date, published, or archived. Changing the slug or type of a published post adds permanent redirects from its earlier addresses. Published posts appear in the localized sitemaps with hreflang links and images, in the navigation once a section has posts, on the home page, and on the service pages they are linked to. They carry Article, BlogPosting or NewsArticle structured data. Listing pages take metadata and page texts from the SEO workspace.

Open `/admin/seo/settings` (administrators and SEO specialists) for search-engine verification tags and files, analytics and ad pixels, the Meta Conversions API, brand and social data, robots.txt, sitemap additions, and IndexNow. The settings are one database document cached for about 15 seconds. Saved values override the matching environment variables listed in `.env.example`. The Google Analytics 4 snippet is part of the server-rendered `<head>` on `911service.am` only, so Search Console can verify the site through it; it runs under Google Consent Mode v2, which is denied until the visitor accepts analytics cookies. Other tags load only after cookie consent, and each configured tag's hosts are added to the Content-Security-Policy.

Open `/admin/analytics` (administrators and SEO specialists) for first-party visitor analytics. A small script on the public site sends page views, active time, scroll depth, every click with its position, taps on Call, WhatsApp, Viber, Telegram, email and the contact card, the time a visitor is away after a call or chat tap, request-form steps and errors, copied text, rage clicks, language and cookie choices, Core Web Vitals and JavaScript errors to `/api/public/collect`. It sets no cookies: a visit id lives in the tab's sessionStorage, and a visitor id is kept in localStorage only after the visitor accepts analytics cookies; otherwise visitors are counted with a hash whose salt is replaced daily and deleted. No IP address or full user agent is stored, the country comes from Cloudflare's `CF-IPCountry` header, signed-in staff and bots are not counted, and data is kept for 400 days. The console has an overview with trends and a visit-to-customer funnel, calls and contacts (where people tap, time before the tap, estimated call length, what they did next, weekday and hour, request-form funnel), traffic sources and campaigns, pages, audience, a click heatmap drawn on the live page for desktop, tablet and mobile, speed and errors, a searchable list of visits with each visitor's full journey, and a live view. Every report filters by period, device, source, language, country, landing page and referrer, and tables export to CSV. Each repair request shows the visit it came from.

Bookings appear in the repair request queue with the device, problem type, address, description and up to three photos. The browser shrinks each photo to 240 KB or less and uploads it with the request's key within an hour of sending the request. After sending, the visitor can continue the conversation in WhatsApp with the request prefilled. Staff can change their own passwords in **My account**. Password changes, resets, and account access changes revoke established sessions. 

Armenian keeps the existing unprefixed URLs. Russian and English use `/ru` and `/en`. SEO overrides are published by page and language. The sitemap index at `/sitemap.xml` links to three localized sitemaps. The sitemaps omit pages flagged noindex or canonicalized to a different URL.

## Verify

Use a disposable database for verification. The Go integration suite creates a temporary PostgreSQL schema. The HTTP smoke script inserts a test booking and temporarily overrides the English contact page SEO.

```sh
(cd backend && TEST_DATABASE_URL="$DATABASE_URL" go test -race ./... && go vet ./...)
npm run build
npm start
# With the API and production frontend running and a test administrator provisioned
SMOKE_EMAIL=smoke@example.test SMOKE_PASSWORD='your-test-password' npm run test:smoke
```

The frontend build picks up `INTERNAL_API_URL` for its development-style reverse proxy rules. Supply it during build and runtime if running outside Compose on a different API address. In Compose, Caddy handles browser calls and Next.js calls the API on the private network.
