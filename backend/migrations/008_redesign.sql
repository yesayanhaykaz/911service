-- 2026 redesign: five main services at top-level Armenian URLs, the other
-- appliances listed on the home page only, and richer repair requests.

-- The redesigned pages read new content sections, which the API adds from
-- locales.json after migrating. The earlier sections are no longer shown.
DELETE FROM content WHERE section IN ('nav', 'hero', 'services', 'problems', 'whyUs', 'howItWorks', 'reviews',
    'finalCta', 'footer', 'servicePages', 'services_list', 'pricing', 'about', 'contact');

-- Main services move to their own URLs. Page SEO and post links follow the slug.
CREATE TEMPORARY TABLE redesign_slugs (old_slug text PRIMARY KEY, new_slug text NOT NULL, position integer NOT NULL) ON COMMIT DROP;
INSERT INTO redesign_slugs VALUES
    ('coffee-machine', 'kofei-aparatneri-veranorogum', 10),
    ('home-electrical', 'elektriki-carayutyun', 20),
    ('robot-vacuum', 'robot-poshekulneri-veranorogum', 30),
    ('car-charger', 'elektromeqenaneri-licqavorichner', 40);

UPDATE products p SET slug = s.new_slug, sort_order = s.position, published = true, updated_at = now()
FROM redesign_slugs s WHERE p.slug = s.old_slug;
UPDATE page_seo p SET page_key = 'services.' || s.new_slug
FROM redesign_slugs s WHERE p.page_key = 'services.' || s.old_slug;
UPDATE posts SET product_slugs = (
    SELECT coalesce(array_agg(coalesce(s.new_slug, old.slug) ORDER BY old.position), '{}')
    FROM unnest(posts.product_slugs) WITH ORDINALITY AS old(slug, position)
    LEFT JOIN redesign_slugs s ON s.old_slug = old.slug
) WHERE product_slugs && ARRAY(SELECT old_slug FROM redesign_slugs);

-- Search-friendly names and introductions for the main services.
CREATE TEMPORARY TABLE redesign_names (slug text PRIMARY KEY, data jsonb NOT NULL) ON COMMIT DROP;
INSERT INTO redesign_names VALUES
('kofei-aparatneri-veranorogum', '{
  "hy": {"name": "Կոֆեի ապարատների վերանորոգում", "heroTagline": "Էսպրեսո, ավտոմատ և կապսուլային մեքենաներ",
         "description": "Կոֆեի ապարատների ախտորոշում, վերանորոգում և սպասարկում Երևանում։ Աշխատում ենք բոլոր ապրանքանիշերի հետ՝ DeLonghi, Jura, Saeco, Philips, Nespresso և այլն։ Վերցնում ենք տնից և վերադարձնում երաշխիքով։"},
  "ru": {"name": "Ремонт кофемашин", "heroTagline": "Эспрессо, автоматические и капсульные кофемашины",
         "description": "Диагностика, ремонт и обслуживание кофемашин в Ереване. Работаем со всеми брендами — DeLonghi, Jura, Saeco, Philips, Nespresso и другими. Заберём из дома и вернём с гарантией."},
  "en": {"name": "Coffee Machine Repair", "heroTagline": "Espresso, automatic and capsule machines",
         "description": "Coffee machine diagnostics, repair and maintenance in Yerevan. All brands, including DeLonghi, Jura, Saeco, Philips and Nespresso. We pick up from your home and return it with a warranty."}
}'),
('elektriki-carayutyun', '{
  "hy": {"name": "Էլեկտրիկի ծառայություններ տանը", "heroTagline": "Վարդակներ, ավտոմատ անջատիչներ, էլեկտրամոնտաժ",
         "description": "Էլեկտրիկի կանչ տուն Երևանում։ Լուծում ենք էլեկտրականության հետ կապված ցանկացած խնդիր՝ վարդակների և անջատիչների փոխարինում, ավտոմատ անջատիչների և վահանակի տեղադրում, լարերի անցկացում և էլեկտրամոնտաժ։"},
  "ru": {"name": "Услуги электрика на дому", "heroTagline": "Розетки, автоматы, электромонтаж",
         "description": "Вызов электрика на дом в Ереване. Решаем любые проблемы с электричеством — замена розеток и выключателей, установка автоматов и щитков, прокладка проводки и электромонтаж."},
  "en": {"name": "Electrician Services at Home", "heroTagline": "Sockets, circuit breakers and wiring",
         "description": "Call an electrician to your home in Yerevan. We fix any electrical problem: replacing sockets and switches, installing circuit breakers and panels, running new wiring and full electrical installation."}
}'),
('robot-poshekulneri-veranorogum', '{
  "hy": {"name": "Ռոբոտ փոշեկուլների վերանորոգում", "heroTagline": "Մարտկոց, նավիգացիա, շարժիչներ, լիցքավորման կայան",
         "description": "Ռոբոտ փոշեկուլների վերանորոգում Երևանում՝ Xiaomi, Roborock, iRobot, Dreame, Ecovacs և այլ ապրանքանիշեր։ Փոխարինում ենք մարտկոցներ, շտկում նավիգացիան, շարժիչները և լիցքավորման կայանը։"},
  "ru": {"name": "Ремонт роботов-пылесосов", "heroTagline": "Аккумулятор, навигация, моторы, док-станция",
         "description": "Ремонт роботов-пылесосов в Ереване — Xiaomi, Roborock, iRobot, Dreame, Ecovacs и другие бренды. Меняем аккумуляторы, чиним навигацию, моторы и док-станции."},
  "en": {"name": "Robot Vacuum Repair", "heroTagline": "Batteries, navigation, motors and docks",
         "description": "Robot vacuum repair in Yerevan for Xiaomi, Roborock, iRobot, Dreame, Ecovacs and other brands. We replace batteries and fix navigation, motors and charging docks."}
}'),
('elektromeqenaneri-licqavorichner', '{
  "hy": {"name": "Էլեկտրամեքենաների լիցքավորիչների տեղադրում", "heroTagline": "Տնային EV լիցքավորման կայաններ",
         "description": "Էլեկտրամեքենաների լիցքավորիչների ընտրություն, տեղադրում և վերանորոգում Երևանում։ Անցկացնում ենք առանձին սնուցման գիծ, տեղադրում պաշտպանություն և կարգավորում խելացի լիցքավորումը։"},
  "ru": {"name": "Установка зарядных станций для электромобилей", "heroTagline": "Домашние зарядные станции EV",
         "description": "Подбор, установка и ремонт зарядных станций для электромобилей в Ереване. Прокладываем отдельную линию питания, ставим защиту и настраиваем умную зарядку."},
  "en": {"name": "EV Charger Installation", "heroTagline": "Home EV charging stations",
         "description": "EV charger selection, installation and repair in Yerevan. We run a dedicated power line, fit the right protection and set up smart charging."}
}');

UPDATE products p SET translations = jsonb_build_object(
    'hy', (p.translations->'hy') || (n.data->'hy'),
    'ru', (p.translations->'ru') || (n.data->'ru'),
    'en', (p.translations->'en') || (n.data->'en')), updated_at = now()
FROM redesign_names n WHERE p.slug = n.slug;

-- Security camera installation is a new main service.
INSERT INTO products (slug, image, sort_order, published, translations)
VALUES ('tesaxcikneri-texadrum', 'https://images.unsplash.com/photo-1557597774-9d273605dfa9?w=1200&q=80&auto=format&fit=crop', 50, true, '{
  "hy": {
    "name": "Անվտանգության տեսախցիկների տեղադրում",
    "heroTagline": "Տեսահսկման համակարգեր տան, բիզնեսի և բակի համար",
    "description": "Տեսահսկման համակարգերի նախագծում, տեղադրում և կարգավորում Երևանում։ Տեղադրում ենք IP և Wi‑Fi տեսախցիկներ, ձայնագրիչներ (NVR/DVR) և կարգավորում դիտումը հեռախոսից։",
    "waMsg": "Բարև ձեզ, ցանկանում եմ տեղադրել անվտանգության տեսախցիկներ։",
    "problems": [
      {"title": "Նոր համակարգ", "desc": "Ուզում եք տեսահսկում տան, գրասենյակի կամ խանութի համար"},
      {"title": "Տեսախցիկը չի ցուցադրում", "desc": "Պատկեր չկա, սև էկրան կամ «No signal»"},
      {"title": "Հեռախոսով դիտումը չի աշխատում", "desc": "Հավելվածը չի միանում կամ կապը անընդհատ ընդհատվում է"},
      {"title": "Ձայնագրումը կանգնել է", "desc": "Ձայնագրիչը չի պահպանում արխիվը կամ կոշտ սկավառակը լցված է"},
      {"title": "Գիշերային պատկերը վատն է", "desc": "Մութ, աղմուկով կամ մշուշոտ պատկեր գիշերը"},
      {"title": "Համակարգի ընդլայնում", "desc": "Պետք է ավելացնել տեսախցիկներ կամ փոխել հին համակարգը"}
    ],
    "repairTypes": [
      "Օբյեկտի զննում և համակարգի նախագծում",
      "IP և Wi‑Fi տեսախցիկների տեղադրում",
      "NVR/DVR ձայնագրիչների տեղադրում և կարգավորում",
      "Մալուխների անցկացում և PoE սնուցում",
      "Հեռախոսից և համակարգչից դիտման կարգավորում",
      "Շարժման ծանուցումների կարգավորում",
      "Հին անալոգային համակարգերի արդիականացում",
      "Սպասարկում և վերանորոգում"
    ],
    "brands": ["Hikvision", "Dahua", "EZVIZ", "Imou", "TP-Link Tapo", "Reolink", "Uniview", "Ubiquiti"]
  },
  "ru": {
    "name": "Установка камер видеонаблюдения",
    "heroTagline": "Видеонаблюдение для дома, бизнеса и двора",
    "description": "Проектирование, установка и настройка систем видеонаблюдения в Ереване. Ставим IP и Wi‑Fi камеры, регистраторы (NVR/DVR) и настраиваем просмотр с телефона.",
    "waMsg": "Здравствуйте, хочу установить камеры видеонаблюдения.",
    "problems": [
      {"title": "Новая система", "desc": "Нужно видеонаблюдение для дома, офиса или магазина"},
      {"title": "Камера не показывает", "desc": "Нет изображения, чёрный экран или «No signal»"},
      {"title": "Не работает просмотр с телефона", "desc": "Приложение не подключается или связь постоянно обрывается"},
      {"title": "Остановилась запись", "desc": "Регистратор не сохраняет архив или диск заполнен"},
      {"title": "Плохое ночное изображение", "desc": "Тёмная, шумная или размытая картинка ночью"},
      {"title": "Расширение системы", "desc": "Нужно добавить камеры или заменить старую систему"}
    ],
    "repairTypes": [
      "Осмотр объекта и проект системы",
      "Установка IP и Wi‑Fi камер",
      "Установка и настройка регистраторов NVR/DVR",
      "Прокладка кабеля и питание PoE",
      "Настройка просмотра с телефона и компьютера",
      "Настройка уведомлений о движении",
      "Модернизация старых аналоговых систем",
      "Обслуживание и ремонт"
    ],
    "brands": ["Hikvision", "Dahua", "EZVIZ", "Imou", "TP-Link Tapo", "Reolink", "Uniview", "Ubiquiti"]
  },
  "en": {
    "name": "Security Camera Installation",
    "heroTagline": "CCTV for homes, businesses and yards",
    "description": "Design, installation and setup of security camera systems in Yerevan. We install IP and Wi‑Fi cameras and recorders (NVR/DVR), and set up viewing from your phone.",
    "waMsg": "Hello, I would like to install security cameras.",
    "problems": [
      {"title": "New system", "desc": "You need video surveillance for a home, office or shop"},
      {"title": "Camera shows no picture", "desc": "No image, black screen or \"No signal\""},
      {"title": "Phone viewing does not work", "desc": "The app will not connect or keeps dropping"},
      {"title": "Recording has stopped", "desc": "The recorder is not saving footage or the disk is full"},
      {"title": "Poor night image", "desc": "Dark, noisy or blurry picture at night"},
      {"title": "Expanding the system", "desc": "You need more cameras or want to replace an old system"}
    ],
    "repairTypes": [
      "Site survey and system design",
      "IP and Wi‑Fi camera installation",
      "NVR/DVR recorder installation and setup",
      "Cable runs and PoE power",
      "Viewing set up on phone and computer",
      "Motion alert setup",
      "Upgrading old analog systems",
      "Maintenance and repair"
    ],
    "brands": ["Hikvision", "Dahua", "EZVIZ", "Imou", "TP-Link Tapo", "Reolink", "Uniview", "Ubiquiti"]
  }
}')
ON CONFLICT (slug) DO NOTHING;

-- Small appliances are now covered by the general repair section on the home page.
UPDATE products SET published = false, updated_at = now()
WHERE slug IN ('vacuum', 'microwave', 'hair-dryer', 'iron', 'iron-air');

-- Earlier addresses keep their search ranking through permanent redirects.
INSERT INTO seo_redirects (from_path, to_path, status_code)
SELECT prefix || '/services/' || old_slug, prefix || '/' || new_slug, 301
FROM redesign_slugs CROSS JOIN (VALUES (''), ('/ru'), ('/en')) AS l(prefix)
UNION ALL
SELECT prefix || '/services/' || old_slug, coalesce(nullif(prefix, ''), '/'), 301
FROM (VALUES ('vacuum'), ('microwave'), ('hair-dryer'), ('iron'), ('iron-air')) AS s(old_slug)
CROSS JOIN (VALUES (''), ('/ru'), ('/en')) AS l(prefix)
UNION ALL
SELECT prefix || page, coalesce(nullif(prefix, ''), '/'), 301
FROM (VALUES ('/services'), ('/pricing')) AS p(page)
CROSS JOIN (VALUES (''), ('/ru'), ('/en')) AS l(prefix)
ON CONFLICT (from_path) DO NOTHING;

-- Requests now carry the fault type, the address and up to three photos. The name is optional.
ALTER TABLE bookings DROP CONSTRAINT IF EXISTS bookings_name_check;
ALTER TABLE bookings ADD CONSTRAINT bookings_name_check CHECK (char_length(name) <= 100);
ALTER TABLE bookings
    ADD COLUMN fault text NOT NULL DEFAULT '' CHECK (char_length(fault) <= 200),
    ADD COLUMN address text NOT NULL DEFAULT '' CHECK (char_length(address) <= 300);

CREATE TABLE booking_photos (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    booking_id bigint NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    content_type text NOT NULL CHECK (content_type IN ('image/png', 'image/jpeg', 'image/webp')),
    width integer NOT NULL CHECK (width BETWEEN 1 AND 4096),
    height integer NOT NULL CHECK (height BETWEEN 1 AND 4096),
    image_bytes bytea NOT NULL CHECK (octet_length(image_bytes) BETWEEN 1 AND 245760),
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_photos_booking_idx ON booking_photos (booking_id, id);
