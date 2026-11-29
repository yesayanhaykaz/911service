// Regenerate the initial locale fixtures from the original translation files.
const { readFileSync, writeFileSync } = require('node:fs');
const { runInNewContext } = require('node:vm');
const data = Object.fromEntries(['hy', 'ru', 'en'].map(lang => {
  const source = readFileSync('locales/' + lang + '.ts', 'utf8');
  return [lang, runInNewContext(source.replace('export const', 'const').replaceAll(' as const', '') + '\n' + lang)];
}));
writeFileSync('backend/migrations/locales.json', JSON.stringify(data, null, 2) + '\n');
