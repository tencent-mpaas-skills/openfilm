import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const WORDS = join(dirname(fileURLToPath(import.meta.url)), '..', 'i18n');
const LOCALES = readdirSync(WORDS).filter((f) => f.endsWith('.json'));

/** Every path a file names twice in one object: JSON.parse keeps only the last, so the first is lost without a word. */
const repeated = (text) => {
  const found = [];
  /** @type {{ keys: Set<string>, path: string[], key?: string }[]} */
  const stack = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === '{') { stack.push({ keys: new Set(), path: [...(stack.at(-1)?.path ?? []), stack.at(-1)?.key].filter(Boolean) }); continue; }
    if (ch === '}') { stack.pop(); continue; }
    if (ch !== '"') continue;
    let value = '';
    for (i += 1; text[i] !== '"'; i += 1) value += text[i] === '\\' ? text[i + 1] : text[i];
    if (text[i] === '\\') i += 1;
    let after = i + 1;
    while (/\s/.test(text[after])) after += 1;
    if (text[after] !== ':') continue;
    const top = stack.at(-1);
    if (top.keys.has(value)) found.push([...top.path, value].join('.'));
    top.keys.add(value);
    top.key = value;
  }
  return found;
};

const flatten = (value, prefix = '') => Object.entries(value).flatMap(([name, v]) => (v && typeof v === 'object' ? flatten(v, `${prefix}${name}.`) : [`${prefix}${name}`]));
const wordsOf = (locale) => JSON.parse(readFileSync(join(WORDS, locale), 'utf8'));

test('no canvas words file names a key twice in one object', () => {
  for (const locale of LOCALES) assert.deepEqual(repeated(readFileSync(join(WORDS, locale), 'utf8')), [], locale);
});

test('every canvas locale says what en says', () => {
  const en = flatten(wordsOf('en.json')).sort();
  for (const locale of LOCALES) assert.deepEqual(flatten(wordsOf(locale)).sort(), en, locale);
});

test('the frame color word is a word, and the color tool its own', () => {
  for (const locale of LOCALES) {
    const canvas = wordsOf(locale).canvas;
    assert.equal(typeof canvas.frameColor, 'string', `${locale}: canvas.frameColor`);
    assert.equal(typeof canvas.color.title, 'string', `${locale}: canvas.color.title`);
  }
});
