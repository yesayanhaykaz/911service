CREATE TABLE products (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE CHECK (length(slug) <= 100 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    legacy_key text UNIQUE,
    image text NOT NULL,
    price text NOT NULL DEFAULT '',
    sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 100000),
    published boolean NOT NULL DEFAULT false,
    translations jsonb NOT NULL CHECK (jsonb_typeof(translations) = 'object' AND translations ?& ARRAY['hy','ru','en']),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX products_public_order ON products (sort_order, id) WHERE published;

-- Copy the live CMS values, including any names, copy or images edited
-- after installation. The original route and visual styles are retained.
WITH services(key, position) AS (
    VALUES ('coffeeMachine', 10), ('robotVacuum', 20), ('vacuum', 30), ('microwave', 40),
           ('hairDryer', 50), ('iron', 60), ('ironAir', 70), ('carCharger', 80), ('homeElectrical', 90)
)
INSERT INTO products (slug, legacy_key, image, sort_order, published, translations)
SELECT max(list.data -> services.key ->> 'slug') FILTER (WHERE list.locale = 'hy'),
       services.key,
       coalesce(nullif(settings.data -> 'serviceImages' ->> services.key, ''), '/logo.jpg'),
       services.position,
       true,
       jsonb_object_agg(list.locale, (details.data -> services.key) || jsonb_build_object(
           'name', list.data -> services.key ->> 'name',
           'waMsg', list.data -> services.key ->> 'waMsg'
       ))
FROM services
CROSS JOIN settings
JOIN content AS list ON list.section = 'services_list'
JOIN content AS details ON details.section = 'servicePages' AND details.locale = list.locale
WHERE settings.id = 1
GROUP BY services.key, services.position, settings.data
ORDER BY services.position;
