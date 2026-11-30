-- One document holds search-engine, tracking, robots and sitemap settings.
-- Secrets live in a separate column so public reads can never include them.
CREATE TABLE seo_settings (
    id integer PRIMARY KEY CHECK (id = 1),
    data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(data) = 'object'),
    secrets jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(secrets) = 'object'),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- Carry over the Yandex counter and the site indexing switch from business settings.
INSERT INTO seo_settings (id, data)
SELECT 1, jsonb_build_object(
    'yandexMetrica', coalesce(data->>'analyticsID', ''),
    'hideSite', NOT coalesce((data->>'siteIndexable')::boolean, true),
    'openingHours', '["Mo-Sa 09:00-21:00","Su 10:00-18:00"]'::jsonb
)
FROM settings WHERE id = 1;

INSERT INTO seo_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
