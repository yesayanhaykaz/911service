-- The footer column titles and legal link labels move into the new navigation section, which the SEO workspace edits.
-- The navigation section itself is added from locales.json when the API starts.
UPDATE content
SET data = jsonb_set(data, '{footer}', (data->'footer') - 'servicesTitle' - 'companyTitle' - 'contactTitle' - 'terms' - 'privacy'),
    updated_at = now()
WHERE section = 'ui' AND data ? 'footer';
