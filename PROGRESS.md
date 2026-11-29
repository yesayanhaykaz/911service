# Full-stack upgrade

- Scope: preserve the public Next.js pages and their three languages. PostgreSQL owns localized content, settings, bookings, staff and SEO overrides. Go serves the APIs.
- Access: administrators manage the entire console, editors manage content/settings/SEO, operators manage repair requests.
- SEO: preserve Armenian URLs, add /ru and /en, and adapt Hamematir's localized metadata, page text, FAQs, canonical, social and structured-data overrides.
- [x] Migrations, seed data and Go routes, with PostgreSQL integration tests.
- [x] Connect public pages and add localized SEO and sitemap.
- [x] Implement and verify the staff console.
- [x] Verify production build, runtime flows and deployment instructions.


Verified with PostgreSQL integration tests, Go vet, the Next.js production build, TypeScript, npm audit and govulncheck. The Compose HTTPS smoke test covered 42 localized routes and secure staff cookies. Chrome covered language switching, booking retries, booking updates, CMS publishing and reset, and mobile overflow.

The full-stack release is live at https://911service.am behind the existing Nginx and Cloudflare. Verified all 42 localized routes, production administrator login and logout, booking persistence, and PostgreSQL superuser login through the SSH tunnel. The former frontend is available for rollback. Nightly local database backups are enabled and the first archive passed verification. See deploy/README.md for the production layout and rollback path.

## Catalog and SEO workspace

- [x] Import the nine existing repair services from saved translations and images into Products. Verify create, edit, draft, publish and delete on the live-rendered catalog.
- [x] Add the SEO Specialist role and separate screens for metadata, page texts and FAQs, media, redirects, and indexing.
- [x] Verify backend permissions and migrations with PostgreSQL, and verify public routes and staff workflows with HTTP and Chrome. Use the deployment runbook and take a fresh database backup for release.
