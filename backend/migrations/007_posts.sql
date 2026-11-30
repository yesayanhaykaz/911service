-- Guides, blog articles and news stories written by SEO specialists and editors.
-- A post has one slug for all languages and is listed at /{kind} and opened at /{kind}/{slug}
-- (/guides, /blog, /news; Russian and English under /ru and /en). A language without a title is not published in it.
CREATE TABLE post_categories (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    slug text NOT NULL UNIQUE CHECK (length(slug) <= 80 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    names jsonb NOT NULL CHECK (jsonb_typeof(names) = 'object' AND names ?& ARRAY['hy','ru','en']),
    sort_order integer NOT NULL DEFAULT 100 CHECK (sort_order BETWEEN 0 AND 100000),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE posts (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kind text NOT NULL CHECK (kind IN ('guide','blog','news')),
    slug text NOT NULL CHECK (length(slug) <= 120 AND slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
    published_at timestamptz,
    category_id bigint REFERENCES post_categories(id) ON DELETE SET NULL,
    author text NOT NULL DEFAULT '' CHECK (char_length(author) <= 120),
    cover_image text NOT NULL DEFAULT '' CHECK (char_length(cover_image) <= 1000),
    featured boolean NOT NULL DEFAULT false,
    noindex boolean NOT NULL DEFAULT false,
    sources jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(sources) = 'array'),
    related_ids bigint[] NOT NULL DEFAULT '{}',
    product_slugs text[] NOT NULL DEFAULT '{}',
    translations jsonb NOT NULL CHECK (jsonb_typeof(translations) = 'object'),
    created_by bigint REFERENCES staff(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (kind, slug),
    CHECK (status <> 'published' OR published_at IS NOT NULL)
);

CREATE INDEX posts_public_order ON posts (kind, published_at DESC) WHERE status = 'published';
CREATE INDEX posts_category ON posts (category_id);
