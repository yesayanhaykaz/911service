export const channels: Record<string, string> = {
  direct: 'Direct', organic: 'Organic search', paid_search: 'Paid search', social: 'Social', paid_social: 'Paid social',
  referral: 'Referral', email: 'Email', ai: 'AI assistants', maps: 'Maps', sms: 'SMS', qr: 'QR code', campaign: 'Other campaigns',
};

export const events: Record<string, string> = {
  pageview: 'Viewed page', call: 'Tapped Call', whatsapp: 'Opened WhatsApp', viber: 'Opened Viber', telegram: 'Opened Telegram',
  email: 'Clicked email', vcard: 'Saved contact card', map: 'Opened map', social: 'Opened social link', outbound: 'Left via link',
  cta: 'Clicked request button', click: 'Clicked', lang: 'Switched language', return: 'Came back to the site', form_start: 'Started request form',
  form_field: 'Filled field', form_submit: 'Pressed Send', form_error: 'Form error', lead: 'Sent repair request', photo: 'Added photo',
  copy: 'Copied text', rage: 'Rage click', error: 'JavaScript error', vital: 'Performance', consent: 'Cookie choice', share: 'Shared', left: 'Left the site',
};

export const methods: Record<string, string> = {
  call: 'Phone call', whatsapp: 'WhatsApp', viber: 'Viber', telegram: 'Telegram', email: 'Email', vcard: 'Contact card',
  cta: 'Request button', map: 'Map / directions', social: 'Social profile', lead: 'Request form sent', form_start: 'Request form started',
};

export const zones: Record<string, string> = {
  header: 'Header', footer: 'Footer', sticky: 'Bottom bar (mobile)', hero: 'Top of page', services: 'Services list', form: 'Request form',
  content: 'Page content', dialog: 'Dialog',
};

export const kinds: Record<string, string> = {
  home: 'Home', service: 'Service', contact: 'Contact', about: 'About', legal: 'Legal', post: 'Article', listing: 'Article list', other: 'Other', not_found: '404',
};

export const locales: Record<string, string> = { hy: 'Armenian', ru: 'Russian', en: 'English', '?': 'Unknown' };

const regions = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const languages = typeof Intl !== 'undefined' && 'DisplayNames' in Intl ? new Intl.DisplayNames(['en'], { type: 'language' }) : null;

export function flag(code: string) {
  return /^[A-Z]{2}$/.test(code) ? String.fromCodePoint(...[...code].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🌐';
}
export function country(code: string) {
  if (!/^[A-Z]{2}$/.test(code)) return 'Unknown';
  try { return regions?.of(code) || code; } catch { return code; }
}
export function language(code: string) {
  if (!code || code === '?') return 'Unknown';
  try { return languages?.of(code) || code; } catch { return code; }
}
export const label = (map: Record<string, string>, key: string) => map[key] || key || '—';
